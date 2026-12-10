/**
 * ===============================================================================
 * PARAMOUNT PROCUREMENT SYSTEM — REAL-TIME SYNCHRONIZATION & OFFLINE-FIRST LWW ENGINE
 * Replaces external cloud services with strict offline-first replication,
 * persistent multi-tab/client Broadcast mesh, WebSocket/SSE bridge,
 * PWA Background Sync mutation drainer, and deterministic LWW conflict resolution.
 * ===============================================================================
 */

import {
  StockItem,
  MovementLogEntry,
  AdminUser,
  Department,
  Manager,
  IssuedDocument,
  ReceivedDocument,
  AdjustmentDocument,
  StockAdjustmentRequest,
  BackupSnapshot,
  UserPresence,
  CollaborativeEvent,
  CloudSyncStatus,
  OfflineMutation,
  SyncDrainProgress,
} from '../types';
import {
  IDLE_SYNC_PROGRESS,
  describeOfflineMutation,
} from '../utils/syncProgress';
import { hasPermission } from '../utils/userPermissions';
import {
  loadInitialFromIndexedDB,
  syncAllToIndexedDB,
  enqueueOfflineMutation,
  updateOfflineMutation,
  getPendingMutations,
  removeMutationFromQueue,
  clearAllMutations,
  getOfflineDB,
} from './offlineStorage';
import {
  getLocalClientId,
  generateMonotonicTimestamp,
  resolveStockItemLWW,
  mergeStockCatalogsLWW,
  mergeMovementLogs,
  mergeDocuments,
  mergeAdjustmentRequests,
} from './crdtLwwEngine';
import { detectPlatform } from '../utils/platformDetector';

export interface InventoryState {
  stockItems: StockItem[];
  movementLogs: MovementLogEntry[];
  admins: AdminUser[];
  departments: Department[];
  managers: Manager[];
  issuedDocs: IssuedDocument[];
  receivedDocs: ReceivedDocument[];
  adjustmentDocs: AdjustmentDocument[];
  adjustmentRequests: StockAdjustmentRequest[];
  backups: BackupSnapshot[];
}

export class RemoteSyncError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'RemoteSyncError';
    this.status = status;
  }
}

export interface RemoteSyncAdapter {
  getState: () => Promise<{ revision: number; state: InventoryState }>;
  commitState: (state: InventoryState) => Promise<{ revision: number; state: InventoryState }>;
  importState?: (state: Partial<InventoryState>) => Promise<{ revision: number; state: InventoryState }>;
}

export type SyncMessage =
  | { type: 'STOCK_CHANGED'; payload: StockItem[]; issuer?: AdminUser; mutationId?: string }
  | { type: 'STOCK_ITEM_UPDATED'; payload: StockItem; issuer?: AdminUser; mutationId?: string }
  | { type: 'STOCK_ITEM_DELETED'; payload: string; issuer?: AdminUser; mutationId?: string }
  | {
      type: 'ISSUE_TRANSACTION';
      payload: {
        stockUpdates: StockItem[];
        issueDoc: IssuedDocument;
        movementLogs: MovementLogEntry[];
        issuer: AdminUser;
      };
      mutationId?: string;
    }
  | {
      type: 'DELIVERY_TRANSACTION';
      payload: {
        stockUpdates: StockItem[];
        receivedDoc: ReceivedDocument;
        movementLogs: MovementLogEntry[];
        issuer: AdminUser;
      };
      mutationId?: string;
    }
  | {
      type: 'ADJUSTMENT_TRANSACTION';
      payload: {
        stockUpdates: StockItem[];
        adjDoc: AdjustmentDocument;
        movementLogs: MovementLogEntry[];
        issuer: AdminUser;
      };
      mutationId?: string;
    }
  | { type: 'ADJUSTMENT_REQUEST'; payload: StockAdjustmentRequest; issuer?: AdminUser; mutationId?: string }
  | { type: 'DEPARTMENT_CHANGED'; payload: Department; mutationId?: string }
  | { type: 'MANAGER_CHANGED'; payload: Manager; mutationId?: string }
  | { type: 'ADMIN_CHANGED'; payload: AdminUser; mutationId?: string }
  | { type: 'BACKUP_CREATED'; payload: BackupSnapshot; mutationId?: string }
  | { type: 'BACKUP_RESTORED'; payload: BackupSnapshot['payload']; restorer: AdminUser; mutationId?: string }
  | { type: 'HEARTBEAT'; payload: UserPresence }
  | { type: 'HEARTBEAT_LEAVE'; payload: { id: string } }
  | { type: 'COLLABORATIVE_EVENT'; payload: CollaborativeEvent }
  | { type: 'FORCE_RESYNC_REQUEST'; clientId: string };

export class RealtimeSyncService {
  private channel: BroadcastChannel | null = null;
  private presenceTimer: any = null;
  private queueDrainTimer: any = null;
  private serverRefreshTimer: any = null;
  private remoteAdapter: RemoteSyncAdapter | null = null;
  private serverRevision = 0;
  private currentPresenceId: string | null = null;
  private isInitialized = false;
  private isAuthenticated = false;
  private clientId = getLocalClientId();

  // In-Memory Synchronized Caches
  private cachedStock: StockItem[] = [];
  private cachedLogs: MovementLogEntry[] = [];
  private cachedAdmins: AdminUser[] = [];
  private cachedDepts: Department[] = [];
  private cachedManagers: Manager[] = [];
  private cachedIssuedDocs: IssuedDocument[] = [];
  private cachedReceivedDocs: ReceivedDocument[] = [];
  private cachedAdjDocs: AdjustmentDocument[] = [];
  private cachedAdjReqs: StockAdjustmentRequest[] = [];
  private cachedBackups: BackupSnapshot[] = [];
  private cachedPresences: Map<string, UserPresence> = new Map();
  private cachedPendingMutations: OfflineMutation[] = [];
  private serverCommitQueue: Promise<void> = Promise.resolve();
  private wasOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;
  private activeDrainPromise: Promise<number> | null = null;
  private completedClearTimer: ReturnType<typeof setTimeout> | null = null;
  private syncProgress: SyncDrainProgress = { ...IDLE_SYNC_PROGRESS };

  // Active Callbacks
  private onStockChangeCb?: (items: StockItem[]) => void;
  private onLogsChangeCb?: (logs: MovementLogEntry[]) => void;
  private onAdminsChangeCb?: (admins: AdminUser[]) => void;
  private onDeptsChangeCb?: (depts: Department[]) => void;
  private onManagersChangeCb?: (managers: Manager[]) => void;
  private onIssuedDocsChangeCb?: (docs: IssuedDocument[]) => void;
  private onReceivedDocsChangeCb?: (docs: ReceivedDocument[]) => void;
  private onAdjDocsChangeCb?: (docs: AdjustmentDocument[]) => void;
  private onAdjReqsChangeCb?: (reqs: StockAdjustmentRequest[]) => void;
  private onBackupsChangeCb?: (backups: BackupSnapshot[]) => void;
  private onPresenceChangeCb?: (presences: UserPresence[]) => void;
  private onEventBroadcastCb?: (event: CollaborativeEvent) => void;
  private onSyncStatusCb?: (status: CloudSyncStatus) => void;
  private onPendingMutationsChangeCb?: (mutations: OfflineMutation[]) => void;
  private onSyncProgressCb?: (progress: SyncDrainProgress) => void;
  private onAuthRequiredCb?: () => void;

  setAuthenticated(authenticated: boolean) {
    const prev = this.isAuthenticated;
    this.isAuthenticated = authenticated;
    if (!authenticated) {
      this.cachedAdmins = [];
      this.cachedBackups = [];
      this.onAdminsChangeCb?.([]);
      this.onBackupsChangeCb?.([]);
    }
    if (
      authenticated &&
      !prev &&
      this.isInitialized &&
      typeof navigator !== 'undefined' &&
      navigator.onLine &&
      this.cachedPendingMutations.length > 0
    ) {
      void this.drainPendingMutations({ reconnectedFromOffline: this.syncProgress.reconnectedFromOffline });
    }
  }

  setRemoteAdapter(adapter: RemoteSyncAdapter | null) {
    this.remoteAdapter = adapter;
  }

  async syncRemoteState(state: InventoryState, revision?: number): Promise<void> {
    if (typeof revision === 'number' && revision >= 0) {
      this.serverRevision = revision;
    }
    this.setCachedState(state);
    await this.persistCurrentState();
  }

