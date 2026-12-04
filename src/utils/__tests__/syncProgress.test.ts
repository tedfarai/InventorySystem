import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { OfflineMutation, SyncDrainProgress } from '../../types';
import {
  IDLE_SYNC_PROGRESS,
  buildSyncProgressPresentation,
  describeOfflineMutation,
  diagnoseSyncFailure,
  summarizeMutationTypes,
} from '../syncProgress';
import { RealtimeSyncService } from '../../db/realtimeSyncService';
import { authApi, clearInMemorySessionForTest } from '../../api/inventoryApi';

const originalFetch = globalThis.fetch;
const originalNavigator = globalThis.navigator;

function makeMutation(overrides: Partial<OfflineMutation> = {}): OfflineMutation {
  return {
    id: `mut_${Math.random().toString(36).slice(2, 8)}`,
    type: 'ISSUE_TRANSACTION',
    timestamp: Date.now(),
    isoTimestamp: '2026-12-01T04:00:00.000Z',
    clientId: 'client-1',
    issuerId: 'ADM001',
    issuerName: 'Rachel Pickard',
    version: 1,
    payload: {
      issueDoc: { slipNumber: 'SIV-204' },
    },
    status: 'PENDING',
    retryCount: 0,
    ...overrides,
  };
}

afterEach(() => {
  clearInMemorySessionForTest();
  globalThis.fetch = originalFetch;
  Object.defineProperty(globalThis, 'navigator', {
    value: originalNavigator,
    configurable: true,
    writable: true,
  });
});

