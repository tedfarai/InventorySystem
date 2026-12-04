import { Suspense, lazy, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
const ExcelSimulator = lazy(() => import('./components/simulator/ExcelSimulator').then((module) => ({ default: module.ExcelSimulator })));
const AuditLogAnalyticsView = lazy(() => import('./components/audit/AuditLogAnalyticsView').then((module) => ({ default: module.AuditLogAnalyticsView })));
const ElectronSuiteView = lazy(() => import('./components/electron/ElectronSuiteView').then((module) => ({ default: module.ElectronSuiteView })));
import { DesktopWindowFrame } from './components/electron/DesktopWindowFrame';
const VbaCodeHub = lazy(() => import('./components/vba/VbaCodeHub').then((module) => ({ default: module.VbaCodeHub })));
const SetupGuide = lazy(() => import('./components/guide/SetupGuide').then((module) => ({ default: module.SetupGuide })));
const ExportCenter = lazy(() => import('./components/export/ExportCenter').then((module) => ({ default: module.ExportCenter })));
const StyleGuide = lazy(() => import('./components/styleguide/StyleGuide').then((module) => ({ default: module.StyleGuide })));
const DocumentViewerModal = lazy(() => import('./components/simulator/DocumentViewerModal').then((module) => ({ default: module.DocumentViewerModal })));
import type { DisplayableDocument } from './components/simulator/DocumentViewerModal';
import { MovementLogEntry, IssuedDocument, ReceivedDocument, AdjustmentDocument, StockItem } from './types';
import { useSqliteProcurement } from './hooks/useSqliteProcurement';
import { Database, Loader2, Sparkles, RefreshCw, X } from 'lucide-react';
import { ToastProvider, useToast } from './context/ToastContext';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
const KeyboardShortcutsModal = lazy(() => import('./components/common/KeyboardShortcutsModal').then((module) => ({ default: module.KeyboardShortcutsModal })));
import { usePwaInstall } from './hooks/usePwaInstall';
import { useAppBadging } from './hooks/useAppBadging';
import { usePushNotifications } from './hooks/usePushNotifications';
import { PWAInstallButton } from './components/pwa/PWAInstallButton';
const CrossPlatformInstallModal = lazy(() => import('./components/pwa/CrossPlatformInstallModal').then((module) => ({ default: module.CrossPlatformInstallModal })));
const SharedDocumentVaultModal = lazy(() => import('./components/collaboration/SharedDocumentVaultModal').then((module) => ({ default: module.SharedDocumentVaultModal })));
import { LandingLoginPage } from './components/layout/LandingLoginPage';
import { StickyTopHeader } from './components/layout/StickyTopHeader';
import { SidebarAccordionNav, SidebarAction } from './components/layout/SidebarAccordionNav';
const AccountDetailsModal = lazy(() => import('./components/auth/AccountDetailsModal').then((module) => ({ default: module.AccountDetailsModal })));
const ExecutiveDashboardView = lazy(() => import('./components/dashboard/ExecutiveDashboardView').then((module) => ({ default: module.ExecutiveDashboardView })));
import { UsageTrendProvider } from './context/UsageTrendContext';
const BackupRemindersModal = lazy(() => import('./components/simulator/BackupRemindersModal').then((module) => ({ default: module.BackupRemindersModal })));
import { authApi } from './api/inventoryApi';
import { realtimeSyncService } from './db/realtimeSyncService';
import {
  BackupReminderSettings,
  loadBackupReminderSettings,
  saveBackupReminderSettings,
  evaluateBackupReminderStatus,
} from './utils/backupReminders';
import { asArray } from './utils/arrayUtils';

export type AppTab = 'simulator' | 'audit' | 'electron' | 'vba' | 'guide' | 'export' | 'styleguide' | 'dashboard';

function AppContent() {
  const [activeTab, setActiveTab] = useState<AppTab>('simulator');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [externalSimulatorAction, setExternalSimulatorAction] = useState<SidebarAction | null>(null);
  const [activeSheetTitle, setActiveSheetTitle] = useState('Master Stock Sheet');
  const [activeSimulatorSheet, setActiveSimulatorSheet] = useState<'Master_Stock' | 'Movement_Log' | 'Adjustment_Hub' | 'Admin_Config'>('Master_Stock');
  const isMasterStockView = activeTab === 'simulator' && activeSimulatorSheet === 'Master_Stock';
  const [selectedAuditMovementDoc, setSelectedAuditMovementDoc] = useState<DisplayableDocument | null>(null);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isVaultModalOpen, setIsVaultModalOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isBackupRemindersModalOpen, setIsBackupRemindersModalOpen] = useState(false);
  const [backupReminderSettings, setBackupReminderSettings] = useState<BackupReminderSettings>(
    () => loadBackupReminderSettings()
  );

  const { showToast, removeToast } = useToast();
  const { isInstallable, isInstalled, isOffline, isUpdateAvailable, triggerInstall, updateApp } = usePwaInstall();

  // URL Query Param Routing (for PWA shortcuts e.g. /?tab=audit or /?tab=simulator&action=delivery)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      const actionParam = params.get('action');

      if (tabParam && ['simulator', 'audit', 'electron', 'vba', 'guide', 'export', 'styleguide', 'dashboard'].includes(tabParam)) {
        setActiveTab(tabParam as AppTab);
        if (tabParam === 'dashboard') setActiveSheetTitle('Executive Dashboard');
        else if (tabParam === 'audit') setActiveSheetTitle('Audit Log Analytics');
        else if (tabParam === 'vba') setActiveSheetTitle('Excel VBA Code Hub');
        else if (tabParam === 'guide') setActiveSheetTitle('System Setup Guide');
        else if (tabParam === 'export') setActiveSheetTitle('Export & Reporting Center');
      }

      if (actionParam) {
        setActiveTab('simulator');
        if (actionParam === 'delivery') {
          setExternalSimulatorAction({ type: 'OPEN_TAB', tab: 'delivery' });
        } else if (actionParam === 'issue') {
          setExternalSimulatorAction({ type: 'OPEN_TAB', tab: 'issue' });
        } else if (actionParam === 'adjustment') {
          setExternalSimulatorAction({ type: 'OPEN_TAB', tab: 'adjustment' });
        } else if (actionParam === 'reorder') {
          setExternalSimulatorAction({ type: 'OPEN_MODAL', modal: 'reorderReport' });
        } else if (actionParam === 'backup') {
          setExternalSimulatorAction({ type: 'OPEN_MODAL', modal: 'backupRecovery' });
        }
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, []);

  // Theme state ('dark' or 'light') with smooth cross-fade transition
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('xl_procurement_theme');
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  });
  const [crossfadeOverlay, setCrossfadeOverlay] = useState<{
    key: number;
    fromTheme: 'dark' | 'light';
  } | null>(null);

  const themeRef = useRef<'dark' | 'light'>(theme);
  const activeViewTransitionRef = useRef<{ skipTransition?: () => void; finished?: Promise<void> } | null>(null);
  const crossfadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const themeToastDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastThemeToastIdRef = useRef<string | null>(null);

  const applyThemeToDocument = useCallback((nextTheme: 'dark' | 'light') => {
    localStorage.setItem('xl_procurement_theme', nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
    if (nextTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, []);

  useEffect(() => {
    themeRef.current = theme;
    applyThemeToDocument(theme);
  }, [theme, applyThemeToDocument]);

  useEffect(() => {
    return () => {
      if (crossfadeTimerRef.current) clearTimeout(crossfadeTimerRef.current);
      if (themeToastDebounceRef.current) clearTimeout(themeToastDebounceRef.current);
      document.documentElement.classList.remove('theme-crossfade-active');
    };
  }, []);

  const handleToggleTheme = useCallback(() => {
    const prevTheme = themeRef.current;
    const nextTheme: 'dark' | 'light' = prevTheme === 'dark' ? 'light' : 'dark';
    themeRef.current = nextTheme;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scheduleSettledThemeToast = () => {
      if (themeToastDebounceRef.current) {
        clearTimeout(themeToastDebounceRef.current);
      }
      if (lastThemeToastIdRef.current) {
        removeToast(lastThemeToastIdRef.current);
        lastThemeToastIdRef.current = null;
      }
      themeToastDebounceRef.current = setTimeout(() => {
        lastThemeToastIdRef.current = showToast(
          nextTheme === 'light' ? 'Switched to Light Office Theme' : 'Switched to Dark Slate Theme',
          'info',
          undefined,
          2000
        );
      }, 180);
    };

    const runFallbackCrossfade = () => {
      if (crossfadeTimerRef.current) {
        clearTimeout(crossfadeTimerRef.current);
      }
      document.documentElement.classList.add('theme-crossfade-active');
      setCrossfadeOverlay({ key: Date.now(), fromTheme: prevTheme });
      applyThemeToDocument(nextTheme);
      setTheme(nextTheme);

      crossfadeTimerRef.current = setTimeout(() => {
        document.documentElement.classList.remove('theme-crossfade-active');
        setCrossfadeOverlay(null);
      }, 360);
    };

    if (prefersReducedMotion) {
      applyThemeToDocument(nextTheme);
      setTheme(nextTheme);
      scheduleSettledThemeToast();
      return;
    }

    const startViewTransition = (
      document as Document & {
        startViewTransition?: (cb: () => void) => {
          skipTransition?: () => void;
          finished?: Promise<void>;
        };
      }
    ).startViewTransition?.bind(document);

    if (typeof startViewTransition === 'function') {
      try {
        // Cancel any in-flight view transition cleanly during rapid toggling
        activeViewTransitionRef.current?.skipTransition?.();
        document.documentElement.classList.remove('theme-crossfade-active');
        setCrossfadeOverlay(null);

        const transition = startViewTransition(() => {
          applyThemeToDocument(nextTheme);
          flushSync(() => {
            setTheme(nextTheme);
          });
        });

        activeViewTransitionRef.current = transition;
        transition?.finished?.finally(() => {
          if (activeViewTransitionRef.current === transition) {
            activeViewTransitionRef.current = null;
          }
        });
      } catch {
        runFallbackCrossfade();
      }
    } else {
      runFallbackCrossfade();
    }

    scheduleSettledThemeToast();
  }, [applyThemeToDocument, removeToast, showToast]);

  // SQLite Database Layer & Real-time Collaboration Engine
  const {
    isDbReady,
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
    syncStatus,
    pendingMutations,
    pendingMutationsCount,
    syncProgress,
    drainPendingMutations,
    retryFailedMutation,
    discardFailedMutation,
    dismissSyncProgress,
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
    isDataLoading,
    refreshAllFromSqlite,
  } = useSqliteProcurement();

  const handleLogout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (error) {
      if (!(error instanceof Error && 'status' in error && error.status === 0)) throw error;
    }
    realtimeSyncService.setAuthenticated(false);
    setCurrentUser(null);
    await refreshAllFromSqlite();
    showToast('Session Ended', 'info', 'Logged out successfully');
  }, [refreshAllFromSqlite, setCurrentUser, showToast]);

  // Low stock counter for indicators
  const safeStockItems = asArray<StockItem>(stockItems);
  const lowStockCount = safeStockItems.filter(
    (item) => item && (Number(item.Qty) || 0) <= (Number(item.ReorderLevel) || 10)
  ).length;

  const pendingAdjustmentRequestsCount = Array.isArray(adjustmentRequests)
    ? adjustmentRequests.filter((r) => r?.status === 'PENDING').length
    : 0;

  // PWA App Badging: OS-level badge counter for Windows taskbar, macOS dock, and mobile launcher
  useAppBadging(lowStockCount + pendingAdjustmentRequestsCount);

  // Push notifications for critical low stock items
  const { checkAndNotifyLowStock } = usePushNotifications();
  useEffect(() => {
    if (isDbReady && !isDataLoading && safeStockItems.length > 0) {
      checkAndNotifyLowStock(safeStockItems);
    }
  }, [safeStockItems, isDbReady, isDataLoading, checkAndNotifyLowStock]);

  // Handle Sidebar Navigation Actions
  const handleSelectSidebarAction = (action: SidebarAction) => {
    setIsSidebarOpen(false);

    if (action.type === 'NAVIGATE_APP_TAB') {
      setActiveTab(action.appTab);
      if (action.appTab === 'dashboard') {
        setActiveSheetTitle('Executive Dashboard');
      } else if (action.appTab === 'simulator') {
        setActiveSheetTitle('Master Stock Sheet');
      } else if (action.appTab === 'audit') {
        setActiveSheetTitle('Audit Log Analytics');
      } else if (action.appTab === 'vba') {
        setActiveSheetTitle('Excel VBA Code Hub');
      } else if (action.appTab === 'guide') {
        setActiveSheetTitle('System Setup Guide');
      } else if (action.appTab === 'export') {
        setActiveSheetTitle('Export & Reporting Center');
      }
      return;
    }

    if (action.type === 'NAVIGATE_SHEET') {
      setActiveTab('simulator');
      if (action.sheet === 'Master_Stock') {
        setActiveSheetTitle('Master Stock Sheet');
        setActiveSimulatorSheet('Master_Stock');
      } else if (action.sheet === 'Movement_Log') {
        setActiveSheetTitle('Movement Log & Vouchers');
        setActiveSimulatorSheet('Movement_Log');
      } else if (action.sheet === 'Adjustment_Hub') {
        setActiveSheetTitle('Stock Adjustment Portal');
        setActiveSimulatorSheet('Adjustment_Hub');
      } else if (action.sheet === 'Admin_Config') {
        setActiveSheetTitle('Admin Configuration & Diagnostics');
        setActiveSimulatorSheet('Admin_Config');
      }
      setExternalSimulatorAction(action);
      return;
    }

    if (action.type === 'OPEN_TAB') {
      setActiveTab('simulator');
      setExternalSimulatorAction(action);
      return;
    }

    if (action.type === 'OPEN_MODAL') {
      if (action.modal === 'accountDetails') {
        setIsAccountModalOpen(true);
      } else if (action.modal === 'backupReminders') {
        setIsBackupRemindersModalOpen(true);
      } else if (action.modal === 'documentVault') {
        setIsVaultModalOpen(true);
      } else if (action.modal === 'vbaHub') {
        setActiveTab('vba');
      } else if (action.modal === 'setupGuide') {
        setActiveTab('guide');
      } else {
        setActiveTab('simulator');
        setExternalSimulatorAction(action);
      }
      return;
    }
  };

  // Global Keyboard Shortcuts
  useKeyboardShortcuts({
    onSearchFocus: () => {
      setActiveTab('simulator');
      setTimeout(() => {
        const searchInput = document.getElementById('stock-inventory-search-input');
        if (searchInput) {
          searchInput.focus();
          (searchInput as HTMLInputElement).select();
        }
      }, 50);
    },
    onHelpModal: () => {
      setIsShortcutsModalOpen((prev) => !prev);
    },
    onEscape: () => {
      setIsShortcutsModalOpen(false);
      setIsInstallModalOpen(false);
      setIsVaultModalOpen(false);
      setIsBackupRemindersModalOpen(false);
      setIsSidebarOpen(false);
      setSelectedAuditMovementDoc(null);
    },
    onTabChange: (tab) => {
      setActiveTab(tab);
      showToast(`Navigated to ${tab.toUpperCase()} view`, 'info', undefined, 2000);
    },
  });

  const handleAddNewStockItemWithToast = async (item: Parameters<typeof handleAddNewStockItem>[0]) => {
    try {
      await handleAddNewStockItem(item);
      showToast(`Stock Item Created: ${item.ItemName}`, 'success', `Assigned code ${item.ItemID} to ${item.Category}`);
    } catch (e: any) {
      showToast('Item Creation Failed', 'error', e?.message || 'Database validation failed');
    }
  };

  const handleUpdateStockItemWithToast = async (updatedItem: Parameters<typeof handleUpdateStockItem>[0]) => {
    try {
      await handleUpdateStockItem(updatedItem);
      showToast('Stock Record Updated', 'success', `Saved changes for ${updatedItem.ItemName}`);
    } catch (e: any) {
      showToast('Update Failed', 'error', e?.message || 'Failed to update stock');
    }
  };

  const handleDeleteStockItemWithToast = async (id: string) => {
    try {
      await handleDeleteStockItem(id);
      showToast('Item Removed', 'info', `Item ${id} was deleted from database`);
    } catch (e: any) {
      showToast('Deletion Blocked', 'error', e?.message || 'Could not delete item');
    }
  };

  const handleCreateBackupWithToast = useCallback(
    async (_type: import('./types').BackupType, note: string): Promise<import('./types').BackupSnapshot> => {
      try {
        const bkp = await handleCreateBackup('MANUAL', note);
        if (bkp) {
          showToast('SQLite Backup Saved', 'success', `Snapshot ${bkp.id} archived with ${bkp.itemCount} stock items`);
          return bkp;
        }
        throw new Error('Backup returned empty');
      } catch (e: any) {
        showToast('Backup Error', 'error', e?.message || 'Failed to generate snapshot');
        throw e;
      }
    },
    [handleCreateBackup, showToast]
  );

  // ===========================================================================
  // BACKUP REMINDERS (7-Day Overdue Toast Notification & Immediate Backup Trigger)
  // ===========================================================================
  const hasAutoCheckedBackupsRef = useRef(false);
  const activeBackupReminderToastIdRef = useRef<string | null>(null);

  const backupReminderEvaluation = useMemo(
    () => evaluateBackupReminderStatus(backups, backupReminderSettings),
    [backups, backupReminderSettings]
  );

  const isBackupReminderOverdue =
    backupReminderSettings.enabled &&
    backupReminderEvaluation.isOverdue &&
    !backupReminderEvaluation.isSnoozed;

  const handleUpdateBackupReminderSettings = useCallback((next: BackupReminderSettings) => {
    setBackupReminderSettings((prev) => {
      if (!prev.enabled && next.enabled) {
        hasAutoCheckedBackupsRef.current = false;
      }
      saveBackupReminderSettings(next);
      return next;
    });
  }, []);

  const triggerBackupReminderToast = useCallback(
    (manualCheck = false) => {
      const evaluation = evaluateBackupReminderStatus(backups, backupReminderSettings);

      if (!evaluation.isOverdue) {
        if (activeBackupReminderToastIdRef.current) {
          removeToast(activeBackupReminderToastIdRef.current);
          activeBackupReminderToastIdRef.current = null;
        }
        if (manualCheck) {
          showToast(
            'Backup Schedule Up to Date',
            'success',
            `Latest snapshot created ${evaluation.formattedAge} (${evaluation.latestBackup?.timestamp}).`,
            4500
          );
        }
        return;
      }

      if (!manualCheck && !evaluation.shouldNotify) {
        return;
      }

      if (activeBackupReminderToastIdRef.current) {
        removeToast(activeBackupReminderToastIdRef.current);
      }

      const detailMessage = evaluation.latestBackup
        ? `No backup has been created in the last ${evaluation.thresholdDays} day${evaluation.thresholdDays === 1 ? '' : 's'} (last snapshot: ${evaluation.formattedAge} on ${evaluation.latestBackup.timestamp}).`
        : `No database backups found. Create a snapshot now (reminder threshold: ${evaluation.thresholdDays} day${evaluation.thresholdDays === 1 ? '' : 's'}).`;

      const toastId = showToast(
        'Backup Reminder: Snapshot Needed',
        'warning',
        detailMessage,
        12000,
        {
          label: 'Backup Now',
          onClick: async () => {
            await handleCreateBackupWithToast(
              'MANUAL',
              `Manual backup triggered from ${evaluation.thresholdDays}-day Backup Reminder`
            );
          },
        }
      );

      activeBackupReminderToastIdRef.current = toastId;
    },
    [backups, backupReminderSettings, handleCreateBackupWithToast, removeToast, showToast]
  );

  // Automatic check once SQLite data finishes loading, plus dismiss stale warning if a backup succeeds
  useEffect(() => {
    if (!isDbReady || isDataLoading) return;

    if (!backupReminderEvaluation.isOverdue || !backupReminderSettings.enabled || backupReminderEvaluation.isSnoozed) {
      if (activeBackupReminderToastIdRef.current) {
        removeToast(activeBackupReminderToastIdRef.current);
        activeBackupReminderToastIdRef.current = null;
      }
      return;
    }

    if (backupReminderEvaluation.shouldNotify && !hasAutoCheckedBackupsRef.current) {
      hasAutoCheckedBackupsRef.current = true;
      const timer = setTimeout(() => {
        triggerBackupReminderToast(false);
      }, 450);
      return () => clearTimeout(timer);
    }
  }, [
    isDbReady,
    isDataLoading,
    backupReminderSettings.enabled,
    backupReminderEvaluation.isOverdue,
    backupReminderEvaluation.isSnoozed,
    backupReminderEvaluation.shouldNotify,
    removeToast,
    triggerBackupReminderToast,
  ]);

  const handleRestoreBackupWithToast = async (snapshot: any) => {
    try {
      const restored = await handleRestoreBackup(snapshot.id || snapshot);
      if (restored !== undefined) {
        showToast('Database Restored', 'warning', `Snapshot applied successfully`);
      }
      return restored;
    } catch (e: any) {
      showToast('Restore Failed', 'error', e?.message || 'Snapshot corrupted');
      return false;
    }
  };

  const handleOpenAuditMovementDocument = (log: MovementLogEntry) => {
    const docRef = log.DocumentRef || log.id;

    if (log.Type === 'DELIVERY' || docRef.startsWith('GRN-') || docRef.startsWith('BRV-')) {
      const matchedReceivedDoc = receivedDocs.find((d) => d.voucherNumber === docRef);
      const isBrv = docRef.startsWith('BRV-') || (log.DeptID && log.DeptID !== 'N/A');
      const deliveryDoc: ReceivedDocument = matchedReceivedDoc || {
        docType: 'DELIVERY',
        voucherTitle: isBrv ? 'BULK RECEIVE VOUCHER (BRV)' : undefined,
        voucherNumber: docRef,
        timestamp: log.Timestamp,
        deliveryRef: docRef,
        SupplierName: log.SupplierName,
        supplier: log.SupplierName,
        deptID: log.DeptID && log.DeptID !== 'N/A' ? log.DeptID : undefined,
        deptName: log.DeptID && log.DeptID !== 'N/A' ? log.DeptName : undefined,
        deptHeadName: log.DeptHead && log.DeptHead !== 'N/A' ? log.DeptHead : undefined,
        deptHeadEmail: log.DeptEmail && log.DeptEmail !== 'N/A' ? log.DeptEmail : undefined,
        issuerID: log.IssuerID,
        issuerName: log.IssuerName || 'Rachel Pickard',
        issuerRole: 'Procurement Manager',
        items: [
          {
            ItemID: log.ItemID,
            ItemName: log.ItemName,
            Category: 'Stationery',
            Qty: log.Qty,
            Unit: 'Units',
          },
        ],
        pdfFileName: `${isBrv ? 'BRV' : 'GRN'}_${docRef}.pdf`,
        folderPath: `${masterFolderPath}\\Received_Items\\`,
        fullSavedPath: `${masterFolderPath}\\Received_Items\\${isBrv ? 'BRV' : 'GRN'}_${docRef}.pdf`,
      };
      setSelectedAuditMovementDoc({ type: 'DELIVERY', data: deliveryDoc });
      return;
    }

    if (log.Type === 'ADJUSTMENT' || docRef.startsWith('ADJ-')) {
      const matchedAdjDoc = adjustmentDocs.find((d) => d.voucherNumber === docRef);
      const adjDoc: AdjustmentDocument = matchedAdjDoc || {
        docType: 'ADJUSTMENT',
        voucherNumber: docRef,
        timestamp: log.Timestamp,
        countRef: log.CountRef || `COUNT-${docRef}`,
        reasonCode: 'COUNT_DISCREPANCY',
        reasonLabel: log.DiscrepancyReason || 'Physical Count Adjustment',
        notes: log.DiscrepancyNotes || `Audit log entry ${log.id}`,
        issuerID: log.IssuerID,
        issuerName: log.IssuerName || 'Rachel Pickard',
        issuerRole: 'Procurement Manager',
        items: [
          {
            ItemID: log.ItemID,
            ItemName: log.ItemName,
            Category: 'Stationery',
            SystemQty: log.Qty,
            PhysicalQty: log.Qty,
            VarianceQty: 0,
            Unit: 'Units',
          },
        ],
        pdfFileName: `Adj_${docRef}.pdf`,
        folderPath: `${masterFolderPath}\\Adjustments\\`,
        fullSavedPath: `${masterFolderPath}\\Adjustments\\Adj_${docRef}.pdf`,
      };
      setSelectedAuditMovementDoc({ type: 'ADJUSTMENT', data: adjDoc });
      return;
    }

    // Default: Requisition Issue
    const matchedIssuedDoc = issuedDocs.find((d) => d.slipNumber === docRef);
    const issueDoc: IssuedDocument = matchedIssuedDoc || {
      docType: 'ISSUE',
      slipNumber: docRef,
      timestamp: log.Timestamp,
      deptID: log.DeptID,
      deptName: log.DeptName,
      deptHeadName: log.DeptHead,
      deptHeadEmail: log.DeptEmail,
      issuerID: log.IssuerID,
      issuerName: log.IssuerName || 'Rachel Pickard',
      items: [
        {
          ItemID: log.ItemID,
          ItemName: log.ItemName,
          Category: 'Stationery',
          Qty: log.Qty,
        },
      ],
      pdfFileName: `IssueSlip_${docRef}.pdf`,
      folderPath: `${masterFolderPath}\\Issued_Items\\`,
      fullSavedPath: `${masterFolderPath}\\Issued_Items\\IssueSlip_${docRef}.pdf`,
    };
    setSelectedAuditMovementDoc({ type: 'ISSUE', data: issueDoc });
  };

  if (!isDbReady) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-white p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-6 shadow-2xl">
          <div className="w-16 h-16 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex items-center justify-center mx-auto text-emerald-400">
            <Database className="w-8 h-8 animate-pulse" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold tracking-tight">Initializing Paramount Inventory Engine</h2>
            <p className="text-sm text-slate-400">
              Mounting local SQLite storage and compiling WebAssembly binary...
            </p>
          </div>
          <div className="flex items-center justify-center space-x-3 text-emerald-400 text-sm font-medium">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading database...</span>
          </div>
          {dbError && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs text-left">
              <strong>Notice:</strong> {dbError}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // MAIN WORKSPACE (Always visible in guest read-only mode until authentication)
  // ==========================================
  return (
    <UsageTrendProvider movementLogs={movementLogs}>
    <DesktopWindowFrame
      title="Paramount Exports — Stationery & Cleaning Stock Inventory System"
      theme={theme}
      onToggleTheme={handleToggleTheme}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      currentUser={currentUser ? { id: currentUser.IssuerID, name: currentUser.IssuerName } : null}
      onLogout={() => { void handleLogout(); }}
      onResetData={handleResetData}
      stockCount={safeStockItems.length}
      movementCount={movementLogs?.length || 0}
      masterFolderPath={masterFolderPath}
      onOpenIssueModal={() => {
        setActiveTab('simulator');
        setExternalSimulatorAction({ type: 'OPEN_TAB', tab: 'issue' });
      }}
      onOpenDeliveryModal={() => {
        setActiveTab('simulator');
        setExternalSimulatorAction({ type: 'OPEN_TAB', tab: 'delivery' });
      }}
      onOpenAdjustmentModal={() => {
        setActiveTab('simulator');
        setExternalSimulatorAction({ type: 'OPEN_TAB', tab: 'adjustment' });
      }}
      onOpenMasterFolderModal={() => {
        setActiveTab('simulator');
        setExternalSimulatorAction({ type: 'OPEN_MODAL', modal: 'folderConfig' });
      }}
      onOpenBackupModal={() => {
        setActiveTab('simulator');
        setExternalSimulatorAction({ type: 'OPEN_MODAL', modal: 'backupRecovery' });
      }}
      hideStatusBar={isMasterStockView}
    >
      <div className="min-h-screen flex flex-col bg-[#f8fafc] dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
        {/* PWA In-App Install Banner */}
        {isInstallable && !isInstalled && (
          <PWAInstallButton
            isInstallable={isInstallable}
            isInstalled={isInstalled}
            onInstall={async () => {
              const installed = await triggerInstall();
              if (!installed) {
                setIsInstallModalOpen(true);
              }
              return installed;
            }}
            variant="banner"
          />
        )}

        {/* PWA Update Toast Pill */}
        {isUpdateAvailable && (
          <div className="bg-emerald-600 text-white px-4 py-2 flex items-center justify-between shadow-md text-xs font-semibold">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-200" />
              <span>A newer version of Paramount Inventory is available.</span>
            </div>
            <button
              onClick={updateApp}
              className="flex items-center gap-1 bg-white text-emerald-900 px-2.5 py-1 rounded font-bold hover:bg-emerald-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Update Now</span>
            </button>
          </div>
        )}

        {!currentUser && (
          <div className="w-full border-b border-amber-500/30 bg-amber-500/10 dark:bg-amber-950/30 px-3 py-2 text-center text-[11px] sm:text-xs font-semibold text-amber-900 dark:text-amber-200">
            <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-200/60 dark:bg-amber-900/30 px-2.5 py-1 font-bold uppercase tracking-[0.12em]">
              Read-Only Guest View
            </span>
            <span className="ml-2">Master Stock is visible for review only. Log in to unlock stock actions, receiving, issue requests, and admin controls.</span>
          </div>
        )}

        {/* Sticky Top Header with Mobile Hamburger Menu */}
        <StickyTopHeader
          onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
          currentUser={currentUser}
          onOpenLogin={() => setIsLoginModalOpen(true)}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          isOffline={isOffline}
          onOpenDocumentVault={() => setIsVaultModalOpen(true)}
          onOpenShortcuts={() => setIsShortcutsModalOpen(true)}
          onOpenBackupReminders={() => setIsBackupRemindersModalOpen(true)}
          isBackupOverdue={isBackupReminderOverdue}
          activeSheetTitle={activeSheetTitle}
          isInstallable={isInstallable}
          onOpenInstallModal={() => setIsInstallModalOpen(true)}
          pendingMutationsCount={pendingMutationsCount}
          pendingMutations={pendingMutations}
          onDrainQueue={drainPendingMutations}
          onRetryMutation={retryFailedMutation}
          onDiscardFailedMutation={discardFailedMutation}
          syncStatus={syncStatus}
          syncProgress={syncProgress}
          onDismissSyncProgress={dismissSyncProgress}
          onRefreshData={refreshAllFromSqlite}
          isRefreshing={isDataLoading}
        />

        {/* Sidebar Accordion Navigation (Drawer) */}
        <SidebarAccordionNav
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          currentUser={currentUser}
          onLogout={() => {
            void handleLogout();
            setIsSidebarOpen(false);
          }}
          onOpenLogin={() => {
            setIsSidebarOpen(false);
            setIsLoginModalOpen(true);
          }}
          onSelectAction={handleSelectSidebarAction}
          activeSheet={activeSheetTitle}
          activeAppTab={activeTab}
          belowThresholdCount={lowStockCount}
          pendingRequestsCount={pendingAdjustmentRequestsCount}
          isBackupOverdue={isBackupReminderOverdue}
        />

        {/* Main Application Content Area */}
        <main className={`flex-1 w-full px-2 sm:px-4 lg:px-6 ${isMasterStockView ? 'py-1 pb-0' : 'py-2 sm:py-3'}`}>
          <Suspense fallback={<div className="flex min-h-48 items-center justify-center gap-2 text-slate-500" role="status"><Loader2 className="h-5 w-5 animate-spin" />Loading view…</div>}>
          {activeTab === 'dashboard' && (
            <ExecutiveDashboardView
              stockItems={stockItems}
              movementLogs={movementLogs}
              departments={departments}
              adjustmentRequests={adjustmentRequests}
              currentUser={currentUser}
              receivedDocs={receivedDocs}
              backups={backups}
              onNavigateTab={(tab) => {
                setActiveTab(tab as AppTab);
              }}
              onNavigateSheet={(sheet) => {
                setActiveTab('simulator');
                if (sheet === 'Master_Stock' || sheet === 'Movement_Log' || sheet === 'Adjustment_Hub' || sheet === 'Admin_Config') {
                  setExternalSimulatorAction({ type: 'NAVIGATE_SHEET', sheet });
                }
              }}
              onOpenMovementDoc={handleOpenAuditMovementDocument}
              onSelectItemForReorder={(_item) => {
                setActiveTab('simulator');
                setExternalSimulatorAction({
                  type: 'OPEN_MODAL',
                  modal: 'reorderReport',
                });
              }}
            />
          )}

          {activeTab === 'simulator' && (
            <ExcelSimulator
              masterFolderPath={masterFolderPath}
              onUpdateMasterFolderPath={handleUpdateMasterFolderPath}
              stockItems={stockItems}
              movementLogs={movementLogs}
              admins={admins}
              departments={departments}
              issuedDocs={issuedDocs}
              receivedDocs={receivedDocs}
              adjustmentDocs={adjustmentDocs}
              currentUser={currentUser}
              setCurrentUser={setCurrentUser}
              onOpenLogin={() => setIsLoginModalOpen(true)}
              adjustmentRequests={adjustmentRequests}
              activeTimedWindow={activeTimedWindow}
              onCreateAdjustmentRequest={handleCreateAdjustmentRequest}
              onApproveAndExecuteRequest={handleApproveAndExecuteRequest}
              onGrantTimedAccess={handleGrantTimedAccess}
              onRevokeTimedAccess={handleRevokeTimedAccess}
              onRejectRequest={handleRejectRequest}
              onSaveDelivery={handleSaveDelivery}
              onSaveBulkDeliveries={handleSaveBulkDeliveries}
              onSaveAdjustment={handleSaveAdjustment}
              onExecuteIssue={handleExecuteIssue}
              onAddNewStockItem={handleAddNewStockItemWithToast}
              onUpdateStockItemName={handleUpdateStockItemName}
              onUpdateStockItem={handleUpdateStockItemWithToast}
              onDeleteStockItem={handleDeleteStockItemWithToast}
              onAddDepartment={handleAddDepartment}
              onUpdateDepartment={handleUpdateDepartment}
              onDeleteDepartment={handleDeleteDepartment}
              managers={managers}
              onAddManager={handleAddManager}
              onUpdateManager={handleUpdateManager}
              onDeleteManager={handleDeleteManager}
              onAddAdmin={handleAddAdmin}
              onUpdateAdmin={handleUpdateAdmin}
              onResetAdminPassword={handleResetAdminPassword}
              onDeleteAdmin={handleDeleteAdmin}
              backups={backups}
              backupPolicy={backupPolicy}
              onCreateBackup={handleCreateBackupWithToast}
              onRestoreBackup={handleRestoreBackupWithToast}
              onImportBackup={handleImportBackup}
              onDeleteBackup={handleDeleteBackup}
              onPruneBackups={handlePruneBackups}
              externalAction={externalSimulatorAction}
              onClearExternalAction={() => setExternalSimulatorAction(null)}
              onActiveSheetChange={setActiveSimulatorSheet}
              isLoading={isDataLoading}
            />
          )}

          {activeTab === 'audit' && (
            <AuditLogAnalyticsView
              movementLogs={movementLogs}
              stockItems={stockItems}
              departments={departments}
              onOpenMovementDocument={handleOpenAuditMovementDocument}
              isLoading={isDataLoading}
            />
          )}

          {activeTab === 'electron' && (
            <ElectronSuiteView
              stockItems={stockItems}
              movementLogs={movementLogs}
              departments={departments}
            />
          )}

          {activeTab === 'vba' && <VbaCodeHub />}

          {activeTab === 'guide' && <SetupGuide />}

          {activeTab === 'styleguide' && (
            <StyleGuide theme={theme} onToggleTheme={handleToggleTheme} />
          )}

          {activeTab === 'export' && (
            <ExportCenter
              stockItems={stockItems}
              movementLogs={movementLogs}
              admins={admins}
              departments={departments}
            />
          )}
          </Suspense>

          {/* Audit Log Document Viewer Modal (Requisition/GRN/Adj Form with Print Preview & Official Logo) */}
          {selectedAuditMovementDoc && (
            <Suspense fallback={null}>
              <DocumentViewerModal
                document={selectedAuditMovementDoc}
                currentUser={currentUser}
                onClose={() => setSelectedAuditMovementDoc(null)}
              />
            </Suspense>
          )}

          {/* Global Keyboard Shortcuts Help Modal */}
          {isShortcutsModalOpen && (
            <Suspense fallback={null}>
              <KeyboardShortcutsModal
                isOpen={isShortcutsModalOpen}
                onClose={() => setIsShortcutsModalOpen(false)}
              />
            </Suspense>
          )}

          {/* Cross-Platform Windows / Mac / Linux PWA Installation Modal */}
          {isInstallModalOpen && (
            <Suspense fallback={null}>
              <CrossPlatformInstallModal
                isOpen={isInstallModalOpen}
                onClose={() => setIsInstallModalOpen(false)}
                onDirectInstall={triggerInstall}
                isInstallable={isInstallable}
                isInstalled={isInstalled}
              />
            </Suspense>
          )}

          {/* Centralized Cloud Document & File Vault Modal */}
          {isVaultModalOpen && (
            <Suspense fallback={null}>
              <SharedDocumentVaultModal
                isOpen={isVaultModalOpen}
                onClose={() => setIsVaultModalOpen(false)}
                issuedDocs={issuedDocs}
                receivedDocs={receivedDocs}
                adjustmentDocs={adjustmentDocs}
                backups={backups}
                stockItems={stockItems}
                masterFolderPath={masterFolderPath}
                onViewDoc={(doc) => setSelectedAuditMovementDoc(doc)}
              />
            </Suspense>
          )}

          {/* User Account Details & Password Change Modal */}
          {isAccountModalOpen && (
            <Suspense fallback={null}>
              <AccountDetailsModal
                isOpen={isAccountModalOpen}
                currentUser={currentUser}
                onClose={() => setIsAccountModalOpen(false)}
                onChangePassword={async (currentPassword, newPassword) => {
                  await authApi.changePassword(currentPassword, newPassword);
                  setCurrentUser(null);
                  setIsAccountModalOpen(false);
                  setIsLoginModalOpen(true);
                }}
                onShowToast={(title, type) => showToast(title, type)}
              />
            </Suspense>
          )}

          {/* Backup Reminders Settings & Manual Backup Modal */}
          {isBackupRemindersModalOpen && (
            <Suspense fallback={null}>
              <BackupRemindersModal
                isOpen={isBackupRemindersModalOpen}
                onClose={() => setIsBackupRemindersModalOpen(false)}
                settings={backupReminderSettings}
                onUpdateSettings={handleUpdateBackupReminderSettings}
                backups={backups}
                currentUser={currentUser}
                onTriggerManualBackup={(note) => handleCreateBackupWithToast('MANUAL', note)}
                onCheckReminderNow={() => triggerBackupReminderToast(true)}
                onOpenBackupVault={() => {
                  setActiveTab('simulator');
                  setExternalSimulatorAction({ type: 'OPEN_MODAL', modal: 'backupRecovery' });
                }}
              />
            </Suspense>
          )}
        </main>

        {/* Smooth Cross-Fade Veil Fallback for Environments Without View Transitions API */}
        <AnimatePresence>
          {crossfadeOverlay && (
            <motion.div
              key={crossfadeOverlay.key}
              aria-hidden="true"
              initial={{ opacity: 0.35 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className={`fixed inset-0 z-[9998] pointer-events-none ${
                crossfadeOverlay.fromTheme === 'dark' ? 'bg-slate-950' : 'bg-[#f8fafc]'
              }`}
            />
          )}
        </AnimatePresence>

        {/* Interactive Login Modal Portal */}
        {isLoginModalOpen && (
          <div
            id="modal-login-portal-backdrop"
            className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-slate-950/50 overflow-y-auto"
          >
            <div className="relative w-full max-w-5xl my-auto">
              <button
                id="btn-close-login-modal"
                onClick={() => setIsLoginModalOpen(false)}
                className="absolute -top-3 -right-3 sm:top-2 sm:right-2 z-50 p-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-white transition cursor-pointer border border-slate-700 shadow-lg"
                title="Close and return to Read-Only Master Stock Sheet"
                aria-label="Close Login Modal"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="rounded-2xl overflow-hidden shadow-2xl border border-slate-700/80 bg-slate-950">
                <LandingLoginPage
                  admins={admins}
                  needsInitialSetup={needsInitialSetup}
                  onSuccess={async (admin, password) => {
                    const authenticatedUser = await authApi.login(admin.IssuerID, password);
                    realtimeSyncService.setAuthenticated(true);
                    setCurrentUser(authenticatedUser);
                    await refreshAllFromSqlite();
                    setIsLoginModalOpen(false);
                    showToast(`Welcome, ${authenticatedUser.IssuerName}`, 'success', `Authenticated as ${authenticatedUser.Role}`);
                  }}
                  onSetupInitialAdmin={async ({ issuerName, role, password }) => {
                    const createdUser = await authApi.setupInitialAdmin({
                      issuerId: 'ADM001',
                      issuerName,
                      role,
                      password,
                    });
                    realtimeSyncService.setAuthenticated(true);
                    setCurrentUser(createdUser);
                    await refreshAllFromSqlite();
                    setIsLoginModalOpen(false);
                    showToast(
                      `Welcome, ${createdUser.IssuerName}`,
                      'success',
                      `Superior Administrator (${createdUser.IssuerID}) provisioned`
                    );
                  }}
                  isOffline={isOffline}
                  onOpenInstallModal={() => setIsInstallModalOpen(true)}
                  isInstallable={isInstallable}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </DesktopWindowFrame>
    </UsageTrendProvider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}