  /**
   * Initializes offline persistence, real-time broadcast channel, and mutation drainer
   */
  async initialize(callbacks: {
    onStockChange?: (items: StockItem[]) => void;
    onLogsChange?: (logs: MovementLogEntry[]) => void;
    onAdminsChange?: (admins: AdminUser[]) => void;
    onDeptsChange?: (depts: Department[]) => void;
    onManagersChange?: (managers: Manager[]) => void;
    onIssuedDocsChange?: (docs: IssuedDocument[]) => void;
    onReceivedDocsChange?: (docs: ReceivedDocument[]) => void;
    onAdjDocsChange?: (docs: AdjustmentDocument[]) => void;
    onAdjReqsChange?: (reqs: StockAdjustmentRequest[]) => void;
    onBackupsChange?: (backups: BackupSnapshot[]) => void;
    onPresenceChange?: (presences: UserPresence[]) => void;
    onEventBroadcast?: (event: CollaborativeEvent) => void;
    onSyncStatus?: (status: CloudSyncStatus) => void;
    onPendingMutationsChange?: (mutations: OfflineMutation[]) => void;
    onSyncProgress?: (progress: SyncDrainProgress) => void;
    onAuthRequired?: () => void;
  }) {
    if (this.isInitialized) {
      this.cleanup();
    }

    this.onStockChangeCb = callbacks.onStockChange;
    this.onLogsChangeCb = callbacks.onLogsChange;
    this.onAdminsChangeCb = callbacks.onAdminsChange;
    this.onDeptsChangeCb = callbacks.onDeptsChange;
    this.onManagersChangeCb = callbacks.onManagersChange;
    this.onIssuedDocsChangeCb = callbacks.onIssuedDocsChange;
    this.onReceivedDocsChangeCb = callbacks.onReceivedDocsChange;
    this.onAdjDocsChangeCb = callbacks.onAdjDocsChange;
    this.onAdjReqsChangeCb = callbacks.onAdjReqsChange;
    this.onBackupsChangeCb = callbacks.onBackupsChange;
    this.onPresenceChangeCb = callbacks.onPresenceChange;
    this.onEventBroadcastCb = callbacks.onEventBroadcast;
    this.onSyncStatusCb = callbacks.onSyncStatus;
    this.onPendingMutationsChangeCb = callbacks.onPendingMutationsChange;
    this.onSyncProgressCb = callbacks.onSyncProgress;
    this.onAuthRequiredCb = callbacks.onAuthRequired;
    this.wasOffline = typeof navigator !== 'undefined' ? !navigator.onLine : false;
    this.updateSyncProgress({ ...IDLE_SYNC_PROGRESS });

    this.updateSyncStatus('SYNCING');

    try {
      // 1. Load local state from IndexedDB
      const localState = await loadInitialFromIndexedDB();
      this.cachedStock = localState.stockItems || [];
      this.cachedLogs = localState.movementLogs || [];
      this.cachedAdmins = this.isAuthenticated ? localState.admins || [] : [];
      this.cachedDepts = localState.departments || [];
      this.cachedManagers = localState.managers || [];
      this.cachedIssuedDocs = localState.issuedDocs || [];
      this.cachedReceivedDocs = localState.receivedDocs || [];
      this.cachedAdjDocs = localState.adjustmentDocs || [];
      this.cachedAdjReqs = localState.adjustmentRequests || [];
      this.cachedBackups = this.isAuthenticated ? localState.backups || [] : [];
      this.cachedPendingMutations = localState.pendingMutations || [];

      if (this.remoteAdapter && this.isAuthenticated && navigator.onLine && this.cachedPendingMutations.length === 0) {
        try {
          const remote = await this.remoteAdapter.getState();
          this.serverRevision = remote.revision;
          this.setCachedState(remote.state);
          await this.persistCurrentState();
        } catch (error) {
          if (error instanceof RemoteSyncError && error.status === 401) {
            this.setAuthenticated(false);
            this.onAuthRequiredCb?.();
          } else if (error instanceof RemoteSyncError && error.status === 0) {
            console.info('[RealtimeSyncService] Server unavailable; using the last local snapshot.');
          } else {
            throw error;
          }
        }
      }

      // Initial notifications
      if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
      if (this.onLogsChangeCb) this.onLogsChangeCb(this.cachedLogs);
      if (this.onAdminsChangeCb) this.onAdminsChangeCb(this.cachedAdmins);
      if (this.onDeptsChangeCb) this.onDeptsChangeCb(this.cachedDepts);
      if (this.onManagersChangeCb) this.onManagersChangeCb(this.cachedManagers);
      if (this.onIssuedDocsChangeCb) this.onIssuedDocsChangeCb(this.cachedIssuedDocs);
      if (this.onReceivedDocsChangeCb) this.onReceivedDocsChangeCb(this.cachedReceivedDocs);
      if (this.onAdjDocsChangeCb) this.onAdjDocsChangeCb(this.cachedAdjDocs);
      if (this.onAdjReqsChangeCb) this.onAdjReqsChangeCb(this.cachedAdjReqs);
      if (this.onBackupsChangeCb) this.onBackupsChangeCb(this.cachedBackups);
      if (this.onPendingMutationsChangeCb) this.onPendingMutationsChangeCb(this.cachedPendingMutations);

      // 2. Setup Persistent Real-Time BroadcastChannel Mesh
      if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
        this.channel = new BroadcastChannel('paramount_realtime_mesh');
        this.channel.onmessage = (ev: MessageEvent<SyncMessage>) => {
          this.handleIncomingBroadcast(ev.data);
        };
      }

      // 3. Fallback Storage Event Listener (for multi-window synchronization)
      // 4. Online / Offline Network Listeners for Auto-Drain
      if (typeof window !== 'undefined') {
        window.addEventListener('storage', this.handleStorageEvent);
        window.addEventListener('online', this.handleOnlineEvent);
        window.addEventListener('offline', this.handleOfflineEvent);
      }

      // 5. Periodic Queue Drain Loop (every 10s if online & authenticated & untouched pending items exist)
      this.queueDrainTimer = setInterval(() => {
        if (
          navigator.onLine &&
          this.isAuthenticated &&
          this.cachedPendingMutations.some((m) => m.status !== 'FAILED')
        ) {
          void this.drainPendingMutations({ autoOnlyPending: true });
        }
      }, 10000);
      this.serverRefreshTimer = setInterval(() => {
        if (navigator.onLine && this.isAuthenticated && this.cachedPendingMutations.length === 0) {
          void this.refreshServerState();
        }
      }, 15000);

      this.isInitialized = true;
      this.updateSyncStatus(navigator.onLine ? 'CONNECTED' : 'OFFLINE');

      // 6. Request initial state mesh from peers
      this.broadcastMessage({ type: 'FORCE_RESYNC_REQUEST', clientId: this.clientId });

      // 7. Drain any existing untouched pending mutations immediately when authenticated
      if (
        navigator.onLine &&
        this.isAuthenticated &&
        this.cachedPendingMutations.some((m) => m.status !== 'FAILED')
      ) {
        void this.drainPendingMutations({ autoOnlyPending: true });
      }
    } catch (err) {
      console.error('[RealtimeSyncService] Initialization error:', err);
      this.updateSyncStatus('OFFLINE');
    }
  }

  private updateSyncStatus(status: CloudSyncStatus) {
    if (this.onSyncStatusCb) {
      this.onSyncStatusCb(status);
    }
  }

  private clearCompletedProgressTimer() {
    if (this.completedClearTimer) {
      clearTimeout(this.completedClearTimer);
      this.completedClearTimer = null;
    }
  }

  private updateSyncProgress(progress: SyncDrainProgress) {
    this.syncProgress = progress;
    this.onSyncProgressCb?.(progress);
  }

  dismissSyncProgress() {
    this.clearCompletedProgressTimer();
    this.updateSyncProgress({ ...IDLE_SYNC_PROGRESS });
  }

  private async refreshServerState(): Promise<void> {
    if (!this.isAuthenticated || !this.remoteAdapter) return;
    try {
      const remote = await this.remoteAdapter.getState();
      if (remote.revision <= this.serverRevision || this.cachedPendingMutations.length > 0) return;
      this.serverRevision = remote.revision;
      this.setCachedState(remote.state);
      await this.persistCurrentState();
    } catch (error) {
      if (error instanceof RemoteSyncError && error.status === 401) {
        this.setAuthenticated(false);
        this.onAuthRequiredCb?.();
        return;
      }
      if (error instanceof RemoteSyncError && error.status === 0) {
        this.updateSyncStatus('OFFLINE');
        return;
      }
      console.warn('[RealtimeSyncService] Server refresh failed:', error);
    }
  }

  private handleOnlineEvent = () => {
    const cameBackOnline = this.wasOffline;
    this.wasOffline = false;
    this.updateSyncStatus('CONNECTED');

    if (this.cachedPendingMutations.length > 0) {
      const total = this.cachedPendingMutations.length;
      if (cameBackOnline) {
        this.clearCompletedProgressTimer();
        this.updateSyncProgress({
          phase: 'RECONNECTING',
          totalQueued: total,
          processedCount: 0,
          remainingCount: total,
          percentage: 0,
          currentMutationLabel: this.isAuthenticated
            ? `Connection restored — preparing ${total} queued transaction${total === 1 ? '' : 's'}`
            : `Connection restored — sign in to sync ${total} queued transaction${total === 1 ? '' : 's'}`,
          startedAt: Date.now(),
          reconnectedFromOffline: true,
        });
      }
      if (this.isAuthenticated) {
        void this.drainPendingMutations({ reconnectedFromOffline: cameBackOnline });
      }
    }
  };

  private handleOfflineEvent = () => {
    this.wasOffline = true;
    this.clearCompletedProgressTimer();
    this.updateSyncStatus('OFFLINE');
    if (this.syncProgress.phase !== 'IDLE') {
      this.updateSyncProgress({ ...IDLE_SYNC_PROGRESS });
    }
  };

  private handleStorageEvent = (e: StorageEvent) => {
    if (e.key === 'paramount_sync_storage_packet' && e.newValue) {
      try {
        const msg = JSON.parse(e.newValue) as SyncMessage;
        this.handleIncomingBroadcast(msg);
      } catch (err) {
        // Ignore JSON parse errors
      }
    }
  };

  /**
   * Broadcasts a message across BroadcastChannel & LocalStorage fallback
   */
  private broadcastMessage(msg: SyncMessage) {
    if (this.channel) {
      try {
        this.channel.postMessage(msg);
      } catch (e) {
        // Fallback
      }
    }
    // Also dispatch to localStorage to notify external windows
    try {
      localStorage.setItem('paramount_sync_storage_packet', JSON.stringify(msg));
    } catch (e) {
      // Ignore quota errors
    }
  }

  /**
   * Handles incoming broadcast messages from other tabs/clients with deterministic LWW resolution
   */
  private async handleIncomingBroadcast(msg: SyncMessage) {
    if (!msg || !msg.type) return;

    switch (msg.type) {
      case 'STOCK_CHANGED': {
        const mergeResult = mergeStockCatalogsLWW(this.cachedStock, msg.payload);
        this.cachedStock = mergeResult.merged;
        if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
        await this.persistCurrentState();
        break;
      }

      case 'STOCK_ITEM_UPDATED': {
        const existing = this.cachedStock.find((s) => s.ItemID === msg.payload.ItemID);
        if (!existing) {
          this.cachedStock = [...this.cachedStock, msg.payload].sort((a, b) =>
            a.ItemID.localeCompare(b.ItemID)
          );
        } else {
          const res = resolveStockItemLWW(existing, msg.payload);
          if (res.winner === 'incoming') {
            this.cachedStock = this.cachedStock.map((s) =>
              s.ItemID === msg.payload.ItemID ? res.resolved : s
            );
          }
        }
        if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
        await this.persistCurrentState();
        break;
      }

      case 'STOCK_ITEM_DELETED': {
        this.cachedStock = this.cachedStock.filter((item) => item.ItemID !== msg.payload);
        this.persistCurrentState();
        this.onStockChangeCb?.(this.cachedStock);
        break;
      }

      case 'ISSUE_TRANSACTION': {
        const { stockUpdates, issueDoc, movementLogs, issuer } = msg.payload;
        // Merge stock with LWW
        const mergeResult = mergeStockCatalogsLWW(this.cachedStock, stockUpdates);
        this.cachedStock = mergeResult.merged;
        // Merge logs
        this.cachedLogs = mergeMovementLogs(this.cachedLogs, movementLogs);
        // Merge issued document
        this.cachedIssuedDocs = mergeDocuments(this.cachedIssuedDocs, [issueDoc], 'slipNumber');

        if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
        if (this.onLogsChangeCb) this.onLogsChangeCb(this.cachedLogs);
        if (this.onIssuedDocsChangeCb) this.onIssuedDocsChangeCb(this.cachedIssuedDocs);

        await this.persistCurrentState();
        break;
      }

      case 'DELIVERY_TRANSACTION': {
        const { stockUpdates, receivedDoc, movementLogs } = msg.payload;
        const mergeResult = mergeStockCatalogsLWW(this.cachedStock, stockUpdates);
        this.cachedStock = mergeResult.merged;
        this.cachedLogs = mergeMovementLogs(this.cachedLogs, movementLogs);
        this.cachedReceivedDocs = mergeDocuments(this.cachedReceivedDocs, [receivedDoc], 'voucherNumber');

        if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
        if (this.onLogsChangeCb) this.onLogsChangeCb(this.cachedLogs);
        if (this.onReceivedDocsChangeCb) this.onReceivedDocsChangeCb(this.cachedReceivedDocs);

        await this.persistCurrentState();
        break;
      }

      case 'ADJUSTMENT_TRANSACTION': {
        const { stockUpdates, adjDoc, movementLogs } = msg.payload;
        const mergeResult = mergeStockCatalogsLWW(this.cachedStock, stockUpdates);
        this.cachedStock = mergeResult.merged;
        this.cachedLogs = mergeMovementLogs(this.cachedLogs, movementLogs);
        this.cachedAdjDocs = mergeDocuments(this.cachedAdjDocs, [adjDoc], 'voucherNumber');

        if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
        if (this.onLogsChangeCb) this.onLogsChangeCb(this.cachedLogs);
        if (this.onAdjDocsChangeCb) this.onAdjDocsChangeCb(this.cachedAdjDocs);

        await this.persistCurrentState();
        break;
      }

      case 'ADJUSTMENT_REQUEST': {
        this.cachedAdjReqs = mergeAdjustmentRequests(this.cachedAdjReqs, [msg.payload]);
        if (this.onAdjReqsChangeCb) this.onAdjReqsChangeCb(this.cachedAdjReqs);
        await this.persistCurrentState();
        break;
      }

      case 'DEPARTMENT_CHANGED': {
        this.cachedDepts = [
          ...this.cachedDepts.filter((d) => d.DeptID !== msg.payload.DeptID),
          msg.payload,
        ].sort((a, b) => a.DeptID.localeCompare(b.DeptID));
        if (this.onDeptsChangeCb) this.onDeptsChangeCb(this.cachedDepts);
        await this.persistCurrentState();
        break;
      }

      case 'MANAGER_CHANGED': {
        this.cachedManagers = [
          ...this.cachedManagers.filter((m) => m.ManagerID !== msg.payload.ManagerID),
          msg.payload,
        ].sort((a, b) => a.ManagerID.localeCompare(b.ManagerID));
        if (this.onManagersChangeCb) this.onManagersChangeCb(this.cachedManagers);
        await this.persistCurrentState();
        break;
      }

      case 'ADMIN_CHANGED': {
        this.cachedAdmins = [
          ...this.cachedAdmins.filter((a) => a.IssuerID !== msg.payload.IssuerID),
          msg.payload,
        ].sort((a, b) => a.IssuerID.localeCompare(b.IssuerID));
        if (this.onAdminsChangeCb) this.onAdminsChangeCb(this.cachedAdmins);
        await this.persistCurrentState();
        break;
      }

      case 'BACKUP_CREATED': {
        this.cachedBackups = [msg.payload, ...this.cachedBackups.filter((b) => b.id !== msg.payload.id)];
        if (this.onBackupsChangeCb) this.onBackupsChangeCb(this.cachedBackups);
        await this.persistCurrentState();
        break;
      }

      case 'BACKUP_RESTORED': {
        const p = msg.payload;
        this.cachedStock = p.stockItems || [];
        this.cachedLogs = p.movementLogs || [];
        this.cachedDepts = p.departments || [];
        this.cachedManagers = p.managers || [];
        this.cachedAdmins = p.admins || [];
        if (p.issuedDocs) this.cachedIssuedDocs = p.issuedDocs;
        if (p.receivedDocs) this.cachedReceivedDocs = p.receivedDocs;
        if (p.adjustmentDocs) this.cachedAdjDocs = p.adjustmentDocs;

        if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
        if (this.onLogsChangeCb) this.onLogsChangeCb(this.cachedLogs);
        if (this.onDeptsChangeCb) this.onDeptsChangeCb(this.cachedDepts);
        if (this.onManagersChangeCb) this.onManagersChangeCb(this.cachedManagers);
        if (this.onAdminsChangeCb) this.onAdminsChangeCb(this.cachedAdmins);
        if (this.onIssuedDocsChangeCb) this.onIssuedDocsChangeCb(this.cachedIssuedDocs);
        if (this.onReceivedDocsChangeCb) this.onReceivedDocsChangeCb(this.cachedReceivedDocs);
        if (this.onAdjDocsChangeCb) this.onAdjDocsChangeCb(this.cachedAdjDocs);

        await this.persistCurrentState();
        break;
      }

      case 'HEARTBEAT': {
        if (msg.payload.id !== this.currentPresenceId) {
          this.cachedPresences.set(msg.payload.id, msg.payload);
          this.notifyPresences();
        }
        break;
      }

      case 'HEARTBEAT_LEAVE': {
        this.cachedPresences.delete(msg.payload.id);
        this.notifyPresences();
        break;
      }

      case 'COLLABORATIVE_EVENT': {
        if (this.onEventBroadcastCb) {
          this.onEventBroadcastCb(msg.payload);
        }
        break;
      }

      case 'FORCE_RESYNC_REQUEST': {
        if (msg.clientId !== this.clientId && this.cachedStock.length > 0) {
          // Send current catalog to the newly joined peer
          this.broadcastMessage({ type: 'STOCK_CHANGED', payload: this.cachedStock });
        }
        break;
      }
    }
  }

  private notifyPresences() {
    const now = Date.now();
    const active: UserPresence[] = [];
    this.cachedPresences.forEach((p) => {
      if (now - (p.lastActive || 0) < 45000) {
        active.push(p);
      }
    });
    active.sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0));
    if (this.onPresenceChangeCb) this.onPresenceChangeCb(active);
  }

  private async persistCurrentState() {
    try {
      await syncAllToIndexedDB({
        stockItems: this.cachedStock,
        movementLogs: this.cachedLogs,
        admins: this.cachedAdmins,
        departments: this.cachedDepts,
        managers: this.cachedManagers,
        issuedDocs: this.cachedIssuedDocs,
        receivedDocs: this.cachedReceivedDocs,
        adjustmentDocs: this.cachedAdjDocs,
        adjustmentRequests: this.cachedAdjReqs,
        backups: this.cachedBackups,
      });
    } catch (err) {
      console.warn('[RealtimeSyncService] IndexedDB persist error:', err);
    }
  }

  private setCachedState(state: InventoryState) {
    this.cachedStock = state.stockItems;
    this.cachedLogs = state.movementLogs;
    this.cachedAdmins = state.admins;
    this.cachedDepts = state.departments;
    this.cachedManagers = state.managers;
    this.cachedIssuedDocs = state.issuedDocs;
    this.cachedReceivedDocs = state.receivedDocs;
    this.cachedAdjDocs = state.adjustmentDocs;
    this.cachedAdjReqs = state.adjustmentRequests;
    this.cachedBackups = state.backups;

    this.onStockChangeCb?.(this.cachedStock);
    this.onLogsChangeCb?.(this.cachedLogs);
    this.onAdminsChangeCb?.(this.cachedAdmins);
    this.onDeptsChangeCb?.(this.cachedDepts);
    this.onManagersChangeCb?.(this.cachedManagers);
    this.onIssuedDocsChangeCb?.(this.cachedIssuedDocs);
    this.onReceivedDocsChangeCb?.(this.cachedReceivedDocs);
    this.onAdjDocsChangeCb?.(this.cachedAdjDocs);
    this.onAdjReqsChangeCb?.(this.cachedAdjReqs);
    this.onBackupsChangeCb?.(this.cachedBackups);
  }

  private commitServerState(): Promise<boolean> {
    const operation = this.serverCommitQueue.then(async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
      if (!this.isAuthenticated) return false;
      if (!this.remoteAdapter) {
        await this.persistCurrentState();
        return true;
      }
      try {
        const result = await this.remoteAdapter.commitState({
          stockItems: this.cachedStock,
          movementLogs: this.cachedLogs,
          admins: this.cachedAdmins,
          departments: this.cachedDepts,
          managers: this.cachedManagers,
          issuedDocs: this.cachedIssuedDocs,
          receivedDocs: this.cachedReceivedDocs,
          adjustmentDocs: this.cachedAdjDocs,
          adjustmentRequests: this.cachedAdjReqs,
          backups: this.cachedBackups,
        });
        this.serverRevision = result.revision;
        this.setCachedState(result.state);
        await this.persistCurrentState();
        return true;
      } catch (error) {
        if (error instanceof RemoteSyncError && error.status === 0) return false;
        if (error instanceof RemoteSyncError && error.status === 401) {
          this.setAuthenticated(false);
          this.onAuthRequiredCb?.();
          return false;
        }
        if (error instanceof RemoteSyncError && error.status === 409) throw error;
        if ((typeof navigator === 'undefined' || navigator.onLine) && this.isAuthenticated) {
          const remote = await this.remoteAdapter.getState();
          this.serverRevision = remote.revision;
          this.setCachedState(remote.state);
          await this.persistCurrentState();
        }
        throw error;
      }
    });
    this.serverCommitQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private async commitOrQueueOffline(mutation: OfflineMutation): Promise<void> {
    if (await this.commitServerState()) return;
    await enqueueOfflineMutation(mutation);
    this.cachedPendingMutations.push(mutation);
    this.onPendingMutationsChangeCb?.(this.cachedPendingMutations);
  }

  private createOfflineMutation(
    type: OfflineMutation['type'],
    payload: unknown,
    issuer?: AdminUser,
  ): OfflineMutation {
    const { iso, timestampMs } = generateMonotonicTimestamp();
    return {
      id: `mut_${timestampMs}_${Math.random().toString(36).substring(2, 6)}`,
      type,
      timestamp: timestampMs,
      isoTimestamp: iso,
      clientId: this.clientId,
      issuerId: issuer?.IssuerID || 'local',
      issuerName: issuer?.IssuerName || 'Admin',
      issuerRole: issuer?.Role,
      userRole: issuer?.Role,
      version: 1,
      payload,
      status: 'PENDING',
      retryCount: 0,
    };
  }

  // ===========================================================================
  // REAL-TIME PRESENCE & HEARTBEAT
  // ===========================================================================

  startPresenceHeartbeat(user: AdminUser, currentTab: string, currentSheet: string = 'Master_Stock') {
    if (!this.currentPresenceId) {
      this.currentPresenceId = `pres_${user.IssuerID}_${Math.random().toString(36).substring(2, 7)}`;
    }

    const platformInfo = detectPlatform();
    const avatarColors = [
      'bg-indigo-600',
      'bg-teal-600',
      'bg-emerald-600',
      'bg-blue-600',
      'bg-violet-600',
      'bg-amber-600',
      'bg-rose-600',
    ];
    const issuerId = user?.IssuerID || 'ADM001';
    const charCode = issuerId.length > 0 ? issuerId.charCodeAt(issuerId.length - 1) : 0;
    const avatarColor = avatarColors[charCode % avatarColors.length];

    const sendHeartbeat = () => {
      if (!this.currentPresenceId) return;
      const presenceDoc: UserPresence = {
        id: this.currentPresenceId,
        userId: user.IssuerID,
        userName: user.IssuerName,
        role: user.Role,
        currentTab,
        currentSheet,
        lastActive: Date.now(),
        platform: platformInfo.platform,
        isOnline: navigator.onLine,
        avatarColor,
      };
      this.cachedPresences.set(this.currentPresenceId, presenceDoc);
      this.broadcastMessage({ type: 'HEARTBEAT', payload: presenceDoc });
      this.notifyPresences();
    };

    sendHeartbeat();

    if (this.presenceTimer) clearInterval(this.presenceTimer);
    this.presenceTimer = setInterval(sendHeartbeat, 15000);
  }

  stopPresenceHeartbeat() {
    if (this.presenceTimer) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    if (this.currentPresenceId) {
      this.broadcastMessage({ type: 'HEARTBEAT_LEAVE', payload: { id: this.currentPresenceId } });
      this.cachedPresences.delete(this.currentPresenceId);
      this.notifyPresences();
      this.currentPresenceId = null;
    }
  }

  // ===========================================================================
  // COLLABORATIVE EVENT BROADCASTING
  // ===========================================================================

  async broadcastEvent(event: Omit<CollaborativeEvent, 'id' | 'timestamp'>) {
    const eventId = `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const payload: CollaborativeEvent = {
      ...event,
      id: eventId,
      timestamp: new Date().toISOString(),
    };
    if (this.onEventBroadcastCb) {
      this.onEventBroadcastCb(payload);
    }
    this.broadcastMessage({ type: 'COLLABORATIVE_EVENT', payload });
  }

  // ===========================================================================
  // OPTIMISTIC LOCAL MUTATIONS & PWA OFFLINE QUEUE
  // ===========================================================================

  async saveStockItem(item: StockItem, issuer?: AdminUser) {
    const { iso, timestampMs } = generateMonotonicTimestamp();
    const updated: StockItem = {
      ...item,
      UpdatedAt: iso,
      Version: (item.Version || 0) + 1,
      LastUpdatedBy: issuer?.IssuerName || 'System',
      ClientId: this.clientId,
    };

    // 1. Optimistic local memory update
    const existingIndex = this.cachedStock.findIndex((s) => s.ItemID === item.ItemID);
    if (existingIndex >= 0) {
      this.cachedStock[existingIndex] = updated;
    } else {
      this.cachedStock.push(updated);
      this.cachedStock.sort((a, b) => a.ItemID.localeCompare(b.ItemID));
    }
    if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);

    // 2. Persist to local IndexedDB
    await this.persistCurrentState();

    // 3. Enqueue mutation
    const mutationId = `mut_${timestampMs}_${Math.random().toString(36).substring(2, 6)}`;
    const mutation: OfflineMutation = {
      id: mutationId,
      type: 'STOCK_UPDATE',
      timestamp: timestampMs,
      isoTimestamp: iso,
      clientId: this.clientId,
      issuerId: issuer?.IssuerID || 'local',
      issuerName: issuer?.IssuerName || 'Admin',
      version: updated.Version || 1,
      payload: updated,
      status: 'PENDING',
      retryCount: 0,
    };
    await this.commitOrQueueOffline(mutation);

    // 4. Broadcast live update to peers
    this.broadcastMessage({ type: 'STOCK_ITEM_UPDATED', payload: updated, issuer, mutationId });

    // 5. Broadcast Collaborative Event
    if (issuer) {
      this.broadcastEvent({
        type: 'STOCK_UPDATED',
        summary: `${issuer.IssuerName} updated inventory item ${item.ItemID} (${item.ItemName}) to ${item.Qty} ${item.Unit || 'units'}`,
        userId: issuer.IssuerID,
        userName: issuer.IssuerName,
        userRole: issuer.Role,
        details: { itemId: item.ItemID, qty: item.Qty },
      });
    }

    return updated;
  }

  async saveStockBatch(items: StockItem[], issuer?: AdminUser) {
    const { iso, timestampMs } = generateMonotonicTimestamp();
    const updatedBatch: StockItem[] = items.map((item) => ({
      ...item,
      UpdatedAt: iso,
      Version: (item.Version || 0) + 1,
      LastUpdatedBy: issuer?.IssuerName || 'System',
      ClientId: this.clientId,
    }));

    // Optimistic merge
    const mergeRes = mergeStockCatalogsLWW(this.cachedStock, updatedBatch);
    this.cachedStock = mergeRes.merged;
    if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
    await this.persistCurrentState();

    const mutationId = `mut_${timestampMs}_batch`;
    const mutation: OfflineMutation = {
      id: mutationId,
      type: 'STOCK_BATCH',
      timestamp: timestampMs,
      isoTimestamp: iso,
      clientId: this.clientId,
      issuerId: issuer?.IssuerID || 'local',
      issuerName: issuer?.IssuerName || 'Admin',
      version: 1,
      payload: updatedBatch,
      status: 'PENDING',
      retryCount: 0,
    };
    await this.commitOrQueueOffline(mutation);

    this.broadcastMessage({ type: 'STOCK_CHANGED', payload: updatedBatch, issuer, mutationId });

    if (issuer) {
      this.broadcastEvent({
        type: 'BATCH_UPDATED',
        summary: `${issuer.IssuerName} performed batch update on ${items.length} inventory items`,
        userId: issuer.IssuerID,
        userName: issuer.IssuerName,
        userRole: issuer.Role,
      });
    }
  }

  async deleteStockItem(itemId: string, issuer?: AdminUser) {
    this.cachedStock = this.cachedStock.filter((item) => item.ItemID !== itemId);
    this.onStockChangeCb?.(this.cachedStock);
    await this.persistCurrentState();
    const mutation = this.createOfflineMutation('STOCK_DELETE', itemId, issuer);
    await this.commitOrQueueOffline(mutation);
    this.broadcastMessage({ type: 'STOCK_ITEM_DELETED', payload: itemId, issuer, mutationId: mutation.id });
  }

  async saveIssueSlipTransaction(params: {
    stockUpdates: StockItem[];
    issueDoc: IssuedDocument;
    movementLogs: MovementLogEntry[];
    issuer: AdminUser;
  }) {
    const { iso, timestampMs } = generateMonotonicTimestamp();

    const stampedStocks = params.stockUpdates.map((s) => ({
      ...s,
      UpdatedAt: iso,
      Version: (s.Version || 0) + 1,
      LastUpdatedBy: params.issuer.IssuerName,
      ClientId: this.clientId,
    }));

    const stampedLogs = params.movementLogs.map((l) => ({
      ...l,
      UpdatedAt: iso,
      ClientId: this.clientId,
    }));

    const stampedDoc: IssuedDocument = {
      ...params.issueDoc,
      updatedAt: iso,
      clientId: this.clientId,
    };

    // 1. Optimistic local updates
    const mergeRes = mergeStockCatalogsLWW(this.cachedStock, stampedStocks);
    this.cachedStock = mergeRes.merged;
    this.cachedLogs = mergeMovementLogs(this.cachedLogs, stampedLogs);
    this.cachedIssuedDocs = mergeDocuments(this.cachedIssuedDocs, [stampedDoc], 'slipNumber');

    if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
    if (this.onLogsChangeCb) this.onLogsChangeCb(this.cachedLogs);
    if (this.onIssuedDocsChangeCb) this.onIssuedDocsChangeCb(this.cachedIssuedDocs);

    // 2. Persist
    await this.persistCurrentState();

    // 3. Queue mutation
    const mutationId = `mut_iss_${timestampMs}`;
    const mutation: OfflineMutation = {
      id: mutationId,
      type: 'ISSUE_TRANSACTION',
      timestamp: timestampMs,
      isoTimestamp: iso,
      clientId: this.clientId,
      issuerId: params.issuer.IssuerID,
      issuerName: params.issuer.IssuerName,
      userRole: params.issuer.Role,
      version: 1,
      payload: {
        stockUpdates: stampedStocks,
        issueDoc: stampedDoc,
        movementLogs: stampedLogs,
        issuer: params.issuer,
      },
      status: 'PENDING',
      retryCount: 0,
    };
    await this.commitOrQueueOffline(mutation);

    // 4. Broadcast live
    this.broadcastMessage({
      type: 'ISSUE_TRANSACTION',
      payload: {
        stockUpdates: stampedStocks,
        issueDoc: stampedDoc,
        movementLogs: stampedLogs,
        issuer: params.issuer,
      },
      mutationId,
    });

    // 5. Broadcast event
    const itemNames = stampedDoc.items.map((i) => `${i.Qty}x ${i.ItemName}`).join(', ');
    this.broadcastEvent({
      type: 'STOCK_ISSUED',
      summary: `${params.issuer.IssuerName} issued [${itemNames}] to ${stampedDoc.deptName} (${stampedDoc.slipNumber})`,
      userId: params.issuer.IssuerID,
      userName: params.issuer.IssuerName,
      userRole: params.issuer.Role,
      details: { slipNumber: stampedDoc.slipNumber, dept: stampedDoc.deptName },
    });
  }

  async saveDeliveryTransaction(params: {
    stockUpdates: StockItem[];
    receivedDoc: ReceivedDocument;
    movementLogs: MovementLogEntry[];
    issuer: AdminUser;
  }) {
    const { iso, timestampMs } = generateMonotonicTimestamp();

    const stampedStocks = params.stockUpdates.map((s) => ({
      ...s,
      UpdatedAt: iso,
      Version: (s.Version || 0) + 1,
      LastUpdatedBy: params.issuer.IssuerName,
      ClientId: this.clientId,
    }));

    const stampedLogs = params.movementLogs.map((l) => ({
      ...l,
      UpdatedAt: iso,
      ClientId: this.clientId,
    }));

    const stampedDoc: ReceivedDocument = {
      ...params.receivedDoc,
      updatedAt: iso,
      clientId: this.clientId,
    };

    const mergeRes = mergeStockCatalogsLWW(this.cachedStock, stampedStocks);
    this.cachedStock = mergeRes.merged;
    this.cachedLogs = mergeMovementLogs(this.cachedLogs, stampedLogs);
    this.cachedReceivedDocs = mergeDocuments(this.cachedReceivedDocs, [stampedDoc], 'voucherNumber');

    if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
    if (this.onLogsChangeCb) this.onLogsChangeCb(this.cachedLogs);
    if (this.onReceivedDocsChangeCb) this.onReceivedDocsChangeCb(this.cachedReceivedDocs);

    await this.persistCurrentState();

    const mutationId = `mut_grn_${timestampMs}`;
    const mutation: OfflineMutation = {
      id: mutationId,
      type: 'DELIVERY_TRANSACTION',
      timestamp: timestampMs,
      isoTimestamp: iso,
      clientId: this.clientId,
      issuerId: params.issuer.IssuerID,
      issuerName: params.issuer.IssuerName,
      version: 1,
      payload: {
        stockUpdates: stampedStocks,
        receivedDoc: stampedDoc,
        movementLogs: stampedLogs,
        issuer: params.issuer,
      },
      status: 'PENDING',
      retryCount: 0,
    };
    await this.commitOrQueueOffline(mutation);

    this.broadcastMessage({
      type: 'DELIVERY_TRANSACTION',
      payload: {
        stockUpdates: stampedStocks,
        receivedDoc: stampedDoc,
        movementLogs: stampedLogs,
        issuer: params.issuer,
      },
      mutationId,
    });

    this.broadcastEvent({
      type: 'STOCK_RECEIVED',
      summary: `${params.issuer.IssuerName} received delivery ${stampedDoc.voucherNumber} (${stampedDoc.deliveryRef})`,
      userId: params.issuer.IssuerID,
      userName: params.issuer.IssuerName,
      userRole: params.issuer.Role,
      details: { voucherNumber: stampedDoc.voucherNumber },
    });
  }

  async saveAdjustmentTransaction(params: {
    stockUpdates: StockItem[];
    adjDoc: AdjustmentDocument;
    movementLogs: MovementLogEntry[];
    issuer: AdminUser;
  }) {
    const { iso, timestampMs } = generateMonotonicTimestamp();

    const stampedStocks = params.stockUpdates.map((s) => ({
      ...s,
      UpdatedAt: iso,
      Version: (s.Version || 0) + 1,
      LastUpdatedBy: params.issuer.IssuerName,
      ClientId: this.clientId,
    }));

    const stampedLogs = params.movementLogs.map((l) => ({
      ...l,
      UpdatedAt: iso,
      ClientId: this.clientId,
    }));

    const stampedDoc: AdjustmentDocument = {
      ...params.adjDoc,
      updatedAt: iso,
      clientId: this.clientId,
    };

    const mergeRes = mergeStockCatalogsLWW(this.cachedStock, stampedStocks);
    this.cachedStock = mergeRes.merged;
    this.cachedLogs = mergeMovementLogs(this.cachedLogs, stampedLogs);
    this.cachedAdjDocs = mergeDocuments(this.cachedAdjDocs, [stampedDoc], 'voucherNumber');

    if (this.onStockChangeCb) this.onStockChangeCb(this.cachedStock);
    if (this.onLogsChangeCb) this.onLogsChangeCb(this.cachedLogs);
    if (this.onAdjDocsChangeCb) this.onAdjDocsChangeCb(this.cachedAdjDocs);

    await this.persistCurrentState();

    const mutationId = `mut_adj_${timestampMs}`;
    const mutation: OfflineMutation = {
      id: mutationId,
      type: 'ADJUSTMENT_TRANSACTION',
      timestamp: timestampMs,
      isoTimestamp: iso,
      clientId: this.clientId,
      issuerId: params.issuer.IssuerID,
      issuerName: params.issuer.IssuerName,
      version: 1,
      payload: {
        stockUpdates: stampedStocks,
        adjDoc: stampedDoc,
        movementLogs: stampedLogs,
        issuer: params.issuer,
      },
      status: 'PENDING',
      retryCount: 0,
    };
    await this.commitOrQueueOffline(mutation);

    this.broadcastMessage({
      type: 'ADJUSTMENT_TRANSACTION',
      payload: {
        stockUpdates: stampedStocks,
        adjDoc: stampedDoc,
        movementLogs: stampedLogs,
        issuer: params.issuer,
      },
      mutationId,
    });

    this.broadcastEvent({
      type: 'ADJUSTMENT_APPROVED',
      summary: `${params.issuer.IssuerName} performed verified stock adjustment ${stampedDoc.voucherNumber} (${stampedDoc.reasonLabel})`,
      userId: params.issuer.IssuerID,
      userName: params.issuer.IssuerName,
      userRole: params.issuer.Role,
      details: { voucherNumber: stampedDoc.voucherNumber },
    });
  }

  async saveAdjustmentRequest(req: StockAdjustmentRequest, issuer: AdminUser) {
    this.cachedAdjReqs = mergeAdjustmentRequests(this.cachedAdjReqs, [req]);
    if (this.onAdjReqsChangeCb) this.onAdjReqsChangeCb(this.cachedAdjReqs);
    await this.persistCurrentState();
    await this.commitOrQueueOffline(this.createOfflineMutation('ADJUSTMENT_REQUEST', req, issuer));

    this.broadcastMessage({ type: 'ADJUSTMENT_REQUEST', payload: req, issuer });

    this.broadcastEvent({
      type: 'ADJUSTMENT_REQUESTED',
      summary: `${issuer.IssuerName} submitted stock adjustment request ${req.id} for ${req.items.length} items`,
      userId: issuer.IssuerID,
      userName: issuer.IssuerName,
      userRole: issuer.Role,
      details: { requestId: req.id },
    });
  }

  async updateAdjustmentRequest(req: StockAdjustmentRequest, reviewer?: AdminUser) {
    this.cachedAdjReqs = mergeAdjustmentRequests(this.cachedAdjReqs, [req]);
    if (this.onAdjReqsChangeCb) this.onAdjReqsChangeCb(this.cachedAdjReqs);
    await this.persistCurrentState();
    await this.commitOrQueueOffline(this.createOfflineMutation('ADJUSTMENT_REQUEST', req, reviewer));

    this.broadcastMessage({ type: 'ADJUSTMENT_REQUEST', payload: req, issuer: reviewer });

    if (reviewer) {
      const isApproved = req.status === 'APPROVED_AND_EXECUTED' || req.status === 'TIMED_ACCESS_GRANTED';
      this.broadcastEvent({
        type: isApproved ? 'ADJUSTMENT_APPROVED' : 'ADJUSTMENT_REJECTED',
        summary: `${reviewer.IssuerName} ${isApproved ? 'approved' : 'rejected'} stock adjustment request ${req.id}`,
        userId: reviewer.IssuerID,
        userName: reviewer.IssuerName,
        userRole: reviewer.Role,
        details: { requestId: req.id, status: req.status },
      });
    }
  }

  async saveDepartment(dept: Department) {
    this.cachedDepts = [
      ...this.cachedDepts.filter((d) => d.DeptID !== dept.DeptID),
      dept,
    ].sort((a, b) => a.DeptID.localeCompare(b.DeptID));
    if (this.onDeptsChangeCb) this.onDeptsChangeCb(this.cachedDepts);
    await this.persistCurrentState();
    await this.commitOrQueueOffline(this.createOfflineMutation('DEPARTMENT_UPDATE', dept));
    this.broadcastMessage({ type: 'DEPARTMENT_CHANGED', payload: dept });
  }

  async deleteDepartment(deptId: string) {
    this.cachedDepts = this.cachedDepts.filter((dept) => dept.DeptID !== deptId);
    this.onDeptsChangeCb?.(this.cachedDepts);
    await this.persistCurrentState();
    await this.commitOrQueueOffline(this.createOfflineMutation('DEPARTMENT_UPDATE', { deletedId: deptId }));
  }

  async saveManager(mgr: Manager) {
    this.cachedManagers = [
      ...this.cachedManagers.filter((m) => m.ManagerID !== mgr.ManagerID),
      mgr,
    ].sort((a, b) => a.ManagerID.localeCompare(b.ManagerID));
    if (this.onManagersChangeCb) this.onManagersChangeCb(this.cachedManagers);
    await this.persistCurrentState();
    await this.commitOrQueueOffline(this.createOfflineMutation('MANAGER_UPDATE', mgr));
    this.broadcastMessage({ type: 'MANAGER_CHANGED', payload: mgr });
  }

  async deleteManager(managerId: string) {
    this.cachedManagers = this.cachedManagers.filter((manager) => manager.ManagerID !== managerId);
    this.onManagersChangeCb?.(this.cachedManagers);
    await this.persistCurrentState();
    await this.commitOrQueueOffline(this.createOfflineMutation('MANAGER_UPDATE', { deletedId: managerId }));
  }

  async saveAdminUser(admin: AdminUser) {
    this.cachedAdmins = [
      ...this.cachedAdmins.filter((a) => a.IssuerID !== admin.IssuerID),
      admin,
    ].sort((a, b) => a.IssuerID.localeCompare(b.IssuerID));
    if (this.onAdminsChangeCb) this.onAdminsChangeCb(this.cachedAdmins);
    await this.persistCurrentState();
    this.broadcastMessage({ type: 'ADMIN_CHANGED', payload: admin });
  }

  async saveBackupSnapshot(backup: BackupSnapshot, issuer?: AdminUser) {
    this.cachedBackups = [backup, ...this.cachedBackups.filter((b) => b.id !== backup.id)];
    if (this.onBackupsChangeCb) this.onBackupsChangeCb(this.cachedBackups);
    await this.persistCurrentState();
    if (hasPermission(issuer, 'manageBackups')) {
      await this.commitOrQueueOffline(this.createOfflineMutation('BACKUP_UPDATE', backup, issuer));
    }
    this.broadcastMessage({ type: 'BACKUP_CREATED', payload: backup });

    this.broadcastEvent({
      type: 'BACKUP_CREATED',
      summary: `${backup.issuerName} created local database snapshot (${backup.id} - ${backup.type})`,
      userId: backup.issuerId,
      userName: backup.issuerName,
    });
  }

  async deleteBackupSnapshot(snapshotId: string, issuer?: AdminUser) {
    this.cachedBackups = this.cachedBackups.filter((backup) => backup.id !== snapshotId);
    this.onBackupsChangeCb?.(this.cachedBackups);
    await this.persistCurrentState();
    await this.commitOrQueueOffline(this.createOfflineMutation('BACKUP_UPDATE', { deletedId: snapshotId }, issuer));
  }

  async pruneBackupSnapshots(retentionDays: number, issuer?: AdminUser) {
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    this.cachedBackups = this.cachedBackups.filter((backup) => new Date(backup.timestamp).getTime() >= cutoff);
    this.onBackupsChangeCb?.(this.cachedBackups);
    await this.persistCurrentState();
    await this.commitOrQueueOffline(this.createOfflineMutation('BACKUP_UPDATE', { retentionDays }, issuer));
  }

  async restoreFullBackup(payload: BackupSnapshot['payload'], restorer: AdminUser) {
    await this.importInventoryState(payload);
    this.broadcastMessage({ type: 'BACKUP_RESTORED', payload, restorer });

    this.broadcastEvent({
      type: 'BACKUP_RESTORED',
      summary: `${restorer.IssuerName} restored full database snapshot across all active user sessions`,
      userId: restorer.IssuerID,
      userName: restorer.IssuerName,
      userRole: restorer.Role,
    });
  }

  async importInventoryState(state: Partial<InventoryState>) {
    if (this.remoteAdapter?.importState) {
      const result = await this.remoteAdapter.importState(state);
      this.serverRevision = result.revision;
      this.setCachedState(result.state);
    } else {
      const merged: InventoryState = {
        stockItems: state.stockItems ?? this.cachedStock,
        movementLogs: state.movementLogs ?? this.cachedLogs,
        admins: state.admins ?? this.cachedAdmins,
        departments: state.departments ?? this.cachedDepts,
        managers: state.managers ?? this.cachedManagers,
        issuedDocs: state.issuedDocs ?? this.cachedIssuedDocs,
        receivedDocs: state.receivedDocs ?? this.cachedReceivedDocs,
        adjustmentDocs: state.adjustmentDocs ?? this.cachedAdjDocs,
        adjustmentRequests: state.adjustmentRequests ?? this.cachedAdjReqs,
        backups: state.backups ?? this.cachedBackups,
      };
      this.setCachedState(merged);
    }
    await this.persistCurrentState();
    await clearAllMutations();
    this.cachedPendingMutations = [];
    this.onPendingMutationsChangeCb?.([]);
  }

  // ===========================================================================
  // PWA BACKGROUND SYNC & MUTATION QUEUE DRAINER
  // ===========================================================================

  private applyMutationToCachedState(mut: OfflineMutation): void {
    switch (mut.type) {
      case 'STOCK_UPDATE': {
        const item = mut.payload as StockItem | undefined;
        if (!item?.ItemID) break;
        const existing = this.cachedStock.find((s) => s.ItemID === item.ItemID);
        if (!existing) {
          this.cachedStock = [...this.cachedStock, item].sort((a, b) =>
            a.ItemID.localeCompare(b.ItemID)
          );
        } else {
          const res = resolveStockItemLWW(existing, item);
          this.cachedStock = this.cachedStock.map((s) =>
            s.ItemID === item.ItemID ? res.resolved : s
          );
        }
        break;
      }

      case 'STOCK_BATCH': {
        if (Array.isArray(mut.payload)) {
          this.cachedStock = mergeStockCatalogsLWW(this.cachedStock, mut.payload).merged;
        }
        break;
      }

      case 'STOCK_DELETE': {
        if (typeof mut.payload === 'string' && mut.payload) {
          this.cachedStock = this.cachedStock.filter((item) => item.ItemID !== mut.payload);
        }
        break;
      }

      case 'ISSUE_TRANSACTION': {
        const p = mut.payload as {
          stockUpdates?: StockItem[];
          issueDoc?: IssuedDocument;
          movementLogs?: MovementLogEntry[];
        } | undefined;
        if (Array.isArray(p?.stockUpdates)) {
          this.cachedStock = mergeStockCatalogsLWW(this.cachedStock, p.stockUpdates).merged;
        }
        if (Array.isArray(p?.movementLogs)) {
          this.cachedLogs = mergeMovementLogs(this.cachedLogs, p.movementLogs);
        }
        if (p?.issueDoc) {
          this.cachedIssuedDocs = mergeDocuments(this.cachedIssuedDocs, [p.issueDoc], 'slipNumber');
        }
        break;
      }

      case 'DELIVERY_TRANSACTION': {
        const p = mut.payload as {
          stockUpdates?: StockItem[];
          receivedDoc?: ReceivedDocument;
          movementLogs?: MovementLogEntry[];
        } | undefined;
        if (Array.isArray(p?.stockUpdates)) {
          this.cachedStock = mergeStockCatalogsLWW(this.cachedStock, p.stockUpdates).merged;
        }
        if (Array.isArray(p?.movementLogs)) {
          this.cachedLogs = mergeMovementLogs(this.cachedLogs, p.movementLogs);
        }
        if (p?.receivedDoc) {
          this.cachedReceivedDocs = mergeDocuments(
            this.cachedReceivedDocs,
            [p.receivedDoc],
            'voucherNumber'
          );
        }
        break;
      }

      case 'ADJUSTMENT_TRANSACTION': {
        const p = mut.payload as {
          stockUpdates?: StockItem[];
          adjDoc?: AdjustmentDocument;
          movementLogs?: MovementLogEntry[];
        } | undefined;
        if (Array.isArray(p?.stockUpdates)) {
          this.cachedStock = mergeStockCatalogsLWW(this.cachedStock, p.stockUpdates).merged;
        }
        if (Array.isArray(p?.movementLogs)) {
          this.cachedLogs = mergeMovementLogs(this.cachedLogs, p.movementLogs);
        }
        if (p?.adjDoc) {
          this.cachedAdjDocs = mergeDocuments(this.cachedAdjDocs, [p.adjDoc], 'voucherNumber');
        }
        break;
      }

      case 'ADJUSTMENT_REQUEST': {
        if (mut.payload) {
          this.cachedAdjReqs = mergeAdjustmentRequests(this.cachedAdjReqs, [
            mut.payload as StockAdjustmentRequest,
          ]);
        }
        break;
      }

      case 'DEPARTMENT_UPDATE': {
        const p = mut.payload as Department | { deletedId?: string } | undefined;
        if (p && 'deletedId' in p && p.deletedId) {
          this.cachedDepts = this.cachedDepts.filter((d) => d.DeptID !== p.deletedId);
        } else if (p && 'DeptID' in p) {
          this.cachedDepts = [
            ...this.cachedDepts.filter((d) => d.DeptID !== p.DeptID),
            p,
          ].sort((a, b) => a.DeptID.localeCompare(b.DeptID));
        }
        break;
      }

      case 'MANAGER_UPDATE': {
        const p = mut.payload as Manager | { deletedId?: string } | undefined;
        if (p && 'deletedId' in p && p.deletedId) {
          this.cachedManagers = this.cachedManagers.filter((m) => m.ManagerID !== p.deletedId);
        } else if (p && 'ManagerID' in p) {
          this.cachedManagers = [
            ...this.cachedManagers.filter((m) => m.ManagerID !== p.ManagerID),
            p,
          ].sort((a, b) => a.ManagerID.localeCompare(b.ManagerID));
        }
        break;
      }

      case 'ADMIN_UPDATE': {
        const p = mut.payload as AdminUser | undefined;
        if (p?.IssuerID) {
          this.cachedAdmins = [
            ...this.cachedAdmins.filter((a) => a.IssuerID !== p.IssuerID),
            p,
          ].sort((a, b) => a.IssuerID.localeCompare(b.IssuerID));
        }
        break;
      }

      case 'BACKUP_UPDATE': {
        const p = mut.payload as
          | BackupSnapshot
          | { deletedId?: string; retentionDays?: number }
          | undefined;
        if (p && 'deletedId' in p && p.deletedId) {
          this.cachedBackups = this.cachedBackups.filter((b) => b.id !== p.deletedId);
        } else if (p && 'retentionDays' in p && typeof p.retentionDays === 'number') {
          const cutoff = Date.now() - p.retentionDays * 24 * 60 * 60 * 1000;
          this.cachedBackups = this.cachedBackups.filter(
            (b) => new Date(b.timestamp).getTime() >= cutoff
          );
        } else if (p && 'id' in p) {
          this.cachedBackups = [p, ...this.cachedBackups.filter((b) => b.id !== p.id)];
        }
        break;
      }
    }
  }

  private async markMutationsStatus(
    targetIds: Set<string>,
    status: OfflineMutation['status'],
    errorDetails?: { errorMessage?: string; errorStatus?: number; incrementRetry?: boolean }
  ): Promise<OfflineMutation[]> {
    const attemptAt = Date.now();
    const updatedList: OfflineMutation[] = [];

    for (const mut of this.cachedPendingMutations) {
      if (targetIds.has(mut.id)) {
        const nextMut: OfflineMutation = {
          ...mut,
          status,
          retryCount: errorDetails?.incrementRetry ? (mut.retryCount || 0) + 1 : mut.retryCount || 0,
          ...(status === 'FAILED'
            ? {
                errorMessage: errorDetails?.errorMessage ?? mut.errorMessage,
                lastErrorStatus: errorDetails?.errorStatus ?? mut.lastErrorStatus,
                lastAttemptAt: attemptAt,
              }
            : status === 'SYNCING'
            ? { lastAttemptAt: attemptAt }
            : {}),
        };
        await updateOfflineMutation(nextMut);
        updatedList.push(nextMut);
      } else {
        updatedList.push(mut);
      }
    }

    this.cachedPendingMutations = updatedList;
    this.onPendingMutationsChangeCb?.(this.cachedPendingMutations);
    return updatedList;
  }

  async drainPendingMutations(options?: {
    reconnectedFromOffline?: boolean;
    mutationIds?: string[];
    refreshBeforeCommit?: boolean;
    autoOnlyPending?: boolean;
  }): Promise<number> {
    if (this.activeDrainPromise) {
      return await this.activeDrainPromise;
    }

    const runDrain = async (): Promise<number> => {
      if ((typeof navigator !== 'undefined' && !navigator.onLine) || !this.isAuthenticated) {
        return 0;
      }

      const storedMutations = await getPendingMutations();
      const mergedById = new Map<string, OfflineMutation>();
      for (const m of storedMutations) {
        if (m?.id) mergedById.set(m.id, m);
      }
      for (const m of this.cachedPendingMutations) {
        if (m?.id && !mergedById.has(m.id)) mergedById.set(m.id, m);
      }
      const allSorted = Array.from(mergedById.values()).sort((a, b) => a.timestamp - b.timestamp);
      this.cachedPendingMutations = allSorted;

      const requestedIds = options?.mutationIds ? new Set(options.mutationIds) : null;
      const mutations = allSorted.filter((m) => {
        if (requestedIds) return requestedIds.has(m.id);
        if (options?.autoOnlyPending) return m.status !== 'FAILED';
        return true;
      });

      if (mutations.length === 0) {
        return 0;
      }

      const total = mutations.length;
      const targetIdSet = new Set(mutations.map((m) => m.id));
      const reconnected =
        options?.reconnectedFromOffline ?? (this.wasOffline || this.syncProgress.reconnectedFromOffline);
      const startedAt = Date.now();
      const isTargetedRetry = Boolean(requestedIds && requestedIds.size === 1);
      const firstLabel = describeOfflineMutation(mutations[0]);

      this.clearCompletedProgressTimer();
      this.updateSyncStatus('DRAINING');

      await this.markMutationsStatus(targetIdSet, 'SYNCING');

      this.updateSyncProgress({
        phase: 'SYNCING_STATE',
        totalQueued: total,
        processedCount: 0,
        remainingCount: total,
        percentage: 8,
        currentMutationId: mutations[0]?.id,
        currentMutationType: mutations[0]?.type,
        currentMutationLabel: isTargetedRetry
          ? `Retrying: ${firstLabel}`
          : `Uploading snapshot (${total} queued transaction${total === 1 ? '' : 's'})...`,
        startedAt,
        reconnectedFromOffline: reconnected,
      });

      let processedCount = 0;

      try {
        if (
          this.remoteAdapter &&
          (options?.refreshBeforeCommit || mutations.some((m) => m.lastErrorStatus === 409 || m.status === 'FAILED'))
        ) {
          try {
            const remote = await this.remoteAdapter.getState();
            this.serverRevision = remote.revision;
            this.setCachedState(remote.state);
          } catch (refreshErr) {
            if (refreshErr instanceof RemoteSyncError && refreshErr.status === 401) {
              this.setAuthenticated(false);
              this.onAuthRequiredCb?.();
              const msg = refreshErr.message || 'Authentication required. Sign in to sync queued transactions.';
              await this.markMutationsStatus(targetIdSet, 'FAILED', {
                errorMessage: msg,
                errorStatus: 401,
                incrementRetry: true,
              });
              this.updateSyncStatus('ERROR');
              this.updateSyncProgress({
                phase: 'FAILED',
                totalQueued: total,
                processedCount: 0,
                remainingCount: total,
                percentage: 0,
                currentMutationId: mutations[0]?.id,
                currentMutationType: mutations[0]?.type,
                currentMutationLabel: firstLabel,
                startedAt,
                errorMessage: msg,
                errorStatus: 401,
                failedMutationIds: Array.from(targetIdSet),
                failedCount: total,
                reconnectedFromOffline: reconnected,
              });
              return 0;
            }
            if (refreshErr instanceof RemoteSyncError && refreshErr.status !== 404) {
              throw refreshErr;
            }
          }
        }

        for (const mut of mutations) {
          this.applyMutationToCachedState(mut);
        }

        const wasAuthBeforeCommit = this.isAuthenticated;
        if (!(await this.commitServerState())) {
          const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine;
          const authLost = wasAuthBeforeCommit && !this.isAuthenticated;

          if (isOnlineNow && authLost) {
            const msg = 'Session expired. Sign in again to re-process queued transactions.';
            await this.markMutationsStatus(targetIdSet, 'FAILED', {
              errorMessage: msg,
              errorStatus: 401,
              incrementRetry: true,
            });
            this.updateSyncStatus('ERROR');
            this.updateSyncProgress({
              phase: 'FAILED',
              totalQueued: total,
              processedCount: 0,
              remainingCount: total,
              percentage: 0,
              currentMutationId: mutations[0]?.id,
              currentMutationType: mutations[0]?.type,
              currentMutationLabel: firstLabel,
              startedAt,
              errorMessage: msg,
              errorStatus: 401,
              failedMutationIds: Array.from(targetIdSet),
              failedCount: total,
              reconnectedFromOffline: reconnected,
            });
            return 0;
          }

          if (isOnlineNow) {
            const msg = 'Server did not accept the offline snapshot. Check connection and retry.';
            await this.markMutationsStatus(targetIdSet, 'FAILED', {
              errorMessage: msg,
              errorStatus: 0,
              incrementRetry: true,
            });
            this.updateSyncStatus('ERROR');
            this.updateSyncProgress({
              phase: 'FAILED',
              totalQueued: total,
              processedCount: 0,
              remainingCount: total,
              percentage: 0,
              currentMutationId: mutations[0]?.id,
              currentMutationType: mutations[0]?.type,
              currentMutationLabel: firstLabel,
              startedAt,
              errorMessage: msg,
              errorStatus: 0,
              failedMutationIds: Array.from(targetIdSet),
              failedCount: total,
              reconnectedFromOffline: reconnected,
            });
            return 0;
          }

          await this.markMutationsStatus(targetIdSet, 'PENDING');
          this.updateSyncStatus('OFFLINE');
          this.updateSyncProgress({ ...IDLE_SYNC_PROGRESS });
          return 0;
        }

        for (let i = 0; i < mutations.length; i++) {
          const mut = mutations[i];
          const mutLabel = describeOfflineMutation(mut);

          this.updateSyncProgress({
            phase: 'REPLAYING',
            totalQueued: total,
            processedCount,
            remainingCount: total - processedCount,
            percentage: Math.max(10, Math.round(((processedCount + 0.5) / total) * 100)),
            currentMutationId: mut.id,
            currentMutationType: mut.type,
            currentMutationLabel: mutLabel,
            startedAt,
            reconnectedFromOffline: reconnected,
          });

          if (mut.type === 'STOCK_DELETE') {
            this.broadcastMessage({ type: 'STOCK_ITEM_DELETED', payload: mut.payload });
          } else if (mut.type === 'STOCK_UPDATE') {
            this.broadcastMessage({ type: 'STOCK_ITEM_UPDATED', payload: mut.payload });
          } else if (mut.type === 'STOCK_BATCH') {
            this.broadcastMessage({ type: 'STOCK_CHANGED', payload: mut.payload });
          } else if (mut.type === 'ISSUE_TRANSACTION') {
            this.broadcastMessage({ type: 'ISSUE_TRANSACTION', payload: mut.payload });
          } else if (mut.type === 'DELIVERY_TRANSACTION') {
            this.broadcastMessage({ type: 'DELIVERY_TRANSACTION', payload: mut.payload });
          } else if (mut.type === 'ADJUSTMENT_TRANSACTION') {
            this.broadcastMessage({ type: 'ADJUSTMENT_TRANSACTION', payload: mut.payload });
          } else if (mut.type === 'ADJUSTMENT_REQUEST') {
            this.broadcastMessage({ type: 'ADJUSTMENT_REQUEST', payload: mut.payload });
          } else if (mut.type === 'DEPARTMENT_UPDATE') {
            this.broadcastMessage({ type: 'DEPARTMENT_CHANGED', payload: mut.payload });
          } else if (mut.type === 'MANAGER_UPDATE') {
            this.broadcastMessage({ type: 'MANAGER_CHANGED', payload: mut.payload });
          } else if (mut.type === 'ADMIN_UPDATE') {
            this.broadcastMessage({ type: 'ADMIN_CHANGED', payload: mut.payload });
          }

          await removeMutationFromQueue(mut.id);
          this.cachedPendingMutations = this.cachedPendingMutations.filter((m) => m.id !== mut.id);
          this.onPendingMutationsChangeCb?.(this.cachedPendingMutations);

          processedCount += 1;
          this.updateSyncProgress({
            phase: 'REPLAYING',
            totalQueued: total,
            processedCount,
            remainingCount: Math.max(0, total - processedCount),
            percentage: Math.round((processedCount / total) * 100),
            currentMutationId: mut.id,
            currentMutationType: mut.type,
            currentMutationLabel: mutLabel,
            startedAt,
            reconnectedFromOffline: reconnected,
          });
        }
      } catch (error) {
        console.warn('[RealtimeSyncService] Mutation drain failed:', error);
        const errorStatus = error instanceof RemoteSyncError ? error.status : undefined;
        const message =
          error instanceof Error && error.message
            ? error.message
            : 'Unable to finish syncing queued transactions.';

        const remainingIdsToMark = new Set(
          mutations.slice(processedCount).map((m) => m.id)
        );
        await this.markMutationsStatus(remainingIdsToMark, 'FAILED', {
          errorMessage: message,
          errorStatus,
          incrementRetry: true,
        });

        this.updateSyncStatus('ERROR');
        this.updateSyncProgress({
          phase: 'FAILED',
          totalQueued: total,
          processedCount,
          remainingCount: Math.max(0, total - processedCount),
          percentage: Math.round((processedCount / total) * 100),
          currentMutationId: mutations[processedCount]?.id ?? mutations[0]?.id,
          currentMutationType: mutations[processedCount]?.type ?? mutations[0]?.type,
          currentMutationLabel: describeOfflineMutation(mutations[processedCount] ?? mutations[0]),
          startedAt,
          errorMessage: message,
          errorStatus,
          failedMutationIds: Array.from(remainingIdsToMark),
          failedCount: remainingIdsToMark.size,
          reconnectedFromOffline: reconnected,
        });
        return processedCount;
      }

      const remainingFromDb = await getPendingMutations();
      if (remainingFromDb.length > 0) {
        this.cachedPendingMutations = remainingFromDb;
      }
      this.onPendingMutationsChangeCb?.(this.cachedPendingMutations);

      const remainingFailed = this.cachedPendingMutations.filter((m) => m.status === 'FAILED');

      this.updateSyncStatus(remainingFailed.length > 0 ? 'ERROR' : 'CONNECTED');
      this.updateSyncProgress({
        phase: 'COMPLETED',
        totalQueued: total,
        processedCount: total,
        remainingCount: remainingFailed.length,
        percentage: 100,
        startedAt,
        completedAt: Date.now(),
        errorMessage: remainingFailed[0]?.errorMessage,
        errorStatus: remainingFailed[0]?.lastErrorStatus,
        failedMutationIds: remainingFailed.map((m) => m.id),
        failedCount: remainingFailed.length,
        reconnectedFromOffline: reconnected,
      });

      if (remainingFailed.length === 0) {
        this.completedClearTimer = setTimeout(() => {
          if (this.syncProgress.phase === 'COMPLETED') {
            this.updateSyncProgress({ ...IDLE_SYNC_PROGRESS });
          }
          this.completedClearTimer = null;
        }, 4000);
      }

      if (processedCount > 0) {
        this.broadcastEvent({
          type: 'QUEUE_DRAINED',
          summary: `PWA Background Sync drained and reconciled ${processedCount} offline mutations seamlessly`,
          userId: 'system',
          userName: 'PWA Sync Engine',
        });
      }

      return processedCount;
    };

    this.activeDrainPromise = runDrain().finally(() => {
      this.activeDrainPromise = null;
    });
    return await this.activeDrainPromise;
  }

  async retryFailedMutation(mutationId: string): Promise<boolean> {
    let target = this.cachedPendingMutations.find((m) => m.id === mutationId);
    if (!target) {
      const stored = await getPendingMutations();
      target = stored.find((m) => m.id === mutationId);
      if (stored.length > 0) {
        this.cachedPendingMutations = stored;
      }
    }
    if (!target) {
      return false;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return false;
    }

    if (!this.isAuthenticated) {
      const msg = 'Authentication required. Sign in before retrying this failed transaction.';
      await this.markMutationsStatus(new Set([mutationId]), 'FAILED', {
        errorMessage: msg,
        errorStatus: 401,
        incrementRetry: true,
      });
      this.updateSyncStatus('ERROR');
      this.updateSyncProgress({
        phase: 'FAILED',
        totalQueued: this.cachedPendingMutations.length,
        processedCount: 0,
        remainingCount: this.cachedPendingMutations.length,
        percentage: 0,
        currentMutationId: mutationId,
        currentMutationType: target.type,
        currentMutationLabel: describeOfflineMutation(target),
        errorMessage: msg,
        errorStatus: 401,
        failedMutationIds: [mutationId],
        failedCount:
          this.cachedPendingMutations.filter((m) => m.status === 'FAILED').length || 1,
        reconnectedFromOffline: this.syncProgress.reconnectedFromOffline,
      });
      return false;
    }

    const processed = await this.drainPendingMutations({
      mutationIds: [mutationId],
      reconnectedFromOffline: this.syncProgress.reconnectedFromOffline,
      refreshBeforeCommit: true,
    });
    return processed > 0;
  }

  async discardFailedMutation(mutationId: string): Promise<void> {
    await removeMutationFromQueue(mutationId);
    this.cachedPendingMutations = this.cachedPendingMutations.filter((m) => m.id !== mutationId);
    this.onPendingMutationsChangeCb?.(this.cachedPendingMutations);

    const remainingFailed = this.cachedPendingMutations.filter((m) => m.status === 'FAILED');
    if (this.cachedPendingMutations.length === 0) {
      if (this.remoteAdapter && (typeof navigator === 'undefined' || navigator.onLine) && this.isAuthenticated) {
        try {
          const remote = await this.remoteAdapter.getState();
          this.serverRevision = remote.revision;
          this.setCachedState(remote.state);
          await this.persistCurrentState();
        } catch {
          // Non-fatal fallback if offline or restricted
        }
      }
      this.updateSyncStatus(
        typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'CONNECTED'
      );
      this.dismissSyncProgress();
      return;
    }

    if (remainingFailed.length > 0) {
      this.updateSyncStatus('ERROR');
      this.updateSyncProgress({
        phase: 'FAILED',
        totalQueued: this.cachedPendingMutations.length,
        processedCount: 0,
        remainingCount: this.cachedPendingMutations.length,
        percentage: 0,
        currentMutationId: remainingFailed[0].id,
        currentMutationType: remainingFailed[0].type,
        currentMutationLabel: describeOfflineMutation(remainingFailed[0]),
        errorMessage: remainingFailed[0].errorMessage,
        errorStatus: remainingFailed[0].lastErrorStatus,
        failedMutationIds: remainingFailed.map((m) => m.id),
        failedCount: remainingFailed.length,
        reconnectedFromOffline: this.syncProgress.reconnectedFromOffline,
      });
    } else {
      this.updateSyncStatus('CONNECTED');
      this.dismissSyncProgress();
    }
  }

  /**
   * Cleanup on teardown
   */
  cleanup() {
    this.stopPresenceHeartbeat();
    this.clearCompletedProgressTimer();
    if (this.queueDrainTimer) clearInterval(this.queueDrainTimer);
    if (this.serverRefreshTimer) clearInterval(this.serverRefreshTimer);
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.handleStorageEvent);
      window.removeEventListener('online', this.handleOnlineEvent);
      window.removeEventListener('offline', this.handleOfflineEvent);
    }
    this.isInitialized = false;
  }
}

export const realtimeSyncService = new RealtimeSyncService();