describe('syncProgress presentation and mutation formatting', () => {
  it('describes and summarizes queued offline mutations clearly', () => {
    const issue = makeMutation({ type: 'ISSUE_TRANSACTION', payload: { issueDoc: { slipNumber: 'SIV-99' } } });
    const receipt = makeMutation({ type: 'DELIVERY_TRANSACTION', payload: { receivedDoc: { voucherNumber: 'GRN-42' } } });
    const adj = makeMutation({ type: 'ADJUSTMENT_TRANSACTION', payload: { adjDoc: { voucherNumber: 'ADJ-07' } } });

    assert.equal(describeOfflineMutation(issue), 'Issue Slip SIV-99');
    assert.equal(describeOfflineMutation(receipt), 'Goods Receipt GRN-42');
    assert.equal(describeOfflineMutation(adj), 'Stock Adjustment ADJ-07');
    assert.equal(
      summarizeMutationTypes([issue, receipt, adj]),
      '1 Issue · 1 Receipt · 1 Adjustment'
    );
  });

  it('hides the header sync progress bar while offline or completely idle', () => {
    const offlineState = buildSyncProgressPresentation({
      isOffline: true,
      syncStatus: 'OFFLINE',
      pendingMutations: [makeMutation()],
      syncProgress: IDLE_SYNC_PROGRESS,
    });
    assert.equal(offlineState.visible, false);

    const idleOnline = buildSyncProgressPresentation({
      isOffline: false,
      syncStatus: 'CONNECTED',
      pendingMutations: [],
      syncProgress: IDLE_SYNC_PROGRESS,
    });
    assert.equal(idleOnline.visible, false);
  });

  it('shows reconnecting, replaying, completed, and failed states with exact queue counts and error indicators', () => {
    const queue = [
      makeMutation({ id: 'm1', type: 'ISSUE_TRANSACTION' }),
      makeMutation({
        id: 'm2',
        type: 'DELIVERY_TRANSACTION',
        payload: { receivedDoc: { voucherNumber: 'GRN-12' } },
        status: 'FAILED',
        errorMessage: 'Network timeout',
        lastErrorStatus: 0,
        retryCount: 1,
      }),
      makeMutation({ id: 'm3', type: 'STOCK_UPDATE', payload: { ItemID: 'ST-005' } }),
    ];

    const reconnecting = buildSyncProgressPresentation({
      isOffline: false,
      syncStatus: 'CONNECTED',
      pendingMutations: queue,
      syncProgress: {
        phase: 'RECONNECTING',
        totalQueued: 3,
        processedCount: 0,
        remainingCount: 3,
        percentage: 0,
        reconnectedFromOffline: true,
      },
    });
    assert.equal(reconnecting.visible, true);
    assert.equal(reconnecting.showIndeterminate, true);
    assert.equal(reconnecting.countsLine, '0 of 3 processed · 3 remaining');

    const replaying = buildSyncProgressPresentation({
      isOffline: false,
      syncStatus: 'DRAINING',
      pendingMutations: queue.slice(1),
      syncProgress: {
        phase: 'REPLAYING',
        totalQueued: 3,
        processedCount: 1,
        remainingCount: 2,
        percentage: 33,
        currentMutationId: 'm2',
        currentMutationType: 'DELIVERY_TRANSACTION',
        currentMutationLabel: 'Goods Receipt GRN-12',
        reconnectedFromOffline: true,
      },
    });
    assert.equal(replaying.visible, true);
    assert.equal(replaying.tone, 'teal');
    assert.equal(replaying.detailLine, 'Processing: Goods Receipt GRN-12');
    assert.equal(replaying.countsLine, '1 of 3 processed · 2 remaining');
    assert.equal(replaying.percentage, 33);

    const completed = buildSyncProgressPresentation({
      isOffline: false,
      syncStatus: 'CONNECTED',
      pendingMutations: [],
      syncProgress: {
        phase: 'COMPLETED',
        totalQueued: 3,
        processedCount: 3,
        remainingCount: 0,
        percentage: 100,
        reconnectedFromOffline: true,
      },
    });
    assert.equal(completed.visible, true);
    assert.equal(completed.tone, 'emerald');
    assert.equal(completed.percentage, 100);
    assert.equal(completed.countsLine, '3 of 3 processed · 0 remaining');
    assert.equal(completed.showDismissButton, true);
    assert.equal(completed.hasErrors, false);

    const failed = buildSyncProgressPresentation({
      isOffline: false,
      syncStatus: 'ERROR',
      pendingMutations: queue.slice(1),
      syncProgress: {
        phase: 'FAILED',
        totalQueued: 3,
        processedCount: 1,
        remainingCount: 2,
        percentage: 33,
        errorMessage: 'Network timeout',
        reconnectedFromOffline: true,
      },
    });
    assert.equal(failed.visible, true);
    assert.equal(failed.tone, 'rose');
    assert.equal(failed.showRetryButton, true);
    assert.equal(failed.detailLine, 'Network timeout');
    assert.equal(failed.hasErrors, true);
    assert.equal(failed.failedCount, 1);
    assert.equal(failed.errorIndicatorLabel, '1 Failed');
    assert.equal(failed.failureDiagnostic?.category, 'NETWORK_OFFLINE');
  });

  it('keeps the rose error indicator visible when queued mutations remain FAILED even in IDLE phase', () => {
    const failedQueue = [
      makeMutation({
        id: 'm-perm',
        type: 'STOCK_DELETE',
        payload: 'ST-001',
        status: 'FAILED',
        errorMessage: 'Only the superior administrator may perform this action.',
        lastErrorStatus: 403,
        retryCount: 1,
      }),
    ];
    const pres = buildSyncProgressPresentation({
      isOffline: false,
      syncStatus: 'ERROR',
      pendingMutations: failedQueue,
      syncProgress: IDLE_SYNC_PROGRESS,
      isAuthenticated: true,
      currentUserId: 'STF002',
    });
    assert.equal(pres.visible, true);
    assert.equal(pres.tone, 'rose');
    assert.equal(pres.hasErrors, true);
    assert.equal(pres.failedCount, 1);
    assert.equal(pres.showRetryButton, true);
    assert.equal(pres.failureDiagnostic?.category, 'PERMISSION_DENIED');
    assert.match(pres.failureDiagnostic?.advice || '', /ADM001/);
  });

  it('surfaces a pending queue prompt back online before drain starts or when unauthenticated', () => {
    const queue = [makeMutation()];
    const signedInPending = buildSyncProgressPresentation({
      isOffline: false,
      syncStatus: 'CONNECTED',
      pendingMutations: queue,
      syncProgress: IDLE_SYNC_PROGRESS,
      isAuthenticated: true,
    });
    assert.equal(signedInPending.visible, true);
    assert.equal(signedInPending.showSyncNowButton, true);
    assert.equal(signedInPending.countsLine, '0 of 1 processed · 1 remaining');

    const signedOutPending = buildSyncProgressPresentation({
      isOffline: false,
      syncStatus: 'CONNECTED',
      pendingMutations: queue,
      syncProgress: IDLE_SYNC_PROGRESS,
      isAuthenticated: false,
    });
    assert.equal(signedOutPending.visible, true);
    assert.equal(signedOutPending.showSyncNowButton, false);
    assert.match(signedOutPending.headline, /Sign In/i);
  });

  it('classifies sync failure reasons and provides tailored advice mapped to Paramount system features', () => {
    const authDiag = diagnoseSyncFailure({
      errorStatus: 401,
      errorMessage: 'Authentication required.',
      mutationType: 'ISSUE_TRANSACTION',
      isAuthenticated: false,
    });
    assert.equal(authDiag.category, 'AUTH_EXPIRED');
    assert.equal(authDiag.suggestedAction, 'LOGIN');
    assert.match(authDiag.advice, /Log In/i);

    const adjPermDiag = diagnoseSyncFailure({
      errorStatus: 403,
      errorMessage: 'Timed access required.',
      mutationType: 'ADJUSTMENT_TRANSACTION',
    });
    assert.equal(adjPermDiag.category, 'PERMISSION_DENIED');
    assert.match(adjPermDiag.advice, /Timed Access Window|Authorization Portal/i);

    const conflictDiag = diagnoseSyncFailure({
      errorStatus: 409,
      errorMessage: 'Revision mismatch.',
      mutationType: 'STOCK_UPDATE',
    });
    assert.equal(conflictDiag.category, 'REVISION_CONFLICT');
    assert.equal(conflictDiag.suggestedAction, 'RETRY');
    assert.match(conflictDiag.advice, /Last-Write-Wins|Refresh Data|Retry/i);

    const validationDiag = diagnoseSyncFailure({
      errorStatus: 422,
      errorMessage: 'Insufficient stock balance for item ST-002.',
      mutationType: 'ISSUE_TRANSACTION',
    });
    assert.equal(validationDiag.category, 'VALIDATION_ERROR');
    assert.equal(validationDiag.suggestedAction, 'REFRESH');
    assert.match(validationDiag.advice, /Issue Out Requests|Master Stock Sheet/i);

    const serverDiag = diagnoseSyncFailure({
      errorStatus: 503,
      errorMessage: 'Service temporarily unavailable',
      mutationType: 'DELIVERY_TRANSACTION',
    });
    assert.equal(serverDiag.category, 'SERVER_ERROR');
    assert.equal(serverDiag.suggestedAction, 'RETRY');
  });
});

