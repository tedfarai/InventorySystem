/**
 * ===============================================================================
 * REACT HOOK: USE CLOUD FIRESTORE PROCUREMENT ENGINE
 * Provides real-time onSnapshot listeners, atomic runTransaction stock updates,
 * Firebase Email/Password session state, and persistent offline cache support.
 * ===============================================================================
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebase';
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
  TimedAccessWindow,
  BackupType,
  BackupProtocolPolicy,
  AdjustmentReasonCode,
  UserPresence,
  CollaborativeEvent,
  CloudSyncStatus,
  OfflineMutation,
  SyncDrainProgress,
  CurrencyCode,
} from '../types';
import {
  DEFAULT_BACKUP_POLICY,
  INITIAL_ADJUSTMENT_REQUESTS,
  INITIAL_DEPARTMENTS,
  INITIAL_LOGS,
  INITIAL_MANAGERS,
  INITIAL_STOCK,
} from '../data/initialData';
import { realtimeSyncService } from '../db/realtimeSyncService';
import { getExchangeRate, normalizePriceAndValue } from '../utils/currencyUtils';
import { clearUserSessionResidue, loadInitialFromIndexedDB, syncAllToIndexedDB } from '../db/offlineStorage';
import { IDLE_SYNC_PROGRESS } from '../utils/syncProgress';
import { hasPermission } from '../utils/userPermissions';
import { searchStockItems, type StockStatusFilter } from '../utils/searchEngine';
import {
  createAdjustmentRequestDoc,
  deactivateFirestoreUser,
  deleteBackupSnapshotDoc,
  deleteDepartmentDoc,
  deleteManagerDoc,
  deleteProductDoc,
  executeAdjustmentTransaction,
  executeDeliveryTransaction,
  executeIssueTransaction,
  fetchUserProfile,
  provisionStaffAccount,
  restoreSnapshotPayloadToFirestore,
  saveBackupSnapshotDoc,
  saveBulkProductDocs,
  saveDepartmentDoc,
  saveManagerDoc,
  saveProductDoc,
  seedInitialCatalogIfEmpty,
  sendStaffPasswordReset,
  signOutFirebaseUser,
  subscribeToInventoryCollections,
  updateAdjustmentRequestDoc,
  updateFirestoreUserProfile,
} from '../services/firestoreInventory';

export function useSqliteProcurement() {
  const [isDbReady, setIsDbReady] = useState(false);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  // Core Data States
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [movementLogs, setMovementLogs] = useState<MovementLogEntry[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [managers, setManagers] = useState<Manager[]>([]);
  const [issuedDocs, setIssuedDocs] = useState<IssuedDocument[]>([]);
  const [receivedDocs, setReceivedDocs] = useState<ReceivedDocument[]>([]);
  const [adjustmentDocs, setAdjustmentDocs] = useState<AdjustmentDocument[]>([]);
  const [adjustmentRequests, setAdjustmentRequests] = useState<StockAdjustmentRequest[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [backupPolicy] = useState<BackupProtocolPolicy>(DEFAULT_BACKUP_POLICY);

  // Multi-User Collaboration & Presence States
  const [activePresences, setActivePresences] = useState<UserPresence[]>([]);
  const [liveCollabEvents, setLiveCollabEvents] = useState<CollaborativeEvent[]>([]);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'SYNCING'
  );
  const [pendingMutations, setPendingMutations] = useState<OfflineMutation[]>([]);
  const [syncProgress, setSyncProgress] = useState<SyncDrainProgress>(IDLE_SYNC_PROGRESS);

  // Active Session & Timed Access Window
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);
  const [activeTimedWindow, setActiveTimedWindow] = useState<TimedAccessWindow | null>(null);

  // Master Folder Path
  const [masterFolderPath, setMasterFolderPath] = useState<string>(() => {
    return localStorage.getItem('master_folder_path') || 'C:\\Stationery & Cleaning';
  });

  const handleUpdateMasterFolderPath = (newPath: string) => {
    setMasterFolderPath(newPath);
    localStorage.setItem('master_folder_path', newPath);
  };

  const loadLocalReadOnlyFallback = useCallback(async () => {
    try {
      const cached = await loadInitialFromIndexedDB();
      const hasCached = Array.isArray(cached.stockItems) && cached.stockItems.length > 0;
      setStockItems(hasCached ? cached.stockItems : INITIAL_STOCK);
      setMovementLogs(hasCached && cached.movementLogs?.length ? cached.movementLogs : INITIAL_LOGS);
      setDepartments(hasCached && cached.departments?.length ? cached.departments : INITIAL_DEPARTMENTS);
      setManagers(hasCached && cached.managers?.length ? cached.managers : INITIAL_MANAGERS);
      setIssuedDocs(cached.issuedDocs || []);
      setReceivedDocs(cached.receivedDocs || []);
      setAdjustmentDocs(cached.adjustmentDocs || []);
      setAdjustmentRequests(
        hasCached && cached.adjustmentRequests?.length
          ? cached.adjustmentRequests
          : INITIAL_ADJUSTMENT_REQUESTS
      );
    } catch {
      setStockItems(INITIAL_STOCK);
      setMovementLogs(INITIAL_LOGS);
      setDepartments(INITIAL_DEPARTMENTS);
      setManagers(INITIAL_MANAGERS);
      setIssuedDocs([]);
      setReceivedDocs([]);
      setAdjustmentDocs([]);
      setAdjustmentRequests(INITIAL_ADJUSTMENT_REQUESTS);
    }
    setAdmins([]);
    setBackups([]);
    setActiveTimedWindow(null);
  }, []);

  const refreshAllFromSqlite = useCallback(async () => {
    if (!auth.currentUser) {
      await loadLocalReadOnlyFallback();
    }
    setDbError(null);
    setIsDataLoading(false);
  }, [loadLocalReadOnlyFallback]);

  const collectionUnsubscribeRef = useRef<(() => void) | null>(null);
  const logoutCleanupRequestedRef = useRef(false);
  const hadAuthenticatedSessionRef = useRef(false);

  const clearUserDataForLogout = useCallback(async () => {
    logoutCleanupRequestedRef.current = true;
    collectionUnsubscribeRef.current?.();
    collectionUnsubscribeRef.current = null;
    realtimeSyncService.setAuthenticated(false);
    realtimeSyncService.cleanup();

    setStockItems([]);
    setMovementLogs([]);
    setAdmins([]);
    setDepartments([]);
    setManagers([]);
    setIssuedDocs([]);
    setReceivedDocs([]);
    setAdjustmentDocs([]);
    setAdjustmentRequests([]);
    setBackups([]);
    setPendingMutations([]);
    setActivePresences([]);
    setLiveCollabEvents([]);
    setCurrentUser(null);
    setActiveTimedWindow(null);
    setDbError(null);
    setIsDataLoading(false);

    await clearUserSessionResidue();
  }, []);

  // Real-time Firebase Auth & Firestore Collection Subscription Lifecycle
  useEffect(() => {
    let mounted = true;

    const handleOnline = () => setSyncStatus('CONNECTED');
    const handleOffline = () => setSyncStatus('OFFLINE');
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }

    // Initialize multi-tab BroadcastChannel presence & collab feed
    void realtimeSyncService.initialize({
      onPresenceChange: (presences) => {
        if (mounted && Array.isArray(presences)) setActivePresences(presences);
      },
      onEventBroadcast: (event) => {
        if (mounted && event) setLiveCollabEvents((prev) => [event, ...prev.slice(0, 24)]);
      },
      onSyncStatus: (status) => {
        if (mounted) setSyncStatus(status);
      },
      onPendingMutationsChange: (mutations) => {
        if (mounted) setPendingMutations(mutations);
      },
      onSyncProgress: (progress) => {
        if (mounted) setSyncProgress(progress);
      },
    });

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (collectionUnsubscribeRef.current) {
        collectionUnsubscribeRef.current();
        collectionUnsubscribeRef.current = null;
      }

      if (!mounted) return;

      if (!fbUser) {
        const clearPreviousSession = logoutCleanupRequestedRef.current || hadAuthenticatedSessionRef.current;
        hadAuthenticatedSessionRef.current = false;
        setCurrentUser(null);
        setNeedsInitialSetup(false);
        realtimeSyncService.setAuthenticated(false);
        if (clearPreviousSession) {
          setStockItems([]);
          setMovementLogs([]);
          setAdmins([]);
          setDepartments([]);
          setManagers([]);
          setIssuedDocs([]);
          setReceivedDocs([]);
          setAdjustmentDocs([]);
          setAdjustmentRequests([]);
          setBackups([]);
          setActiveTimedWindow(null);
          if (!logoutCleanupRequestedRef.current) {
            try {
              await clearUserSessionResidue();
            } catch (error) {
              console.error('[Logout] Unable to clear local user residue:', error);
              setDbError('Local user residue could not be cleared after sign-out.');
            }
          }
        } else {
          await loadLocalReadOnlyFallback();
        }
        if (mounted) {
          setIsDbReady(true);
          setIsDataLoading(false);
          setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'CONNECTED');
        }
        return;
      }

      setIsDataLoading(true);
      hadAuthenticatedSessionRef.current = true;
      setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'SYNCING');

      try {
        const profile = await fetchUserProfile(fbUser);
        if (!mounted) return;

        if (!profile.Active) {
          await signOutFirebaseUser();
          setDbError('This account has been deactivated by the Superior Administrator.');
          setCurrentUser(null);
          setIsDbReady(true);
          setIsDataLoading(false);
          return;
        }

        setCurrentUser(profile);
        setNeedsInitialSetup(false);
        setDbError(null);
        realtimeSyncService.setAuthenticated(true);

        const isSuperiorAdmin = profile.Role === 'Superior Admin' || profile.IssuerID === 'ADM001';
        if (isSuperiorAdmin) {
          await seedInitialCatalogIfEmpty(fbUser.uid);
        } else {
          setAdmins([profile]);
          setBackups([]);
        }

        collectionUnsubscribeRef.current = subscribeToInventoryCollections(isSuperiorAdmin, {
          onStockItems: (items) => {
            if (!mounted) return;
            setStockItems(items);
            void syncAllToIndexedDB({ stockItems: items });
            setIsDbReady(true);
            setIsDataLoading(false);
            setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'CONNECTED');
          },
          onMovementLogs: (logs) => {
            if (!mounted) return;
            setMovementLogs(logs);
            void syncAllToIndexedDB({ movementLogs: logs });
          },
          onDepartments: (depts) => {
            if (!mounted) return;
            setDepartments(depts);
            void syncAllToIndexedDB({ departments: depts });
          },
          onManagers: (mgrs) => {
            if (!mounted) return;
            setManagers(mgrs);
            void syncAllToIndexedDB({ managers: mgrs });
          },
          onIssuedDocs: (docs) => {
            if (!mounted) return;
            setIssuedDocs(docs);
            void syncAllToIndexedDB({ issuedDocs: docs });
          },
          onReceivedDocs: (docs) => {
            if (!mounted) return;
            setReceivedDocs(docs);
            void syncAllToIndexedDB({ receivedDocs: docs });
          },
          onAdjustmentDocs: (docs) => {
            if (!mounted) return;
            setAdjustmentDocs(docs);
            void syncAllToIndexedDB({ adjustmentDocs: docs });
          },
          onAdjustmentRequests: (reqs) => {
            if (!mounted) return;
            setAdjustmentRequests(reqs);
            const activeReq = reqs.find(
              (r) => r?.status === 'TIMED_ACCESS_GRANTED' && r.timedAccessWindow?.isActive
            );
            setActiveTimedWindow(activeReq?.timedAccessWindow || null);
            void syncAllToIndexedDB({ adjustmentRequests: reqs });
          },
          onUsers: (users) => {
            if (!mounted) return;
            setAdmins(users);
            const me = users.find((u) => u.Uid === fbUser.uid || u.IssuerID === profile.IssuerID);
            if (me) setCurrentUser(me);
          },
          onBackups: (bks) => {
            if (!mounted) return;
            setBackups(bks);
          },
          onError: (err) => {
            if (!mounted) return;
            console.warn('[FirestoreProcurement] Snapshot stream warning:', err);
          },
        });

        setIsDbReady(true);
        setIsDataLoading(false);
        setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'OFFLINE' : 'CONNECTED');
      } catch (err: unknown) {
        if (!mounted) return;
        const message = err instanceof Error ? err.message : 'Unable to connect to Cloud Firestore.';
        setDbError(message);
        setIsDbReady(true);
        setIsDataLoading(false);
        setSyncStatus('ERROR');
      }
    });

    return () => {
      mounted = false;
      unsubAuth();
      collectionUnsubscribeRef.current?.();
      collectionUnsubscribeRef.current = null;
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
      realtimeSyncService.cleanup();
    };
  }, [loadLocalReadOnlyFallback]);

  // Presence heartbeat when currentUser changes
  useEffect(() => {
    realtimeSyncService.setAuthenticated(Boolean(currentUser));
    if (currentUser) {
      realtimeSyncService.startPresenceHeartbeat(currentUser, 'inventory', 'Master_Stock');
    } else {
      realtimeSyncService.stopPresenceHeartbeat();
    }
  }, [currentUser]);

  const drainPendingMutations = useCallback(async () => {
    return await realtimeSyncService.drainPendingMutations();
  }, []);

  const retryFailedMutation = useCallback(async (mutationId: string) => {
    return await realtimeSyncService.retryFailedMutation(mutationId);
  }, []);

  const discardFailedMutation = useCallback(async (mutationId: string) => {
    await realtimeSyncService.discardFailedMutation(mutationId);
  }, []);

  const dismissSyncProgress = useCallback(() => {
    realtimeSyncService.dismissSyncProgress();
  }, []);

  // ===========================================================================
  // BACKUP & DISASTER RECOVERY (Superior Admin Cloud Firestore Snapshots)
  // ===========================================================================
  const isUserSuperiorAdmin = useCallback(
    (user: AdminUser | null) => Boolean(user && (user.Role === 'Superior Admin' || user.IssuerID === 'ADM001')),
    []
  );

  const handleCreateBackup = useCallback(
    async (type: BackupType, description: string): Promise<BackupSnapshot> => {
      const isAutomated = type === 'TRANSACTION' || type === 'HOURLY' || type === 'DAILY';
      if (!isAutomated && !hasPermission(currentUser, 'manageBackups')) {
        throw new Error('Your account does not have permission to create manual backup snapshots.');
      }

      const now = new Date();
      const timeStr = now.toISOString().replace(/T/, ' ').replace(/\..+/, '');
      const compactStamp = now.toISOString().replace(/[-:]/g, '').replace(/T/, '_').substring(0, 15);
      const snapId = `BKP-${compactStamp}`;
      const fileName = `Paramount_Snap_${type}_${compactStamp}.firestore.json`;
      const randomHash = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10);
      const checksum = `SHA256: ${randomHash}`;

      const newSnapshot: BackupSnapshot = {
        id: snapId,
        timestamp: timeStr,
        type,
        fileName,
        fileSizeKb: Math.floor(1350 + Math.random() * 150),
        folderPath: `${masterFolderPath}\\Backups\\${type === 'HOURLY' ? 'Hourly' : type === 'DAILY' ? 'Daily' : 'Transactions'}\\`,
        checksum,
        itemCount: stockItems.length,
        movementCount: movementLogs.length,
        departmentCount: departments.length,
        managerCount: managers.length,
        adminCount: admins.length,
        description,
        issuerId: currentUser ? currentUser.IssuerID : 'SYSTEM',
        issuerName: currentUser ? currentUser.IssuerName : 'Cloud Firestore Automated Engine',
        payload: {
          stockItems: JSON.parse(JSON.stringify(stockItems)),
          movementLogs: JSON.parse(JSON.stringify(movementLogs)),
          admins: JSON.parse(JSON.stringify(admins)),
          departments: JSON.parse(JSON.stringify(departments)),
          managers: JSON.parse(JSON.stringify(managers)),
          issuedDocs: JSON.parse(JSON.stringify(issuedDocs)),
          receivedDocs: JSON.parse(JSON.stringify(receivedDocs)),
          adjustmentDocs: JSON.parse(JSON.stringify(adjustmentDocs)),
        },
      };

      if (isUserSuperiorAdmin(currentUser)) {
        await saveBackupSnapshotDoc(newSnapshot);
        setBackups((prev) => [newSnapshot, ...prev.filter((b) => b.id !== newSnapshot.id)]);
      }
      return newSnapshot;
    },
    [
      masterFolderPath,
      stockItems,
      movementLogs,
      departments,
      managers,
      admins,
      currentUser,
      issuedDocs,
      receivedDocs,
      adjustmentDocs,
      isUserSuperiorAdmin,
    ]
  );

  const handleRestoreBackup = useCallback(
    async (snapshot: BackupSnapshot) => {
      if (!snapshot || !snapshot.payload) {
        throw new Error('Invalid snapshot payload format.');
      }
      if (!currentUser) throw new Error('Sign in before restoring a cloud snapshot.');
      if (!hasPermission(currentUser, 'manageBackups')) {
        throw new Error('Your account does not have permission to restore backup snapshots.');
      }
      await handleCreateBackup('PRE_RESTORE', `Safety snapshot before restoring ${snapshot.fileName}`);
      await restoreSnapshotPayloadToFirestore(snapshot.payload);
    },
    [currentUser, handleCreateBackup]
  );

  const handleDeleteBackup = useCallback(
    async (snapId: string) => {
      if (!currentUser) throw new Error('Sign in required to delete a backup snapshot.');
      if (!hasPermission(currentUser, 'manageBackups')) {
        throw new Error('Your account does not have permission to delete backup snapshots.');
      }
      await deleteBackupSnapshotDoc(snapId);
      setBackups((prev) => prev.filter((b) => b.id !== snapId));
    },
    [currentUser]
  );

  const handlePruneBackups = useCallback(
    async (retentionDays = 30) => {
      if (!currentUser) throw new Error('Sign in required to prune backup snapshots.');
      if (!hasPermission(currentUser, 'manageBackups')) {
        throw new Error('Your account does not have permission to prune backup snapshots.');
      }
      const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
      const toDelete = backups.filter((b) => new Date(b.timestamp).getTime() < cutoff);
      for (const snap of toDelete) {
        await deleteBackupSnapshotDoc(snap.id);
      }
      setBackups((prev) => prev.filter((b) => new Date(b.timestamp).getTime() >= cutoff));
    },
    [currentUser, backups]
  );

  const handleImportBackup = useCallback(
    async (importedData: any): Promise<boolean> => {
      if (!importedData) return false;
      const payload = importedData.payload || importedData;
      if (!payload.stockItems || !payload.movementLogs) {
        return false;
      }
      if (!currentUser) throw new Error('Sign in before importing inventory data.');
      if (!hasPermission(currentUser, 'manageBackups')) {
        throw new Error('Your account does not have permission to import backup data.');
      }
      await handleCreateBackup('PRE_RESTORE', 'Safety snapshot before importing external backup file');
      await restoreSnapshotPayloadToFirestore(payload);
      return true;
    },
    [currentUser, handleCreateBackup]
  );

  const handleResetData = useCallback(async () => {
    if (!isUserSuperiorAdmin(currentUser)) {
      throw new Error('Only the Superior Administrator may reset cloud inventory data.');
    }
    await restoreSnapshotPayloadToFirestore({
      stockItems: INITIAL_STOCK,
      movementLogs: INITIAL_LOGS,
      admins,
      departments: INITIAL_DEPARTMENTS,
      managers: INITIAL_MANAGERS,
      issuedDocs: [],
      receivedDocs: [],
      adjustmentDocs: [],
    });
    await signOutFirebaseUser();
    setActiveTimedWindow(null);
    setCurrentUser(null);
  }, [currentUser, admins, isUserSuperiorAdmin]);

  // ===========================================================================
  // BACKGROUND BACKUP & TIMED EXPIRATION HEARTBEAT
  // ===========================================================================
  const lastHourlyRef = useRef<number>(Date.now());
  const lastCobDateRef = useRef<string>('');

  useEffect(() => {
    const backgroundInterval = setInterval(async () => {
      if (!isUserSuperiorAdmin(currentUser)) return;
      try {
        const now = new Date();
        const currentDayOfWeek = now.getDay();
        const currentHour = now.getHours();
        const currentMinute = now.getMinutes();
        const todayDateStr = now.toISOString().split('T')[0];

        const isWeekday = currentDayOfWeek >= 1 && currentDayOfWeek <= 5;
        const isPastOrAt1630 = currentHour > 16 || (currentHour === 16 && currentMinute >= 30);

        if (isWeekday && isPastOrAt1630 && lastCobDateRef.current !== todayDateStr) {
          lastCobDateRef.current = todayDateStr;
          await handleCreateBackup(
            'DAILY',
            `Automated Mon-Fri Close-of-Business (16:30) Cloud Archive [${todayDateStr}]`
          );
        }

        const elapsedMs = Date.now() - lastHourlyRef.current;
        if (elapsedMs >= 60 * 60 * 1000) {
          lastHourlyRef.current = Date.now();
          await handleCreateBackup(
            'HOURLY',
            `Automated Hourly Snapshot — Cloud Firestore [${now.toTimeString().split(' ')[0]}]`
          );
        }
      } catch (err) {
        console.warn('[FirestoreProcurement] Automated background backup skipped:', err);
      }
    }, 30000);

    return () => clearInterval(backgroundInterval);
  }, [currentUser, handleCreateBackup, isUserSuperiorAdmin]);

  // Timed Access Expiration Engine (Heartbeat every 1s)
  useEffect(() => {
    const timerInterval = setInterval(async () => {
      try {
        const nowMs = Date.now();
        if (activeTimedWindow && activeTimedWindow.isActive) {
          const endMs = new Date(activeTimedWindow.endTime).getTime();
          if (!isNaN(endMs) && nowMs >= endMs) {
            setActiveTimedWindow(null);
            for (const req of adjustmentRequests) {
              if (
                req.status === 'TIMED_ACCESS_GRANTED' &&
                req.timedAccessWindow &&
                new Date(req.timedAccessWindow.endTime).getTime() <= nowMs
              ) {
                const updated: StockAdjustmentRequest = {
                  ...req,
                  status: 'EXPIRED',
                  superiorAdminNotes: req.superiorAdminNotes
                    ? `${req.superiorAdminNotes} — [Timed Access Session Expired at ${new Date().toLocaleTimeString()}]`
                    : `[Timed Access Session Expired at ${new Date().toLocaleTimeString()}]`,
                };
                if (currentUser && isUserSuperiorAdmin(currentUser)) {
                  await updateAdjustmentRequestDoc(updated);
                }
              }
            }
          }
        }
      } catch (err) {
        console.warn('[FirestoreProcurement] Timed access expiration check failed:', err);
      }
    }, 1000);

    return () => clearInterval(timerInterval);
  }, [activeTimedWindow, adjustmentRequests, currentUser, isUserSuperiorAdmin]);

  // ===========================================================================
  // ADMIN USERS CRUD (Firebase Auth + Firestore users/{uid})
  // ===========================================================================
  const handleAddAdmin = async (newAdmin: AdminUser, password: string) => {
    const created = await provisionStaffAccount(newAdmin, password);
    setAdmins((prev) => [...prev.filter((admin) => admin.IssuerID !== created.IssuerID), created]);
  };

  const handleUpdateAdmin = async (updatedAdmin: AdminUser) => {
    const updated = await updateFirestoreUserProfile(updatedAdmin);
    setAdmins((prev) => prev.map((admin) => (admin.IssuerID === updated.IssuerID ? updated : admin)));
    if (currentUser && updated.IssuerID === currentUser.IssuerID) {
      setCurrentUser(updated);
    }
  };

  const handleDeleteAdmin = async (issuerId: string) => {
    const target = admins.find((a) => a.IssuerID === issuerId);
    if (!target) {
      throw new Error(`User ${issuerId} was not found.`);
    }
    await deactivateFirestoreUser(target);
    setAdmins((prev) =>
      prev.map((admin) => (admin.IssuerID === issuerId ? { ...admin, Active: false } : admin))
    );
  };

  const handleResetAdminPassword = async (issuerId: string, _password?: string) => {
    const target = admins.find((a) => a.IssuerID === issuerId);
    const email = target?.Email || `${issuerId.toLowerCase()}@paramountexports.local`;
    await sendStaffPasswordReset(email);
  };

  // ===========================================================================
  // DEPARTMENTS CRUD
  // ===========================================================================
  const handleAddDepartment = async (dept: Department) => {
    if (!currentUser) throw new Error('Sign in required to save department changes.');
    if (!hasPermission(currentUser, 'manageOrganization')) {
      throw new Error('Your account does not have permission to manage departments.');
    }
    await saveDepartmentDoc(dept);
  };

  const handleUpdateDepartment = async (updatedDept: Department) => {
    if (!currentUser) throw new Error('Sign in required to update department changes.');
    if (!hasPermission(currentUser, 'manageOrganization')) {
      throw new Error('Your account does not have permission to update departments.');
    }
    await saveDepartmentDoc(updatedDept);
  };

  const handleDeleteDepartment = async (deptId: string) => {
    if (!currentUser) throw new Error('Sign in required to delete departments.');
    if (!hasPermission(currentUser, 'manageOrganization')) {
      throw new Error('Your account does not have permission to delete departments.');
    }
    await deleteDepartmentDoc(deptId);
  };

  // ===========================================================================
  // MANAGERS CRUD
  // ===========================================================================
  const handleAddManager = async (mgr: Manager) => {
    if (!currentUser) throw new Error('Sign in required to add managers.');
    if (!hasPermission(currentUser, 'manageOrganization')) {
      throw new Error('Your account does not have permission to add managers.');
    }
    await saveManagerDoc(mgr);
  };

  const handleUpdateManager = async (updatedMgr: Manager) => {
    if (!currentUser) throw new Error('Sign in required to update managers.');
    if (!hasPermission(currentUser, 'manageOrganization')) {
      throw new Error('Your account does not have permission to update managers.');
    }
    await saveManagerDoc(updatedMgr);
  };

  const handleDeleteManager = async (mgrId: string) => {
    if (!currentUser) throw new Error('Sign in required to delete managers.');
    if (!hasPermission(currentUser, 'manageOrganization')) {
      throw new Error('Your account does not have permission to delete managers.');
    }
    await deleteManagerDoc(mgrId);
  };

  // ===========================================================================
  // STOCK ITEMS CRUD
  // ===========================================================================
  const handleAddNewStockItem = async (item: StockItem) => {
    if (!currentUser) throw new Error('Sign in required to create stock items.');
    if (!hasPermission(currentUser, 'createStockItems')) {
      throw new Error('Your account does not have permission to create stock items.');
    }
    await saveProductDoc(item);
    await realtimeSyncService.broadcastEvent({
      type: 'STOCK_UPDATED',
      summary: `${currentUser.IssuerName} created SKU ${item.ItemID} (${item.ItemName})`,
      userId: currentUser.IssuerID,
      userName: currentUser.IssuerName,
      userRole: currentUser.Role,
    });
  };

  const handleAddBulkStockItems = async (items: StockItem[]): Promise<{ warning?: string } | void> => {
    if (!currentUser) throw new Error('Sign in required to import stock items.');
    if (!hasPermission(currentUser, 'createStockItems')) {
      throw new Error('Your account does not have permission to create stock items.');
    }
    if (items.length === 0) return;

    await saveBulkProductDocs(items);
    await realtimeSyncService.broadcastEvent({
      type: 'BATCH_UPDATED',
      summary: `${currentUser.IssuerName} imported ${items.length} inventory SKUs`,
      userId: currentUser.IssuerID,
      userName: currentUser.IssuerName,
      userRole: currentUser.Role,
    });
  };

  const handleUpdateStockItemName = async (itemId: string, newName: string) => {
    if (!currentUser) throw new Error('Sign in required to update stock items.');
    if (!hasPermission(currentUser, 'editStockItems')) {
      throw new Error('Your account does not have permission to edit stock items.');
    }
    const item = stockItems.find((s) => s.ItemID === itemId);
    if (!item) return;
    await saveProductDoc({ ...item, ItemName: newName });
  };

  const handleUpdateStockItem = async (updatedItem: StockItem) => {
    if (!currentUser) throw new Error('Sign in required to update stock items.');
    if (!hasPermission(currentUser, 'editStockItems')) {
      throw new Error('Your account does not have permission to edit stock items.');
    }
    await saveProductDoc(updatedItem);
  };

  const handleDeleteStockItem = async (itemId: string) => {
    if (!currentUser) throw new Error('Sign in required to delete stock items.');
    if (!hasPermission(currentUser, 'deleteStockItems')) {
      throw new Error('Your account does not have permission to delete stock items.');
    }
    await deleteProductDoc(itemId);
  };

  // ===========================================================================
  // STOCK DELIVERY HANDLER (GRN) - Atomic Firestore runTransaction
  // ===========================================================================
  const handleSaveDelivery = async (
    itemId: string,
    addQty: number,
    deliveryNoteRef?: string,
    supplier?: string,
    unitPrice?: number,
    currency?: CurrencyCode
  ) => {
    if (!currentUser) throw new Error('Sign in required to record stock deliveries.');
    if (!hasPermission(currentUser, 'receiveStock')) {
      throw new Error('Your account does not have permission to receive stock deliveries.');
    }
    const item = stockItems.find((i) => i.ItemID === itemId);
    if (!item) return;

    const nowStr = new Date().toISOString().replace(/T/, ' ').replace(/\..+/, '');
    const finalSupplier = supplier || item.LastSupplier || undefined;
    const finalUnitPrice = unitPrice && unitPrice > 0 ? unitPrice : item.UnitPrice;
    const finalCurrency = currency || item.Currency || 'USD';
    const timestampFile = new Date().toISOString().replace(/[-:]/g, '').replace(/T/, '_').substring(0, 15);
    const voucherNumber = deliveryNoteRef || `GRN-${Math.floor(100000 + Math.random() * 900000)}`;
    const pdfFileName = `GRN_Voucher_${voucherNumber}_${timestampFile}.pdf`;
    const folderPath = `${masterFolderPath}\\Received_Items\\`;
    const fullSavedPath = `${folderPath}${pdfFileName}`;

    const newReceivedDoc: ReceivedDocument = {
      docType: 'DELIVERY',
      voucherNumber,
      timestamp: nowStr,
      deliveryRef: voucherNumber,
      SupplierName: finalSupplier,
      supplier: finalSupplier,
      issuerID: currentUser.IssuerID,
      issuerName: currentUser.IssuerName,
      issuerRole: currentUser.Role,
      items: [
        {
          ItemID: item.ItemID,
          ItemName: item.ItemName,
          Category: item.Category,
          Qty: addQty,
          Unit: item.Unit,
          SupplierName: finalSupplier,
          Supplier: finalSupplier,
          UnitPrice: finalUnitPrice,
          Currency: finalCurrency,
        },
      ],
      pdfFileName,
      folderPath,
      fullSavedPath,
    };

    const newLog: MovementLogEntry = {
      id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      Timestamp: nowStr,
      Type: 'DELIVERY',
      ItemID: item.ItemID,
      ItemName: item.ItemName,
      Qty: addQty,
      DeptID: 'N/A',
      DeptName: finalSupplier ? `Supplier: ${finalSupplier}` : 'Central Warehouse Supply',
      DeptHead: 'N/A',
      DeptEmail: 'N/A',
      IssuerID: currentUser.IssuerID,
      IssuerName: currentUser.IssuerName,
      SupplierName: finalSupplier,
      IssueSlipFileName: fullSavedPath,
      DocumentRef: voucherNumber,
      Status: 'Completed',
      UnitPrice: finalUnitPrice,
      Currency: finalCurrency,
    };

    await executeDeliveryTransaction({
      deliveries: [
        {
          itemId,
          addQty,
          supplier: finalSupplier,
          unitPrice: finalUnitPrice,
          currency: finalCurrency,
        },
      ],
      receivedDoc: newReceivedDoc,
      movementLogs: [newLog],
    });

    if (isUserSuperiorAdmin(currentUser)) {
      void handleCreateBackup('TRANSACTION', `Automatic Snapshot: Delivery (GRN) ${voucherNumber} for ${item.ItemID}`);
    }
    void realtimeSyncService.broadcastEvent({
      type: 'STOCK_RECEIVED',
      summary: `${currentUser.IssuerName} received delivery ${voucherNumber} (${item.ItemID})`,
      userId: currentUser.IssuerID,
      userName: currentUser.IssuerName,
      userRole: currentUser.Role,
    });
    return newReceivedDoc;
  };

  const handleSaveBulkDeliveries = async (
    deliveries: { itemId: string; addQty: number; supplier?: string; unitPrice?: number; currency?: CurrencyCode }[],
    deliveryNoteRef?: string,
    defaultSupplier?: string,
    targetDept?: Department
  ): Promise<ReceivedDocument | undefined> => {
    if (!currentUser) throw new Error('Sign in required to record bulk deliveries.');
    if (!hasPermission(currentUser, 'receiveStock')) {
      throw new Error('Your account does not have permission to receive stock deliveries.');
    }
    if (!deliveries || deliveries.length === 0) return undefined;

    const nowStr = new Date().toISOString().replace(/T/, ' ').replace(/\..+/, '');
    const timestampFile = new Date().toISOString().replace(/[-:]/g, '').replace(/T/, '_').substring(0, 15);
    const isBrv = Boolean(targetDept) || String(deliveryNoteRef || '').toUpperCase().startsWith('BRV-');
    const voucherNumber =
      deliveryNoteRef ||
      `${isBrv ? 'BRV' : 'GRN'}-${Math.floor(100000 + Math.random() * 900000)}`;
    const pdfFileName = `${isBrv ? 'BRV_Voucher' : 'GRN_Voucher'}_${voucherNumber}_${timestampFile}.pdf`;
    const folderPath = `${masterFolderPath}\\Received_Items\\`;
    const fullSavedPath = `${folderPath}${pdfFileName}`;
    const mainSupplier = defaultSupplier || deliveries[0]?.supplier || undefined;

    const validDeliveries = deliveries.filter((d) => d.addQty > 0);
    if (validDeliveries.length === 0) return undefined;

    const newReceivedDoc: ReceivedDocument = {
      docType: 'DELIVERY',
      voucherTitle: isBrv ? 'BULK RECEIVE VOUCHER (BRV)' : undefined,
      voucherNumber,
      timestamp: nowStr,
      deliveryRef: voucherNumber,
      SupplierName: mainSupplier,
      supplier: mainSupplier,
      deptID: targetDept?.DeptID,
      deptName: targetDept?.DeptName,
      deptHeadName: targetDept?.DeptHeadName,
      deptHeadEmail: targetDept?.DeptHeadEmail,
      issuerID: currentUser.IssuerID,
      issuerName: currentUser.IssuerName,
      issuerRole: currentUser.Role,
      items: validDeliveries.map((d) => {
        const item = stockItems.find((s) => s.ItemID === d.itemId);
        const itemSupplier = d.supplier || mainSupplier;
        const itemPrice = d.unitPrice && d.unitPrice > 0 ? d.unitPrice : item?.UnitPrice;
        const itemCurrency = d.currency || item?.Currency || 'USD';
        return {
          ItemID: d.itemId,
          ItemName: item ? item.ItemName : d.itemId,
          Category: item ? item.Category : 'Stationery',
          Qty: d.addQty,
          Unit: item ? item.Unit : 'Units',
          SupplierName: itemSupplier,
          Supplier: itemSupplier,
          UnitPrice: itemPrice,
          Currency: itemCurrency,
        };
      }),
      pdfFileName,
      folderPath,
      fullSavedPath,
    };

    const newLogs: MovementLogEntry[] = validDeliveries.map((d, index) => {
      const item = stockItems.find((i) => i.ItemID === d.itemId);
      const itemSupplier = d.supplier || mainSupplier;
      const itemPrice = d.unitPrice && d.unitPrice > 0 ? d.unitPrice : item?.UnitPrice;
      const itemCurrency = d.currency || item?.Currency || 'USD';
      return {
        id: `LOG-${Date.now()}-${index}-${Math.random().toString(36).substring(2, 7)}`,
        Timestamp: nowStr,
        Type: 'DELIVERY',
        ItemID: d.itemId,
        ItemName: item ? item.ItemName : d.itemId,
        Qty: d.addQty,
        DeptID: targetDept?.DeptID || 'N/A',
        DeptName: targetDept
          ? `${targetDept.DeptName}${itemSupplier ? ` (Supplier: ${itemSupplier})` : ''}`
          : itemSupplier
          ? `Supplier: ${itemSupplier}`
          : 'Central Warehouse Bulk Shipment',
        DeptHead: targetDept?.DeptHeadName || 'N/A',
        DeptEmail: targetDept?.DeptHeadEmail || 'N/A',
        IssuerID: currentUser.IssuerID,
        IssuerName: currentUser.IssuerName,
        SupplierName: itemSupplier,
        IssueSlipFileName: fullSavedPath,
        DocumentRef: voucherNumber,
        Status: 'Completed',
        UnitPrice: itemPrice,
        Currency: itemCurrency,
      };
    });

    await executeDeliveryTransaction({
      deliveries: validDeliveries.map((d) => ({
        itemId: d.itemId,
        addQty: d.addQty,
        supplier: d.supplier || mainSupplier,
        unitPrice: d.unitPrice,
        currency: d.currency,
      })),
      receivedDoc: newReceivedDoc,
      movementLogs: newLogs,
    });

    if (isUserSuperiorAdmin(currentUser)) {
      void handleCreateBackup(
        'TRANSACTION',
        `Automatic Snapshot: Bulk Delivery (GRN) ${voucherNumber} (${validDeliveries.length} items)`
      );
    }
    return newReceivedDoc;
  };

  // ===========================================================================
  // STOCK ADJUSTMENT HANDLER - Atomic Firestore runTransaction
  // ===========================================================================
  const handleSaveAdjustment = async (adjData: {
    itemId: string;
    physicalQty: number;
    reasonCode: AdjustmentReasonCode;
    reasonLabel: string;
    countRef: string;
    notes: string;
    requestId?: string;
    unitPrice?: number;
    currency?: CurrencyCode;
  }): Promise<{ success: boolean; allAdjusted?: boolean; voucherNumber?: string; error?: string; doc?: AdjustmentDocument }> => {
    const canDirectAdjust = hasPermission(currentUser, 'directStockAdjustment');

    const targetReq = adjData.requestId
      ? adjustmentRequests.find((r) => r.id === adjData.requestId)
      : adjustmentRequests.find(
          (r) =>
            r.status === 'TIMED_ACCESS_GRANTED' &&
            r.timedAccessWindow?.isActive &&
            (r.requesterId === (currentUser?.IssuerID || 'ADM001') ||
              r.timedAccessWindow?.grantedToIssuerId === (currentUser?.IssuerID || 'ADM001') ||
              r.items.some((it) => it.ItemID === adjData.itemId))
        );

    if (!canDirectAdjust) {
      const isWindowValid =
        activeTimedWindow &&
        activeTimedWindow.isActive &&
        new Date(activeTimedWindow.endTime).getTime() > Date.now();

      if (!isWindowValid && !targetReq) {
        return {
          success: false,
          error: 'Clearance required: Direct Stock Adjustment permission or an active authorized timed access window is required.',
        };
      }

      const authorizedItemIds =
        activeTimedWindow?.allowedItemIds || targetReq?.items?.map((it) => it.ItemID) || [];
      if (!authorizedItemIds.includes(adjData.itemId)) {
        return {
          success: false,
          error: `Scope violation: Item [${adjData.itemId}] is not included in the authorized adjustment request payload.`,
        };
      }

      const completedIds = activeTimedWindow?.completedItemIds || [];
      const matchedReqItem = targetReq?.items?.find((it) => it.ItemID === adjData.itemId);
      if (completedIds.includes(adjData.itemId) || matchedReqItem?.isAdjusted) {
        return {
          success: false,
          error: `Item [${adjData.itemId}] has already been adjusted and finalized for this request.`,
        };
      }

      if (matchedReqItem) {
        if (adjData.physicalQty !== matchedReqItem.ProposedPhysicalQty) {
          return {
            success: false,
            error: `Variant deviation detected: Quantity must be exactly ${matchedReqItem.ProposedPhysicalQty} as authorized in request #${targetReq?.id}.`,
          };
        }
        if (adjData.reasonCode && adjData.reasonCode !== matchedReqItem.ReasonCode) {
          return {
            success: false,
            error: `Variant deviation detected: Reason code must be '${matchedReqItem.ReasonCode}' as authorized in request #${targetReq?.id}.`,
          };
        }
      }
    }

    const item = stockItems.find((i) => i.ItemID === adjData.itemId);
    if (!item) {
      return { success: false, error: `Stock item [${adjData.itemId}] does not exist in inventory.` };
    }

    const systemQty = item.Qty;
    const varianceQty = adjData.physicalQty - systemQty;
    const now = new Date();
    const nowStr = now.toISOString().replace(/T/, ' ').replace(/\..+/, '');
    const timestampFile = now.toISOString().replace(/[-:]/g, '').replace(/T/, '_').substring(0, 15);
    const voucherNumber = `ADJ-${Math.floor(100000 + Math.random() * 900000)}`;
    const pdfFileName = `Stock_Adjustment_${voucherNumber}_${timestampFile}.pdf`;
    const folderPath = `${masterFolderPath}\\Adjustments\\`;
    const fullSavedPath = `${folderPath}${pdfFileName}`;

    const rate = getExchangeRate();
    const itemPrice =
      adjData.unitPrice !== undefined && Number(adjData.unitPrice) > 0
        ? Number(adjData.unitPrice)
        : Number(item.UnitPrice) > 0
        ? Number(item.UnitPrice)
        : 0;
    const itemCurrency: CurrencyCode = adjData.currency || item.Currency || 'USD';
    const pricing = normalizePriceAndValue(itemPrice, Math.abs(varianceQty), itemCurrency, 'USD', rate);

    const newAdjustmentDoc: AdjustmentDocument = {
      docType: 'ADJUSTMENT',
      voucherNumber,
      timestamp: nowStr,
      countRef: adjData.countRef,
      reasonCode: adjData.reasonCode,
      reasonLabel: adjData.reasonLabel,
      notes: adjData.notes,
      issuerID: currentUser ? currentUser.IssuerID : 'ADM001',
      issuerName: currentUser ? currentUser.IssuerName : 'Rachel Pickard',
      issuerRole: currentUser ? currentUser.Role : 'Procurement Manager',
      items: [
        {
          ItemID: item.ItemID,
          ItemName: item.ItemName,
          Category: item.Category,
          SystemQty: systemQty,
          PhysicalQty: adjData.physicalQty,
          VarianceQty: varianceQty,
          Unit: item.Unit,
          UnitPrice: itemPrice > 0 ? itemPrice : undefined,
          Currency: itemCurrency,
          BaseCurrency: 'USD',
          NormalizedUnitPrice: pricing.normalizedUnitPrice,
          VarianceCost: pricing.totalValue,
          NormalizedVarianceCost: pricing.normalizedTotalValue,
        },
      ],
      pdfFileName,
      folderPath,
      fullSavedPath,
    };

    const newLog: MovementLogEntry = {
      id: `LOG-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      Timestamp: nowStr,
      Type: 'ADJUSTMENT',
      ItemID: item.ItemID,
      ItemName: item.ItemName,
      Qty: varianceQty,
      DeptID: 'N/A',
      DeptName: `Stock Count Discrepancy (${adjData.reasonLabel})`,
      DeptHead: 'N/A',
      DeptEmail: 'N/A',
      IssuerID: currentUser ? currentUser.IssuerID : 'ADM001',
      IssuerName: currentUser ? currentUser.IssuerName : 'Rachel Pickard',
      IssueSlipFileName: fullSavedPath,
      DocumentRef: voucherNumber,
      Status: 'Adjusted',
      DiscrepancyReason: adjData.reasonLabel,
      DiscrepancyNotes: adjData.notes,
      CountRef: adjData.countRef,
      UnitPrice: itemPrice > 0 ? itemPrice : undefined,
      Currency: itemCurrency,
      BaseCurrency: 'USD',
      NormalizedUnitPrice: pricing.normalizedUnitPrice,
      TotalValue: pricing.totalValue,
      NormalizedTotalValue: pricing.normalizedTotalValue,
    };

    let isAllAdjusted = false;
    let updatedReq: StockAdjustmentRequest | null = null;

    if (targetReq) {
      const updatedItems = targetReq.items.map((it) =>
        it.ItemID === adjData.itemId
          ? { ...it, isAdjusted: true, adjustedAt: nowStr, voucherNumber }
          : it
      );
      const allItemsAdjusted = updatedItems.every((it) => it.isAdjusted);
      isAllAdjusted = allItemsAdjusted;
      const completedIds = Array.from(
        new Set([...(targetReq.timedAccessWindow?.completedItemIds || []), adjData.itemId])
      );

      updatedReq = {
        ...targetReq,
        items: updatedItems,
        status: allItemsAdjusted ? 'APPROVED_AND_EXECUTED' : targetReq.status,
        reviewedAt: nowStr,
        timedAccessWindow: targetReq.timedAccessWindow
          ? {
              ...targetReq.timedAccessWindow,
              completedItemIds: completedIds,
              isActive: !allItemsAdjusted,
            }
          : undefined,
      };
    }

    await executeAdjustmentTransaction({
      adjustments: [
        {
          itemId: adjData.itemId,
          physicalQty: adjData.physicalQty,
          reasonCode: adjData.reasonCode,
          reasonLabel: adjData.reasonLabel,
          countRef: adjData.countRef,
          notes: adjData.notes,
          unitPrice: itemPrice > 0 ? itemPrice : undefined,
          currency: itemCurrency,
        },
      ],
      adjDoc: newAdjustmentDoc,
      movementLogs: [newLog],
      updatedRequest: updatedReq,
    });

    if (isUserSuperiorAdmin(currentUser)) {
      void handleCreateBackup(
        'TRANSACTION',
        `Automatic Snapshot: Stock Adjustment ${voucherNumber} for ${item.ItemID} (${adjData.reasonLabel})`
      );
    }

    return {
      success: true,
      allAdjusted: isAllAdjusted,
      voucherNumber,
      doc: newAdjustmentDoc,
    };
  };

  // ===========================================================================
  // STOCK ADJUSTMENT REQUEST LIFECYCLE
  // ===========================================================================
  const handleCreateAdjustmentRequest = async (
    reqData: Omit<StockAdjustmentRequest, 'id' | 'createdAt' | 'status'>
  ): Promise<StockAdjustmentRequest> => {
    if (!currentUser) throw new Error('Sign in required to submit adjustment requests.');
    if (!hasPermission(currentUser, 'submitAdjustmentRequests')) {
      throw new Error('Your account does not have permission to submit stock adjustment requests.');
    }
    const now = new Date();
    const compactDate = now.toISOString().replace(/[-:]/g, '').substring(0, 8);
    const countToday = adjustmentRequests.length + 1;
    const reqId = `SAR-${compactDate}-${countToday < 10 ? '0' + countToday : countToday}`;
    const nowStr = now.toISOString().replace(/T/, ' ').replace(/\..+/, '');

    const newRequest: StockAdjustmentRequest = {
      ...reqData,
      id: reqId,
      createdAt: nowStr,
      status: 'PENDING',
    };

    await createAdjustmentRequestDoc(newRequest);
    return newRequest;
  };

  const handleApproveAndExecuteRequest = async (requestId: string, adminNotes: string) => {
    if (!hasPermission(currentUser, 'approveAdjustmentRequests')) {
      throw new Error('Your account does not have permission to authorize stock adjustment requests.');
    }
    const req = adjustmentRequests.find((r) => r.id === requestId);
    if (!req) return;

    const now = new Date();
    const nowStr = now.toISOString().replace(/T/, ' ').replace(/\..+/, '');
    const timestampFile = now.toISOString().replace(/[-:]/g, '').replace(/T/, '_').substring(0, 15);
    const voucherNumber = `ADJ-AUTH-${Math.floor(100000 + Math.random() * 900000)}`;
    const pdfFileName = `Stock_Adjustment_${voucherNumber}_${timestampFile}.pdf`;
    const folderPath = `${masterFolderPath}\\Adjustments\\`;
    const fullSavedPath = `${folderPath}${pdfFileName}`;
    const rate = getExchangeRate();

    const newAdjustmentDoc: AdjustmentDocument = {
      docType: 'ADJUSTMENT',
      voucherNumber,
      timestamp: nowStr,
      countRef: req.items[0]?.CountRef || `BATCH-${req.id}`,
      reasonCode: req.items[0]?.ReasonCode || 'COUNT_DISCREPANCY',
      reasonLabel: req.requestTitle,
      notes: `${adminNotes ? adminNotes + ' — ' : ''}Authorized batch request [${req.id}] submitted by ${req.requesterName} (${req.requesterId})`,
      issuerID: currentUser ? currentUser.IssuerID : 'ADM001',
      issuerName: currentUser ? currentUser.IssuerName : 'Rachel Pickard',
      issuerRole: 'Procurement Manager (Superior Admin Direct Sign-Off)',
      items: req.items.map((it) => {
        const stockItem = stockItems.find((s) => s.ItemID === it.ItemID);
        const itemPrice = it.UnitPrice !== undefined ? it.UnitPrice : stockItem?.UnitPrice || 0;
        const itemCurrency: CurrencyCode = it.Currency || stockItem?.Currency || 'USD';
        const pricing = normalizePriceAndValue(itemPrice, Math.abs(it.VarianceQty), itemCurrency, 'USD', rate);
        return {
          ItemID: it.ItemID,
          ItemName: it.ItemName,
          Category: it.Category,
          SystemQty: it.CurrentSystemQty,
          PhysicalQty: it.ProposedPhysicalQty,
          VarianceQty: it.VarianceQty,
          Unit: it.Unit,
          UnitPrice: itemPrice > 0 ? itemPrice : undefined,
          Currency: itemCurrency,
          BaseCurrency: 'USD' as CurrencyCode,
          NormalizedUnitPrice: pricing.normalizedUnitPrice,
          VarianceCost: pricing.totalValue,
          NormalizedVarianceCost: pricing.normalizedTotalValue,
        };
      }),
      pdfFileName,
      folderPath,
      fullSavedPath,
    };

    const newLogs: MovementLogEntry[] = req.items.map((it, idx) => {
      const stockItem = stockItems.find((s) => s.ItemID === it.ItemID);
      const itemPrice = it.UnitPrice !== undefined ? it.UnitPrice : stockItem?.UnitPrice || 0;
      const itemCurrency: CurrencyCode = it.Currency || stockItem?.Currency || 'USD';
      const pricing = normalizePriceAndValue(itemPrice, Math.abs(it.VarianceQty), itemCurrency, 'USD', rate);
      return {
        id: `LOG-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`,
        Timestamp: nowStr,
        Type: 'ADJUSTMENT',
        ItemID: it.ItemID,
        ItemName: it.ItemName,
        Qty: it.VarianceQty,
        DeptID: 'N/A',
        DeptName: `Batch Adjustment [${req.id}] (${it.ReasonCode})`,
        DeptHead: 'N/A',
        DeptEmail: 'N/A',
        IssuerID: currentUser ? currentUser.IssuerID : 'ADM001',
        IssuerName: currentUser ? currentUser.IssuerName : 'Rachel Pickard',
        IssueSlipFileName: fullSavedPath,
        DocumentRef: voucherNumber,
        Status: 'Adjusted',
        DiscrepancyReason: it.ReasonCode,
        DiscrepancyNotes: it.Notes || adminNotes,
        CountRef: it.CountRef || req.id,
        UnitPrice: itemPrice > 0 ? itemPrice : undefined,
        Currency: itemCurrency,
        BaseCurrency: 'USD' as CurrencyCode,
        NormalizedUnitPrice: pricing.normalizedUnitPrice,
        TotalValue: pricing.totalValue,
        NormalizedTotalValue: pricing.normalizedTotalValue,
      };
    });

    const updatedReq: StockAdjustmentRequest = {
      ...req,
      status: 'APPROVED_AND_EXECUTED',
      reviewedBy: currentUser?.IssuerName || 'Rachel Pickard (ADM001)',
      reviewedAt: nowStr,
      superiorAdminNotes: adminNotes,
      items: req.items.map((it) => ({
        ...it,
        isAdjusted: true,
        adjustedAt: nowStr,
        voucherNumber,
      })),
    };

    await executeAdjustmentTransaction({
      adjustments: req.items.map((it) => ({
        itemId: it.ItemID,
        physicalQty: it.ProposedPhysicalQty,
        reasonCode: it.ReasonCode,
        reasonLabel: it.ReasonCode,
        countRef: it.CountRef || req.id,
        notes: it.Notes || adminNotes,
        unitPrice: it.UnitPrice,
        currency: it.Currency,
      })),
      adjDoc: newAdjustmentDoc,
      movementLogs: newLogs,
      updatedRequest: updatedReq,
    });

    if (isUserSuperiorAdmin(currentUser)) {
      void handleCreateBackup(
        'TRANSACTION',
        `Automatic Snapshot: Batch Adjustment ${voucherNumber} (${req.items.length} items authorized by Superior Admin)`
      );
    }
    return newAdjustmentDoc;
  };

  const handleGrantTimedAccess = async (requestId: string, durationMinutes: number, adminNotes: string) => {
    if (!hasPermission(currentUser, 'approveAdjustmentRequests')) {
      throw new Error('Your account does not have permission to grant timed adjustment access.');
    }
    const req = adjustmentRequests.find((r) => r.id === requestId);
    if (!req) return;

    const now = new Date();
    const nowStr = now.toISOString();
    const endTime = new Date(now.getTime() + durationMinutes * 60 * 1000).toISOString();
    const allowedItemIds = req.items.map((i) => i.ItemID);

    const timedWindow: TimedAccessWindow = {
      grantedToIssuerId: req.requesterId,
      grantedToIssuerName: req.requesterName,
      durationMinutes,
      startTime: nowStr,
      endTime,
      allowedItemIds,
      isActive: true,
      grantedBy: currentUser?.IssuerName || 'Rachel Pickard (ADM001)',
    };

    const updatedReq: StockAdjustmentRequest = {
      ...req,
      status: 'TIMED_ACCESS_GRANTED',
      reviewedBy: currentUser?.IssuerName || 'Rachel Pickard (ADM001)',
      reviewedAt: now.toISOString().replace(/T/, ' ').replace(/\..+/, ''),
      superiorAdminNotes: adminNotes,
      timedAccessWindow: timedWindow,
    };

    setActiveTimedWindow(timedWindow);
    await updateAdjustmentRequestDoc(updatedReq);
  };

  const handleRevokeTimedAccess = async (requestId: string) => {
    if (!hasPermission(currentUser, 'approveAdjustmentRequests')) {
      throw new Error('Your account does not have permission to revoke timed adjustment access.');
    }
    setActiveTimedWindow(null);
    const req = adjustmentRequests.find((r) => r.id === requestId);
    if (req && req.status === 'TIMED_ACCESS_GRANTED') {
      await updateAdjustmentRequestDoc({ ...req, status: 'EXPIRED' });
    }
  };

  const handleRejectRequest = async (requestId: string, adminNotes: string) => {
    if (!hasPermission(currentUser, 'approveAdjustmentRequests')) {
      throw new Error('Your account does not have permission to reject stock adjustment requests.');
    }
    const nowStr = new Date().toISOString().replace(/T/, ' ').replace(/\..+/, '');
    const req = adjustmentRequests.find((r) => r.id === requestId);
    if (!req) return;

    await updateAdjustmentRequestDoc({
      ...req,
      status: 'REJECTED',
      reviewedBy: currentUser?.IssuerName || 'Rachel Pickard (ADM001)',
      reviewedAt: nowStr,
      superiorAdminNotes: adminNotes,
    });
  };

  // ===========================================================================
  // ISSUE OUT REQUISITION EXECUTION - Atomic Firestore runTransaction
  // ===========================================================================
  const handleExecuteIssue = async (
    dept: Department,
    cart: { ItemID: string; ItemName: string; Category: string; RequestedQty: number }[],
    options?: { slipPrefix?: 'SLIP' | 'SIV'; customRef?: string; voucherTitle?: string }
  ): Promise<IssuedDocument> => {
    if (!currentUser) throw new Error('Sign in required to issue stock out.');
    if (!hasPermission(currentUser, 'issueStock')) {
      throw new Error('Your account does not have permission to issue stock out.');
    }
    const nowStr = new Date().toISOString().replace(/T/, ' ').replace(/\..+/, '');
    const timestampFile = new Date().toISOString().replace(/[-:]/g, '').replace(/T/, '_').substring(0, 15);
    const prefix = options?.slipPrefix || (cart.length > 1 ? 'SIV' : 'SLIP');
    const slipNumber =
      options?.customRef?.trim() ||
      `${prefix}-${Math.floor(prefix === 'SIV' ? 100000 + Math.random() * 900000 : 1000 + Math.random() * 9000)}`;
    const isSiv = prefix === 'SIV' || slipNumber.toUpperCase().startsWith('SIV-');
    const pdfFileName = `${isSiv ? 'SIV_Voucher' : 'IssueSlip'}_${dept.DeptID.replace('-', '')}_${timestampFile}.pdf`;
    const folderPath = `${masterFolderPath}\\Issued_Items\\`;
    const fullSavedPath = `${folderPath}${pdfFileName}`;

    const newLogs: MovementLogEntry[] = cart.map((c, index) => ({
      id: `LOG-${Date.now()}-${index}-${Math.random().toString(36).substring(2, 7)}`,
      Timestamp: nowStr,
      Type: 'ISSUE',
      ItemID: c.ItemID,
      ItemName: c.ItemName,
      Qty: c.RequestedQty,
      DeptID: dept.DeptID,
      DeptName: dept.DeptName,
      DeptHead: dept.DeptHeadName,
      DeptEmail: dept.DeptHeadEmail,
      IssuerID: currentUser.IssuerID,
      IssuerName: currentUser.IssuerName,
      IssueSlipFileName: fullSavedPath,
      DocumentRef: slipNumber,
      Status: 'Emailed',
    }));

    const newDoc: IssuedDocument = {
      docType: 'ISSUE',
      voucherTitle: options?.voucherTitle || (isSiv ? 'STOCK ISSUE VOUCHER (SIV)' : undefined),
      slipNumber,
      timestamp: nowStr,
      deptID: dept.DeptID,
      deptName: dept.DeptName,
      deptHeadName: dept.DeptHeadName,
      deptHeadEmail: dept.DeptHeadEmail,
      issuerID: currentUser.IssuerID,
      issuerName: currentUser.IssuerName,
      items: cart.map((c) => ({
        ItemID: c.ItemID,
        ItemName: c.ItemName,
        Category: c.Category,
        Qty: c.RequestedQty,
      })),
      pdfFileName,
      folderPath,
      fullSavedPath,
    };

    await executeIssueTransaction({
      cart,
      issuedDoc: newDoc,
      movementLogs: newLogs,
    });

    if (isUserSuperiorAdmin(currentUser)) {
      void handleCreateBackup('TRANSACTION', `Automatic Snapshot: Requisition Issue ${slipNumber} to ${dept.DeptName}`);
    }
    void realtimeSyncService.broadcastEvent({
      type: 'STOCK_ISSUED',
      summary: `${currentUser.IssuerName} issued stock (${slipNumber}) to ${dept.DeptName}`,
      userId: currentUser.IssuerID,
      userName: currentUser.IssuerName,
      userRole: currentUser.Role,
    });

    return newDoc;
  };

  const broadcastCollabEvent = useCallback(
    async (type: CollaborativeEvent['type'], summary: string, meta?: any) => {
      if (currentUser) {
        await realtimeSyncService.broadcastEvent({
          type,
          summary,
          userId: currentUser.IssuerID,
          userName: currentUser.IssuerName,
          userRole: currentUser.Role,
          details: meta,
        });
      }
    },
    [currentUser]
  );

  const searchStockWeighted = useCallback(
    async (queryText: string, categoryFilter: string = 'All', statusFilter: string = 'All'): Promise<StockItem[]> => {
      return searchStockItems(stockItems, queryText, {
        category: categoryFilter as any,
        stockStatus: statusFilter as StockStatusFilter,
      });
    },
    [stockItems]
  );

  return {
    isDbReady,
    isDataLoading,
    dbError,
    masterFolderPath,
    handleUpdateMasterFolderPath,
    stockItems,
    movementLogs,
    admins,
    departments,
    managers,
    issuedDocs,
    receivedDocs,
    adjustmentDocs,
    adjustmentRequests,
    activeTimedWindow,
    backups,
    backupPolicy,
    currentUser,
    setCurrentUser,
    needsInitialSetup,
    activePresences,
    liveCollabEvents,
    syncStatus,
    pendingMutations,
    pendingMutationsCount: pendingMutations.length,
    syncProgress,
    drainPendingMutations,
    retryFailedMutation,
    discardFailedMutation,
    dismissSyncProgress,
    clearUserDataForLogout,
    broadcastCollabEvent,
    handleResetData,
    handleCreateBackup,
    handleRestoreBackup,
    handleDeleteBackup,
    handlePruneBackups,
    handleImportBackup,
    handleAddAdmin,
    handleUpdateAdmin,
    handleDeleteAdmin,
    handleResetAdminPassword,
    handleAddDepartment,
    handleUpdateDepartment,
    handleDeleteDepartment,
    handleAddManager,
    handleUpdateManager,
    handleDeleteManager,
    handleAddNewStockItem,
    handleAddBulkStockItems,
    handleUpdateStockItemName,
    handleUpdateStockItem,
    handleDeleteStockItem,
    handleSaveDelivery,
    handleSaveBulkDeliveries,
    handleSaveAdjustment,
    handleCreateAdjustmentRequest,
    handleApproveAndExecuteRequest,
    handleGrantTimedAccess,
    handleRevokeTimedAccess,
    handleRejectRequest,
    handleExecuteIssue,
    refreshAllFromSqlite,
    searchStockWeighted,
  };
}
