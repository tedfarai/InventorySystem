import React, { useState } from 'react';
import {
  User,
  KeyRound,
  CheckCircle2,
  Lock,
  Eye,
  EyeOff,
  Crown,
  AlertTriangle,
  BadgeCheck,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { AdminUser } from '../../types';
import { DraggableResizableModal } from '../common/DraggableResizableModal';
import { DesktopWindowTitleBar } from '../common/DesktopWindowTitleBar';
import {
  PERMISSION_DEFINITIONS,
  countAllowedPermissions,
  resolveUserPermissions,
} from '../../utils/userPermissions';

interface AccountDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AdminUser | null;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onShowToast: (title: string, type: 'success' | 'error' | 'info') => void;
}

export const AccountDetailsModal: React.FC<AccountDetailsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onChangePassword,
  onShowToast,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  if (!isOpen || !currentUser) return null;

  const isSuperiorAdmin = currentUser.IssuerID === 'ADM001';
  const resolvedPermissions = resolveUserPermissions(currentUser);
  const permissionCounts = countAllowedPermissions(currentUser);

  const getInitials = (name?: string) => {
    if (!name) return 'PE';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const trimmedCurrent = currentPassword.trim();
    const trimmedNew = newPassword.trim();
    const trimmedConfirm = confirmPassword.trim();

    if (!trimmedCurrent) {
      setErrorMsg('Please enter your current password.');
      return;
    }

    if (!trimmedNew || trimmedNew.length < 12) {
      setErrorMsg('New password must be at least 12 characters long.');
      return;
    }

    if (trimmedNew === trimmedCurrent) {
      setErrorMsg('New password cannot be identical to your current password.');
      return;
    }

    if (trimmedNew !== trimmedConfirm) {
      setErrorMsg('New passwords do not match. Please re-type.');
      return;
    }

    try {
      setIsSubmitting(true);
      await onChangePassword(trimmedCurrent, trimmedNew);
      setSuccessMsg('Account password changed successfully.');
      onShowToast('Account Password Updated', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        setSuccessMsg('');
      }, 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update account password.';
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <DraggableResizableModal
      isOpen={isOpen}
      onClose={onClose}
      modalId="account-details-modal"
      zIndex="z-50"
      defaultWidthRatio={0.7}
      defaultHeightRatio={0.94}
      minWidth={440}
      minHeight={380}
      showControls={false}
      closeOnEsc={true}
      title="User Account & Profile"
      minimizedLabel={`User Profile — ${currentUser.IssuerName}`}
      aria-label="User Account & Profile"
      className="bg-slate-50 dark:bg-slate-950 rounded-xl shadow-2xl border-2 border-emerald-600/80 overflow-hidden flex flex-col"
    >
      {/* Desktop Title Bar with Folder Icon/Name (Left) & Window Controls (Far Top-Right) */}
      <DesktopWindowTitleBar
        accentTone="emerald"
        folderLabel="User Profile"
        folderTooltip="Paramount Exports User Account & Security Profile"
        windowTitle="User Account & Profile"
        headerIcon={<User className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />}
        onClose={onClose}
        closeTitle="Close User Account & Profile"
        closeAriaLabel="Close User Account & Profile"
      />

      {/* Compact Identity Sub-Header */}
      <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-slate-900 text-white px-5 py-3.5 border-b border-emerald-700/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center font-extrabold text-sm text-white shrink-0">
            {getInitials(currentUser.IssuerName)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-white truncate">
                {currentUser.IssuerName}
              </h2>
              {isSuperiorAdmin && (
                <Crown className="w-4 h-4 text-amber-300 shrink-0" aria-label="Superior Administrator" />
              )}
            </div>
            <div className="text-xs text-emerald-100/85 flex items-center gap-1.5 truncate">
              <span className="font-mono font-semibold">{currentUser.IssuerID}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{currentUser.Role || 'Authorized Staff'}</span>
              {isSuperiorAdmin && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-200 font-semibold whitespace-nowrap">Superior Admin</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200 shrink-0 whitespace-nowrap">
          <BadgeCheck className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
          <span>Active Account</span>
        </div>
      </div>

      {/* Scrollable Container-Responsive Form Workspace */}
      <div className="@container flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-5xl mx-auto grid grid-cols-1 @[720px]:grid-cols-[1.05fr_0.95fr] gap-5 items-start">
          {/* Section 1: Account Profile & Permissions */}
          <section className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Identity &amp; Access Profile
                </h3>
              </div>
              <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {currentUser.IssuerID}
              </span>
            </div>

            {/* Account Metadata Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Full Name
                </div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                  {currentUser.IssuerName}
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Assigned Role
                </div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                  {currentUser.Role || 'Staff'}
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Access Level
                </div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  {isSuperiorAdmin
                    ? 'Full Master Administrative Privilege'
                    : `${permissionCounts.allowed} of ${permissionCounts.total} System Permissions Allowed`}
                </div>
              </div>

              <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/70">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Database Storage
                </div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  Cloud Firestore &amp; Offline IndexedDB Cache
                </div>
              </div>
            </div>

            {/* Dynamic Assigned System Permissions */}
            <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Assigned System Permissions
                </span>
                <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {permissionCounts.allowed}/{permissionCounts.total} Allowed
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {PERMISSION_DEFINITIONS.map((def) => {
                  const isAllowed = resolvedPermissions[def.key];
                  return (
                    <div
                      key={def.key}
                      className={`flex items-center gap-2 p-2 rounded-lg border ${
                        isAllowed
                          ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-800/60 text-slate-800 dark:text-slate-200'
                          : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {isAllowed ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-rose-500/80 dark:text-rose-400/80 shrink-0" />
                      )}
                      <span className="truncate" title={def.description}>
                        {def.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Section 2: Change Account Password */}
          <section className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-4 shadow-xs">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Change Account Password
              </h3>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-xl text-xs flex items-center gap-2 font-medium"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-xl text-xs flex items-center gap-2 font-medium"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{successMsg}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-3.5">
              {/* Current Password */}
              <div>
                <label
                  htmlFor="account-current-password"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Current Password
                </label>
                <div className="relative">
                  <input
                    id="account-current-password"
                    type={showCurrentPass ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter existing password..."
                    className="w-full px-3.5 py-2.5 pl-10 pr-10 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPass(!showCurrentPass)}
                    aria-label={showCurrentPass ? 'Hide current password' : 'Show current password'}
                    className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showCurrentPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* New Password */}
              <div>
                <label
                  htmlFor="account-new-password"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="account-new-password"
                    type={showNewPass ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password (min 12 chars)..."
                    className="w-full px-3.5 py-2.5 pl-10 pr-10 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowNewPass(!showNewPass)}
                    aria-label={showNewPass ? 'Hide new password' : 'Show new password'}
                    className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Confirm New Password */}
              <div>
                <label
                  htmlFor="account-confirm-password"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    id="account-confirm-password"
                    type={showNewPass ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-type new password..."
                    className="w-full px-3.5 py-2.5 pl-10 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer whitespace-nowrap"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-400 text-white text-xs font-bold rounded-xl shadow-md transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                >
                  <KeyRound className="w-4 h-4 shrink-0" />
                  <span>{isSubmitting ? 'Updating...' : 'Update Password'}</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </DraggableResizableModal>
  );
};