describe('RealtimeSyncService incremental drain progress', () => {
  it('emits SYNCING_STATE, per-item REPLAYING counts, and COMPLETED 100% when draining queued mutations after coming back online', async () => {
    let onlineFlag = false;
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        get onLine() {
          return onlineFlag;
        },
      },
      configurable: true,
      writable: true,
    });

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/auth/setup') {
        return new Response(
          JSON.stringify({
            user: { IssuerID: 'ADM001', IssuerName: 'Rachel Pickard', Role: 'Procurement Manager', Active: true },
            token: 'drain-test-token',
            expiresAt: Date.now() + 60_000,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === '/api/state' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            revision: 4,
            state: {
              stockItems: [],
              movementLogs: [],
              admins: [],
              departments: [],
              managers: [],
              issuedDocs: [],
              receivedDocs: [],
              adjustmentDocs: [],
              adjustmentRequests: [],
              backups: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === '/api/state' && init?.method === 'PUT') {
        return new Response(
          JSON.stringify({
            revision: 5,
            state: {
              stockItems: [],
              movementLogs: [],
              admins: [],
              departments: [],
              managers: [],
              issuedDocs: [],
              receivedDocs: [],
              adjustmentDocs: [],
              adjustmentRequests: [],
              backups: [],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
    }) as typeof fetch;

    const service = new RealtimeSyncService();
    const progressEvents: SyncDrainProgress[] = [];
    const queueLengths: number[] = [];

    try {
      await service.initialize({
        onSyncProgress: (progress) => progressEvents.push(progress),
        onPendingMutationsChange: (mutations) => queueLengths.push(mutations.length),
      });

      await authApi.setupInitialAdmin({
        issuerName: 'Rachel Pickard',
        role: 'Procurement Manager',
        password: 'very-strong-password-123',
      });
      service.setAuthenticated(true);

      // Queue two transactions while offline
      await service.saveStockItem({
        ItemID: 'ST-001',
        ItemName: 'A4 Bond Paper',
        Category: 'Stationery',
        Qty: 80,
        ReorderLevel: 20,
        Unit: 'Reams',
      });
      await service.saveStockItem({
        ItemID: 'CL-002',
        ItemName: 'Sanitizer 5L',
        Category: 'Cleaning',
        Qty: 25,
        ReorderLevel: 10,
        Unit: 'Bottles',
      });

      assert.equal(queueLengths[queueLengths.length - 1], 2);

      // Reconnect and drain queued transactions
      onlineFlag = true;
      const drained = await service.drainPendingMutations({ reconnectedFromOffline: true });
      assert.equal(drained, 2);

      const phases = progressEvents.map((p) => p.phase);
      assert.ok(phases.includes('SYNCING_STATE'));
      assert.ok(phases.includes('REPLAYING'));
      assert.equal(phases[phases.length - 1], 'COMPLETED');

      const replayingCounts = progressEvents
        .filter((p) => p.phase === 'REPLAYING')
        .map((p) => `${p.processedCount}/${p.totalQueued}`);
      assert.ok(replayingCounts.includes('0/2'));
      assert.ok(replayingCounts.includes('1/2'));
      assert.ok(replayingCounts.includes('2/2'));

      const completedEvent = progressEvents[progressEvents.length - 1];
      assert.equal(completedEvent.percentage, 100);
      assert.equal(completedEvent.remainingCount, 0);
      assert.equal(completedEvent.reconnectedFromOffline, true);
      assert.equal(queueLengths[queueLengths.length - 1], 0);
    } finally {
      service.cleanup();
    }
  });

  it('records per-mutation failure metadata on 403/500 and supports selective retryFailedMutation and discardFailedMutation', async () => {
    let onlineFlag = false;
    let blockDeleteRequests = true;
    let serverState: Record<string, unknown> = {
      stockItems: [],
      movementLogs: [],
      admins: [],
      departments: [],
      managers: [],
      issuedDocs: [],
      receivedDocs: [],
      adjustmentDocs: [],
      adjustmentRequests: [],
      backups: [],
    };
    let revision = 10;

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        get onLine() {
          return onlineFlag;
        },
      },
      configurable: true,
      writable: true,
    });

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/auth/setup') {
        return new Response(
          JSON.stringify({
            user: { IssuerID: 'ADM001', IssuerName: 'Rachel Pickard', Role: 'Procurement Manager', Active: true },
            token: 'retry-test-token',
            expiresAt: Date.now() + 60_000,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === '/api/state' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({ revision, state: serverState }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === '/api/state' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body || '{}'));
        const incomingState = (body && body.state) || body;
        const items = Array.isArray(incomingState?.stockItems) ? incomingState.stockItems : [];
        if (blockDeleteRequests) {
          return new Response(
            JSON.stringify({ error: 'Only the superior administrator may delete or reconcile this batch.' }),
            { status: 403, headers: { 'Content-Type': 'application/json' } }
          );
        }
        revision += 1;
        serverState = {
          ...serverState,
          stockItems: items,
        };
        return new Response(
          JSON.stringify({ revision, state: serverState }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
    }) as typeof fetch;

    const service = new RealtimeSyncService();
    let latestQueue: OfflineMutation[] = [];
    const progressEvents: SyncDrainProgress[] = [];

    try {
      await service.initialize({
        onSyncProgress: (progress) => progressEvents.push(progress),
        onPendingMutationsChange: (mutations) => {
          latestQueue = mutations;
        },
      });

      await authApi.setupInitialAdmin({
        issuerName: 'Rachel Pickard',
        role: 'Procurement Manager',
        password: 'very-strong-password-123',
      });
      service.setAuthenticated(true);

      // Queue two distinct mutations offline
      await service.saveStockItem({
        ItemID: 'ST-010',
        ItemName: 'Gel Pens Box',
        Category: 'Stationery',
        Qty: 40,
        ReorderLevel: 10,
        Unit: 'Boxes',
      });
      await service.saveStockItem({
        ItemID: 'CL-011',
        ItemName: 'Bleach 5L',
        Category: 'Cleaning',
        Qty: 18,
        ReorderLevel: 5,
        Unit: 'Bottles',
      });

      assert.equal(latestQueue.length, 2);
      const firstId = latestQueue[0].id;
      const secondId = latestQueue[1].id;

      // Come online; server rejects batch with 403
      onlineFlag = true;
      const initialDrained = await service.drainPendingMutations({ reconnectedFromOffline: true });
      assert.equal(initialDrained, 0);

      assert.equal(latestQueue.length, 2);
      assert.ok(latestQueue.every((m) => m.status === 'FAILED'));
      assert.ok(latestQueue.every((m) => m.retryCount === 1));
      assert.ok(latestQueue.every((m) => m.lastErrorStatus === 403));
      assert.match(latestQueue[0].errorMessage || '', /superior administrator/i);

      const lastProgress = progressEvents[progressEvents.length - 1];
      assert.equal(lastProgress.phase, 'FAILED');
      assert.equal(lastProgress.errorStatus, 403);
      assert.equal(lastProgress.failedCount, 2);

      // Allow commit and retry ONLY the second failed transaction
      blockDeleteRequests = false;
      const singleRetryOk = await service.retryFailedMutation(secondId);
      assert.equal(singleRetryOk, true);

      // Second transaction is cleared & persisted to server; first remains FAILED until handled
      assert.equal(latestQueue.length, 1);
      assert.equal(latestQueue[0].id, firstId);
      assert.equal(latestQueue[0].status, 'FAILED');
      assert.equal(
        (serverState.stockItems as Array<{ ItemID: string }>).some((s) => s.ItemID === 'CL-011'),
        true
      );

      // Discard remaining failed mutation cleanly
      await service.discardFailedMutation(firstId);
      assert.equal(latestQueue.length, 0);
      assert.equal(progressEvents[progressEvents.length - 1].phase, 'IDLE');
    } finally {
      service.cleanup();
    }
  });
});
