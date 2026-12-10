import React from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Menu,
  Sun,
  Moon,
  Package,
  Crown,
  LogIn,
  LogOut,
  KeyRound,
  RefreshCw,
  BellRing,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  X,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { AdminUser, OfflineMutation, SyncDrainProgress } from '../../types';
import { OfflineStatusBadge } from '../pwa/OfflineStatusBadge';
import {
  IDLE_SYNC_PROGRESS,
  buildSyncProgressPresentation,
  describeOfflineMutation,
  diagnoseSyncFailure,
  HeaderSyncBarTone,
} from '../../utils/syncProgress';
import {
  activatePopover,
  deactivatePopover,
  subscribePopoverClose,
} from '../../utils/popoverLayerManager';

interface StickyTopHeaderProps {
  onToggleSidebar: () => void;
  currentUser: AdminUser | null;
  onOpenLogin?: () => void;
  onLogout?: () => void | Promise<void>;
  onOpenAccountDetails?: () => void;
  theme: 'dark' | 'light';
  onToggleTheme?: () => void;
  isOffline?: boolean;
  onOpenDocumentVault?: () => void;
  onOpenShortcuts?: () => void;
  onOpenBackupReminders?: () => void;
  isBackupOverdue?: boolean;
  activeSheetTitle?: string;
  isInstallable?: boolean;
  onOpenInstallModal?: () => void;
  pendingMutationsCount?: number;
  pendingMutations?: OfflineMutation[];
  onDrainQueue?: () => void | Promise<unknown>;
  onRetryMutation?: (mutationId: string) => Promise<boolean> | boolean | void;
  onDiscardFailedMutation?: (mutationId: string) => Promise<void> | void;
  syncStatus?: string;
  syncProgress?: SyncDrainProgress;
  onDismissSyncProgress?: () => void;
  onRefreshData?: () => void;
  isRefreshing?: boolean;
}

const TONE_CLASSES: Record<
  HeaderSyncBarTone,
  {
    container: string;
    icon: string;
    headline: string;
    detail: string;
    counts: string;
    track: string;
    fill: string;
    actionBtn: string;
  }
> = {
  teal: {
    container:
      'bg-teal-50/90 dark:bg-teal-950/50 border-t border-teal-200/80 dark:border-teal-800/70',
    icon: 'text-teal-600 dark:text-teal-400',
    headline: 'text-teal-950 dark:text-teal-100',
    detail: 'text-teal-800 dark:text-teal-300',
    counts: 'text-teal-900 dark:text-teal-200',
    track: 'bg-teal-200/70 dark:bg-teal-900/70',
    fill: 'bg-teal-600 dark:bg-teal-400',
    actionBtn:
      'text-teal-800 dark:text-teal-200 bg-white/80 dark:bg-teal-900/60 border-teal-300 dark:border-teal-700 hover:bg-white dark:hover:bg-teal-900',
  },
  amber: {
    container:
      'bg-amber-50/90 dark:bg-amber-950/50 border-t border-amber-200/80 dark:border-amber-800/70',
    icon: 'text-amber-600 dark:text-amber-400',
    headline: 'text-amber-950 dark:text-amber-100',
    detail: 'text-amber-800 dark:text-amber-300',
    counts: 'text-amber-900 dark:text-amber-200',
    track: 'bg-amber-200/70 dark:bg-amber-900/70',
    fill: 'bg-amber-500 dark:bg-amber-400',
    actionBtn:
      'text-amber-900 dark:text-amber-100 bg-white/80 dark:bg-amber-900/60 border-amber-300 dark:border-amber-700 hover:bg-white dark:hover:bg-amber-900',
  },
  emerald: {
    container:
      'bg-emerald-50/90 dark:bg-emerald-950/50 border-t border-emerald-200/80 dark:border-emerald-800/70',
    icon: 'text-emerald-600 dark:text-emerald-400',
    headline: 'text-emerald-950 dark:text-emerald-100',
    detail: 'text-emerald-800 dark:text-emerald-300',
    counts: 'text-emerald-900 dark:text-emerald-200',
    track: 'bg-emerald-200/70 dark:bg-emerald-900/70',
    fill: 'bg-emerald-600 dark:bg-emerald-400',
    actionBtn:
      'text-emerald-800 dark:text-emerald-200 bg-white/80 dark:bg-emerald-900/60 border-emerald-300 dark:border-emerald-700 hover:bg-white dark:hover:bg-emerald-900',
  },
  rose: {
    container:
      'bg-rose-50/90 dark:bg-rose-950/50 border-t border-rose-200/80 dark:border-rose-800/70',
    icon: 'text-rose-600 dark:text-rose-400',
    headline: 'text-rose-950 dark:text-rose-100',
    detail: 'text-rose-800 dark:text-rose-300',
    counts: 'text-rose-900 dark:text-rose-200',
    track: 'bg-rose-200/70 dark:bg-rose-900/70',
    fill: 'bg-rose-600 dark:bg-rose-400',
    actionBtn:
      'text-rose-800 dark:text-rose-200 bg-white/80 dark:bg-rose-900/60 border-rose-300 dark:border-rose-700 hover:bg-white dark:hover:bg-rose-900',
  },
};

export const StickyTopHeader: React.FC<StickyTopHeaderProps> = ({
  onToggleSidebar,
  currentUser,
  onOpenLogin,
  onLogout,
  onOpenAccountDetails,
  theme,
  onToggleTheme,
  isOffline = false,
  onOpenBackupReminders,
  isBackupOverdue = false,
  pendingMutationsCount = 0,
  pendingMutations = [],
  onDrainQueue,
  onRetryMutation,
  onDiscardFailedMutation,
  syncStatus = 'CONNECTED',
  syncProgress = IDLE_SYNC_PROGRESS,
  onDismissSyncProgress,
  onRefreshData,
  isRefreshing = false,
}) => {
  const isSuperiorAdmin = currentUser?.IssuerID === 'ADM001';
  const [isFailurePanelOpen, setIsFailurePanelOpen] = React.useState(false);
  const [retryingMutationId, setRetryingMutationId] = React.useState<string | null>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = React.useState(false);
  const [userMenuZIndex, setUserMenuZIndex] = React.useState(48);
  const [userMenuCoords, setUserMenuCoords] = React.useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const userMenuRef = React.useRef<HTMLDivElement>(null);
  const userButtonRef = React.useRef<HTMLButtonElement>(null);
  const userDropdownRef = React.useRef<HTMLDivElement>(null);
  const prevHasErrorsRef = React.useRef(false);

  const USER_MENU_POPOVER_ID = 'header-user-menu';

  const closeUserMenu = React.useCallback(() => {
    setIsUserMenuOpen(false);
    deactivatePopover(USER_MENU_POPOVER_ID);
  }, []);

  React.useEffect(() => {
    closeUserMenu();
  }, [currentUser?.IssuerID, closeUserMenu]);

  React.useEffect(() => {
    return subscribePopoverClose(USER_MENU_POPOVER_ID, () => {
      setIsUserMenuOpen(false);
    });
  }, []);

  const updateUserMenuPosition = React.useCallback(() => {
    const btn = userButtonRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 6;
    const width = Math.min(240, vw - margin * 2);
    const rawLeft = rect.right - width;
    const left = Math.max(margin, Math.min(rawLeft, vw - width - margin));
    const top = Math.max(margin, rect.bottom + gap);
    const maxHeight = Math.max(160, vh - top - margin);
    setUserMenuCoords({ top, left, width, maxHeight });
  }, []);

  React.useLayoutEffect(() => {
    if (!isUserMenuOpen) {
      setUserMenuCoords(null);
      return;
    }
    updateUserMenuPosition();

    const handleReposition = () => updateUserMenuPosition();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, { capture: true, passive: true });
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, { capture: true });
    };
  }, [isUserMenuOpen, updateUserMenuPosition]);

  React.useEffect(() => {
    if (!isUserMenuOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      const clickedButton = userMenuRef.current?.contains(target) || userButtonRef.current?.contains(target);
      const clickedDropdown = userDropdownRef.current?.contains(target);
      if (!clickedButton && !clickedDropdown) {
        closeUserMenu();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeUserMenu();
        userButtonRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isUserMenuOpen, closeUserMenu]);

  const effectivePendingMutations = React.useMemo<OfflineMutation[]>(() => {
    if (pendingMutations.length > 0) return pendingMutations;
    if (pendingMutationsCount > 0) {
      return Array.from({ length: pendingMutationsCount }, (_, idx) => ({
        id: `queued-${idx}`,
        type: 'STOCK_UPDATE' as const,
        timestamp: idx,
        isoTimestamp: '',
        clientId: '',
        issuerId: '',
        issuerName: '',
        version: 1,
        payload: null,
        status: 'PENDING' as const,
        retryCount: 0,
      }));
    }
    return [];
  }, [pendingMutations, pendingMutationsCount]);

  const failedMutations = React.useMemo(
    () => effectivePendingMutations.filter((m) => m.status === 'FAILED'),
    [effectivePendingMutations]
  );

  const syncBar = React.useMemo(
    () =>
      buildSyncProgressPresentation({
        isOffline,
        syncStatus,
        pendingMutations: effectivePendingMutations,
        syncProgress,
        isAuthenticated: Boolean(currentUser),
        currentUserId: currentUser?.IssuerID,
      }),
    [isOffline, syncStatus, effectivePendingMutations, syncProgress, currentUser]
  );

  React.useEffect(() => {
    if (syncBar.hasErrors && !prevHasErrorsRef.current) {
      setIsFailurePanelOpen(true);
    } else if (!syncBar.hasErrors) {
      setIsFailurePanelOpen(false);
      setRetryingMutationId(null);
    }
    prevHasErrorsRef.current = syncBar.hasErrors;
  }, [syncBar.hasErrors]);

  const handleRetrySingleMutation = React.useCallback(
    async (mutationId: string) => {
      if (retryingMutationId) return;
      setRetryingMutationId(mutationId);
      try {
        if (onRetryMutation) {
          await onRetryMutation(mutationId);
        } else if (onDrainQueue) {
          await onDrainQueue();
        }
      } finally {
        setRetryingMutationId((prev) => (prev === mutationId ? null : prev));
      }
    },
    [onDrainQueue, onRetryMutation, retryingMutationId]
  );

  const toneStyle = TONE_CLASSES[syncBar.tone];
  const isSpinning =
    syncProgress.phase === 'RECONNECTING' ||
    syncProgress.phase === 'SYNCING_STATE' ||
    syncProgress.phase === 'REPLAYING' ||
    syncStatus === 'DRAINING';

  return (
    <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-xs transition-colors w-full">
      <div className="w-full px-2.5 sm:px-5 lg:px-6 h-9 sm:h-10 flex items-center justify-between gap-1.5 sm:gap-2">
        {/* Left: Mobile Menu Hamburger Button & Brand Logo */}
        <div className="flex items-center space-x-1.5 sm:space-x-2.5 min-w-0">
          <button
            onClick={onToggleSidebar}
            className="p-1 sm:p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer transition shrink-0 h-7 w-7 sm:h-8 sm:w-8 flex items-center justify-center border border-slate-200 dark:border-slate-700 shadow-2xs"
            title="Mobile Menu (Toggleable Hide/Reveal side bar)"
            aria-label="Mobile Menu (Toggleable Hide/Reveal side bar)"
          >
            <Menu className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </button>

          <div className="flex items-center space-x-2 min-w-0">
            <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-600 flex items-center justify-center font-bold text-white shadow-xs shrink-0">
              <Package className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <div className="min-w-0 flex items-baseline gap-1.5">
              <h1 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate leading-tight tracking-tight">
                Paramount Exports
              </h1>
              <span className="hidden md:inline text-[10px] text-slate-500 dark:text-slate-400 font-semibold truncate">
                • Stationery &amp; Cleaning Inventory
              </span>
            </div>
          </div>
        </div>

        {/* Right: Offline Status, Refresh, Backup Reminders, Theme Toggle & User Avatar */}
        <div className="flex items-center space-x-1 sm:space-x-1.5 shrink-0">
          {/* Refresh Firestore Sync Button */}
          {onRefreshData && (
            <button
              onClick={() => onRefreshData()}
              disabled={isRefreshing}
              className="p-1 rounded-lg text-slate-500 hover:text-teal-600 dark:text-slate-400 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer h-7 w-7 sm:h-8 sm:w-8 flex items-center justify-center disabled:opacity-50"
              title="Refresh Firestore Data"
              aria-label="Refresh Cloud Firestore Database"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-teal-500' : ''}`} />
            </button>
          )}

          {/* Offline Status Badge & Sync Queue */}
          <OfflineStatusBadge
            isOffline={isOffline}
            showStorageIndicator={false}
            pendingMutationsCount={pendingMutationsCount}
            onDrainQueue={onDrainQueue}
            syncStatus={syncStatus}
          />

          {/* Backup Reminders Settings Button */}
          {onOpenBackupReminders && (
            <button
              id="btn-header-backup-reminders"
              type="button"
              onClick={onOpenBackupReminders}
              className="relative p-1 rounded-lg text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer h-7 w-7 sm:h-8 sm:w-8 flex items-center justify-center"
              title={isBackupOverdue ? 'Backup Reminders (Backup Due)' : 'Backup Reminders Settings'}
              aria-label="Backup Reminders Settings"
            >
              <BellRing className={`w-3.5 h-3.5 ${isBackupOverdue ? 'text-amber-500 dark:text-amber-400' : ''}`} />
              {isBackupOverdue && (
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900"
                />
              )}
            </button>
          )}

          {/* Theme Toggle with Smooth Icon Cross-Fade */}
          <button
            id="btn-header-theme-toggle"
            type="button"
            onClick={() => onToggleTheme?.()}
            className="relative p-1 rounded-lg text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer h-7 w-7 sm:h-8 sm:w-8 flex items-center justify-center overflow-hidden"
            title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
            aria-label={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
          >
            <AnimatePresence mode="wait" initial={false}>
              {theme === 'dark' ? (
                <motion.span
                  key="sun"
                  initial={{ opacity: 0, scale: 0.75, rotate: -45 }}
                  animate={{ opacity: 1, scale: 1, rotate: 0 }}
                  exit={{ opacity: 0, scale: 0.75, rotate: 45 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="inline-flex items-center justify-center"
                >
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                </motion.span>
              ) : (
                <motion.span
                  key="moon"
                  initial={{ opacity: 0, scale: 0.75, rotate: 45 }}
                  animate={{ opacity: 1, scale: 1, rotate: 0 }}
                  exit={{ opacity: 0, scale: 0.75, rotate: -45 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="inline-flex items-center justify-center"
                >
                  <Moon className="w-3.5 h-3.5 text-slate-600" />
                </motion.span>
              )}
            </AnimatePresence>
          </button>

          {/* Interactive Logged-In User Dropdown or Log In Button */}
          {currentUser ? (
            <div
              ref={userMenuRef}
              className="relative pl-1 sm:pl-1.5 border-l border-slate-200 dark:border-slate-800 shrink-0"
            >
              <button
                ref={userButtonRef}
                id="btn-header-user-menu"
                type="button"
                onClick={() => {
                  if (isUserMenuOpen) {
                    closeUserMenu();
                  } else {
                    const nextZ = activatePopover(USER_MENU_POPOVER_ID);
                    setUserMenuZIndex(nextZ);
                    setIsUserMenuOpen(true);
                  }
                }}
                aria-haspopup="menu"
                aria-expanded={isUserMenuOpen}
                aria-controls="header-user-menu-dropdown"
                title={`${currentUser.IssuerName || 'User'} — Account & Log Out options`}
                className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isUserMenuOpen
                    ? 'bg-slate-100 dark:bg-slate-800'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-[11px] shrink-0 shadow-xs">
                  {(currentUser.IssuerName || 'U').charAt(0).toUpperCase()}
                </div>
                <div className="text-left min-w-0">
                  <div className="text-[11px] font-bold text-slate-900 dark:text-white truncate max-w-[110px] sm:max-w-[150px] flex items-center gap-1 leading-tight">
                    <span className="truncate">{currentUser.IssuerName || 'User'}</span>
                    {isSuperiorAdmin && <Crown className="w-3 h-3 text-amber-500 shrink-0" />}
                  </div>
                  <div className="hidden sm:block text-[9px] text-slate-500 dark:text-slate-400 truncate max-w-[150px] leading-none">
                    {currentUser.Role || 'Staff'}
                  </div>
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0 transition-transform duration-150 ${
                    isUserMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {typeof document !== 'undefined' &&
                isUserMenuOpen &&
                userMenuCoords &&
                createPortal(
                  <div
                    ref={userDropdownRef}
                    id="header-user-menu-dropdown"
                    role="menu"
                    aria-labelledby="btn-header-user-menu"
                    style={{
                      position: 'fixed',
                      top: userMenuCoords.top,
                      left: userMenuCoords.left,
                      width: userMenuCoords.width,
                      maxHeight: userMenuCoords.maxHeight,
                      zIndex: userMenuZIndex,
                    }}
                    className="overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl animate-in fade-in zoom-in-95 duration-150 origin-top-right"
                  >
                    {/* Signed-in User Summary */}
                    <div className="px-3.5 py-2.5 border-b border-slate-200/80 dark:border-slate-800">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                          {(currentUser.IssuerName || 'U').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1">
                            <span className="truncate">{currentUser.IssuerName || 'User'}</span>
                            {isSuperiorAdmin && <Crown className="w-3 h-3 text-amber-500 shrink-0" />}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            <span className="font-mono">{currentUser.IssuerID}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{currentUser.Role || 'Staff'}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Menu Actions */}
                    <div className="p-1.5 space-y-0.5">
                      {onOpenAccountDetails && (
                        <button
                          id="btn-header-account-details"
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeUserMenu();
                            onOpenAccountDetails();
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                          <span>Account &amp; Password</span>
                        </button>
                      )}

                      {onOpenLogin && (
                        <button
                          id="btn-header-switch-user"
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeUserMenu();
                            onOpenLogin();
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <LogIn className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                          <span>Switch User</span>
                        </button>
                      )}

                      {onLogout && (
                        <button
                          id="btn-header-logout"
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            closeUserMenu();
                            void onLogout();
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <LogOut className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                          <span>Log Out</span>
                        </button>
                      )}
                    </div>
                  </div>,
                  document.body
                )}
            </div>
          ) : (
            <button
              id="btn-header-login"
              type="button"
              onClick={onOpenLogin}
              className="flex items-center space-x-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-bold shadow-xs transition cursor-pointer shrink-0 h-7 whitespace-nowrap"
              title="Log In to System"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Log In</span>
            </button>
          )}
        </div>
      </div>

      {/* Detailed Reconnection & Offline Queue Sync Progress Bar */}
      <AnimatePresence initial={false}>
        {syncBar.visible && (
          <motion.div
            id="header-sync-progress-bar"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className={`w-full overflow-hidden ${toneStyle.container}`}
          >
            <div className="w-full px-2.5 sm:px-5 lg:px-6 py-1.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
                {/* Left: Status Icon, Headline & Active Transaction */}
                <div className="flex items-center gap-2 min-w-0">
                  {syncProgress.phase === 'COMPLETED' && !syncBar.hasErrors ? (
                    <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${toneStyle.icon}`} />
                  ) : syncBar.hasErrors ? (
                    <AlertTriangle className={`w-3.5 h-3.5 shrink-0 ${toneStyle.icon}`} />
                  ) : isSpinning ? (
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 animate-spin ${toneStyle.icon}`} />
                  ) : (
                    <Wifi className={`w-3.5 h-3.5 shrink-0 ${toneStyle.icon}`} />
                  )}

                  <span className={`font-bold whitespace-nowrap ${toneStyle.headline}`}>
                    {syncBar.headline}
                  </span>

                  <span
                    aria-hidden="true"
                    className={`hidden sm:inline ${toneStyle.detail} opacity-60`}
                  >
                    ·
                  </span>

                  <span className={`truncate font-medium ${toneStyle.detail}`}>
                    {syncBar.detailLine}
                  </span>
                </div>

                {/* Right: Queue Counts, Type Summary, Percentage & Controls */}
                <div className="flex items-center gap-2 ml-auto shrink-0 font-mono tabular-nums">
                  {syncBar.queueBreakdown && (
                    <span className={`hidden md:inline text-[10px] ${toneStyle.detail}`}>
                      {syncBar.queueBreakdown}
                    </span>
                  )}

                  <span className={`font-semibold ${toneStyle.counts}`}>
                    {syncBar.countsLine}
                  </span>

                  <span className={`font-extrabold ${toneStyle.headline}`}>
                    {syncBar.percentage}%
                  </span>

                  {syncBar.showSyncNowButton && onDrainQueue && (
                    <button
                      type="button"
                      onClick={() => onDrainQueue()}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-sans font-bold border transition cursor-pointer ${toneStyle.actionBtn}`}
                    >
                      Sync Now
                    </button>
                  )}

                  {syncBar.showRetryButton && !syncBar.hasErrors && onDrainQueue && (
                    <button
                      type="button"
                      onClick={() => onDrainQueue()}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-sans font-bold border transition cursor-pointer ${toneStyle.actionBtn}`}
                    >
                      Retry Sync
                    </button>
                  )}

                  {syncBar.showDismissButton && onDismissSyncProgress && (
                    <button
                      type="button"
                      onClick={onDismissSyncProgress}
                      aria-label="Dismiss sync notification"
                      className={`p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer ${toneStyle.detail}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Determinate / Reconnecting Progress Track + Inline Failure Error Indicator & Retry */}
              <div className="flex items-center gap-2">
                <div
                  role="progressbar"
                  aria-label={syncBar.headline}
                  aria-valuemin={0}
                  aria-valuemax={Math.max(1, syncBar.totalQueued)}
                  aria-valuenow={syncBar.processedCount}
                  className={`flex-1 min-w-0 h-1.5 rounded-full overflow-hidden ${toneStyle.track}`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ease-out ${toneStyle.fill} ${
                      syncBar.showIndeterminate ? 'animate-pulse' : ''
                    }`}
                    style={{
                      width: `${syncBar.showIndeterminate ? Math.max(25, syncBar.percentage) : syncBar.percentage}%`,
                    }}
                  />
                </div>

                {syncBar.hasErrors && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      id="btn-sync-error-indicator"
                      type="button"
                      onClick={() => setIsFailurePanelOpen((prev) => !prev)}
                      aria-expanded={isFailurePanelOpen}
                      aria-controls="sync-failure-diagnostics-panel"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-100/90 dark:bg-rose-900/70 text-rose-800 dark:text-rose-100 border border-rose-300 dark:border-rose-700 hover:bg-rose-200/80 dark:hover:bg-rose-800/80 transition cursor-pointer font-mono tabular-nums"
                      title="Inspect sync failure reasons, troubleshooting advice, and retry individual transactions"
                    >
                      <AlertTriangle className="w-3 h-3 shrink-0 text-rose-600 dark:text-rose-400" />
                      <span>{syncBar.errorIndicatorLabel}</span>
                      {isFailurePanelOpen ? (
                        <ChevronUp className="w-3 h-3 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3 h-3 shrink-0" />
                      )}
                    </button>

                    {onDrainQueue && (
                      <button
                        id="btn-sync-inline-retry"
                        type="button"
                        disabled={!currentUser || isSpinning}
                        onClick={() => {
                          void onDrainQueue();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-white/95 dark:bg-rose-950/80 text-rose-800 dark:text-rose-100 border border-rose-300 dark:border-rose-700 hover:bg-rose-50 dark:hover:bg-rose-900/70 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                        title={
                          currentUser
                            ? 'Retry syncing queued transactions'
                            : 'Sign in first before retrying sync'
                        }
                      >
                        <RotateCcw className={`w-2.5 h-2.5 ${isSpinning ? 'animate-spin' : ''}`} />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Expandable Sync Failure Feedback, Guidance & Specific Transaction Retry Panel */}
              <AnimatePresence initial={false}>
                {syncBar.hasErrors && isFailurePanelOpen && syncBar.failureDiagnostic && (
                  <motion.div
                    id="sync-failure-diagnostics-panel"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className="overflow-hidden pt-1"
                  >
                    <div className="rounded-xl border border-rose-200/90 dark:border-rose-800/70 bg-white/95 dark:bg-slate-900/90 p-2.5 sm:p-3 space-y-2 shadow-xs">
                      {/* Summary Reason & Tailored Advice */}
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-2.5">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-rose-800 dark:text-rose-200">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                              <span>{syncBar.failureDiagnostic.reasonTitle}</span>
                            </span>
                            {typeof syncBar.failureDiagnostic.statusCode === 'number' &&
                              syncBar.failureDiagnostic.statusCode > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-200 font-mono text-[10px] font-bold">
                                  HTTP {syncBar.failureDiagnostic.statusCode}
                                </span>
                              )}
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-semibold">
                              {syncBar.failureDiagnostic.relatedProcess}
                            </span>
                          </div>

                          <p className="text-[11px] text-rose-900/90 dark:text-rose-200/90 leading-snug">
                            {syncBar.failureDiagnostic.reasonSummary}
                          </p>

                          <div className="flex items-start gap-1.5 rounded-lg bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 px-2.5 py-1.5 text-[11px] text-amber-950 dark:text-amber-100">
                            <Lightbulb className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <div className="leading-snug">
                              <span className="font-bold">What to do: </span>
                              <span>{syncBar.failureDiagnostic.advice}</span>
                            </div>
                          </div>
                        </div>

                        {/* Contextual System Actions */}
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {syncBar.failureDiagnostic.suggestedAction === 'LOGIN' && onOpenLogin && (
                            <button
                              type="button"
                              onClick={onOpenLogin}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold shadow-2xs transition cursor-pointer"
                            >
                              <LogIn className="w-3 h-3" />
                              <span>{syncBar.failureDiagnostic.suggestedActionLabel}</span>
                            </button>
                          )}

                          {syncBar.failureDiagnostic.suggestedAction === 'REFRESH' && onRefreshData && (
                            <button
                              type="button"
                              disabled={isRefreshing}
                              onClick={() => onRefreshData()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                            >
                              <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
                              <span>{syncBar.failureDiagnostic.suggestedActionLabel}</span>
                            </button>
                          )}

                          {onDrainQueue && (
                            <button
                              type="button"
                              disabled={!currentUser || isSpinning}
                              onClick={() => {
                                void onDrainQueue();
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold shadow-2xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              <RotateCcw className={`w-3 h-3 ${isSpinning ? 'animate-spin' : ''}`} />
                              <span>
                                {failedMutations.length > 1
                                  ? `Retry All (${failedMutations.length})`
                                  : 'Retry Sync'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setIsFailurePanelOpen(false)}
                            aria-label="Collapse sync error details"
                            className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Specific Failed Transactions List for Selective Re-Processing */}
                      {failedMutations.length > 0 && (
                        <div className="border-t border-rose-200/70 dark:border-rose-900/60 pt-2 space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                            <span>
                              Failed Transactions ({failedMutations.length}) — Retry Individually
                            </span>
                            <span className="font-normal normal-case text-slate-500 dark:text-slate-400 hidden sm:inline">
                              Re-processing merges cleanly against the latest server revision
                            </span>
                          </div>

                          <div className="max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
                            {failedMutations.map((mut) => {
                              const itemDiag = diagnoseSyncFailure({
                                errorMessage: mut.errorMessage || syncProgress.errorMessage,
                                errorStatus: mut.lastErrorStatus ?? syncProgress.errorStatus,
                                mutationType: mut.type,
                                isAuthenticated: Boolean(currentUser),
                                currentUserId: currentUser?.IssuerID,
                              });
                              const isItemRetrying =
                                retryingMutationId === mut.id || mut.status === 'SYNCING';

                              return (
                                <div
                                  key={mut.id}
                                  data-failed-mutation-id={mut.id}
                                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/50 dark:bg-rose-950/30 px-2.5 py-2"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                      <span className="font-bold text-slate-900 dark:text-white">
                                        {describeOfflineMutation(mut)}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-white/90 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[9px] font-semibold text-slate-600 dark:text-slate-300">
                                        {mut.type}
                                      </span>
                                      {mut.retryCount > 0 && (
                                        <span className="font-mono tabular-nums text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                                          Attempt #{mut.retryCount}
                                        </span>
                                      )}
                                      {mut.isoTimestamp && (
                                        <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                                          {mut.isoTimestamp.replace('T', ' ').slice(0, 19)}
                                        </span>
                                      )}
                                    </div>

                                    <div className="text-[10px] text-rose-800 dark:text-rose-200">
                                      <span className="font-semibold">Reason: </span>
                                      <span>{mut.errorMessage || itemDiag.reasonSummary}</span>
                                    </div>

                                    <div className="text-[10px] text-slate-700 dark:text-slate-300">
                                      <span className="font-semibold text-amber-700 dark:text-amber-300">
                                        Advice ({itemDiag.relatedProcess}):{' '}
                                      </span>
                                      <span>{itemDiag.advice}</span>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={!currentUser || isItemRetrying || isSpinning}
                                      onClick={() => {
                                        void handleRetrySingleMutation(mut.id);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                      title={`Re-process ${describeOfflineMutation(mut)}`}
                                    >
                                      <RotateCcw
                                        className={`w-3 h-3 ${isItemRetrying ? 'animate-spin' : ''}`}
                                      />
                                      <span>{isItemRetrying ? 'Retrying…' : 'Retry'}</span>
                                    </button>

                                    {onDiscardFailedMutation && (
                                      <button
                                        type="button"
                                        disabled={isItemRetrying || isSpinning}
                                        onClick={() => {
                                          void onDiscardFailedMutation(mut.id);
                                        }}
                                        aria-label={`Discard failed transaction ${describeOfflineMutation(mut)}`}
                                        title="Remove failed item from local sync queue"
                                        className="p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition cursor-pointer disabled:opacity-50"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};
