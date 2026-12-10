import React, { useEffect, useMemo, useState } from 'react';
import {
  Shield,
  Lock,
  Crown,
  UserPlus,
  Edit2,
  Trash2,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Users,
  Search,
  RotateCcw,
  Check,
  Ban,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { AdminUser, SystemPermissionKey, UserPermissions } from '../../types';
import { DraggableResizableModal } from '../common/DraggableResizableModal';
import { DesktopWindowTitleBar } from '../common/DesktopWindowTitleBar';
import {
  PERMISSION_DEFINITIONS,
  countAllowedPermissions,
  createAllPermissions,
  getDefaultPermissionsForRole,
  resolveUserPermissions,
} from '../../utils/userPermissions';

interface UserManagementModalProps {
  currentUser: AdminUser | null;
  admins: AdminUser[];
  initialSelectedUserId?: string | null;
  onAddAdmin?: (admin: AdminUser, password: string) => Promise<void>;
  onUpdateAdmin?: (admin: AdminUser) => Promise<void>;
  onResetPassword?: (issuerId: string, password: string) => Promise<void>;
  onDeleteAdmin?: (issuerId: string) => void;
  onClose: () => void;
}

const PERMISSION_GROUPS: readonly (
  | 'Stock Master'
  | 'Transactions & Audit'
  | 'Administration & Vault'
)[] = ['Stock Master', 'Transactions & Audit', 'Administration & Vault'];

export const UserManagementModal: React.FC<UserManagementModalProps> = ({
  currentUser,
  admins,
  initialSelectedUserId = null,
  onAddAdmin,
  onUpdateAdmin,
  onResetPassword,
  onDeleteAdmin,
  onClose,
}) => {
  const isSuperiorAdmin = currentUser?.IssuerID === 'ADM001';

  const [editingId, setEditingId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formData, setFormData] = useState<AdminUser>({
    IssuerID: '',
    IssuerName: '',
    Email: '',
    Role: 'Procurement Assistant',
    Active: true,
  });
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savingPermissionUserId, setSavingPermissionUserId] = useState<string | null>(null);
  const [pendingDeactivateAdmin, setPendingDeactivateAdmin] = useState<AdminUser | null>(null);
  const [isSendingResetEmail, setIsSendingResetEmail] = useState(false);

  const [formError, setFormError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [userSearch, setUserSearch] = useState('');

  const [selectedUserId, setSelectedUserId] = useState<string | null>(() => {
    if (initialSelectedUserId && admins.some((a) => a.IssuerID === initialSelectedUserId)) {
      return initialSelectedUserId;
    }
    const firstNonAdmin = admins.find((a) => a.IssuerID !== 'ADM001');
    return firstNonAdmin?.IssuerID || admins[0]?.IssuerID || null;
  });

  useEffect(() => {
    if (initialSelectedUserId && admins.some((a) => a.IssuerID === initialSelectedUserId)) {
      setSelectedUserId(initialSelectedUserId);
      return;
    }
    if (!selectedUserId || !admins.some((a) => a.IssuerID === selectedUserId)) {
      const firstNonAdmin = admins.find((a) => a.IssuerID !== 'ADM001');
      setSelectedUserId(firstNonAdmin?.IssuerID || admins[0]?.IssuerID || null);
    }
  }, [initialSelectedUserId, admins, selectedUserId]);

  const filteredAdmins = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return admins;
    return admins.filter(
      (adm) =>
        adm.IssuerID.toLowerCase().includes(q) ||
        adm.IssuerName.toLowerCase().includes(q) ||
        adm.Role.toLowerCase().includes(q)
    );
  }, [admins, userSearch]);

  const selectedAdmin = useMemo(
    () => admins.find((a) => a.IssuerID === selectedUserId) || null,
    [admins, selectedUserId]
  );

  const selectedPermissions = useMemo(
    () => resolveUserPermissions(selectedAdmin),
    [selectedAdmin]
  );

  if (!isSuperiorAdmin) {
    return (
      <DraggableResizableModal
        onClose={onClose}
        modalId="user-management-access-denied"
        defaultWidthRatio={0.7}
        defaultHeightRatio={0.94}
        minWidth={420}
        minHeight={360}
        showControls={false}
        title="User Accounts — Access Restricted"
        className="bg-slate-900 rounded-xl shadow-2xl border-2 border-rose-600/80 overflow-hidden flex flex-col"
      >
        <DesktopWindowTitleBar
          accentTone="amber"
          folderLabel="User Accounts"
          folderTooltip="User Management & Permissions"
          windowTitle="Security Restriction — Superior Admin Only"
          headerIcon={<Lock className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />}
          onClose={onClose}
          closeTitle="Close User Accounts"
          closeAriaLabel="Close User Accounts"
        />

        <div className="p-8 space-y-5 text-center flex-1 min-h-0 overflow-y-auto flex flex-col items-center justify-center">
          <div className="w-16 h-16 rounded-full bg-rose-950/80 border-2 border-rose-500/50 flex items-center justify-center text-rose-400 shadow-lg">
            <AlertTriangle className="w-9 h-9" />
          </div>

          <div className="space-y-2 max-w-md">
            <h3 className="text-base font-bold text-white">Insufficient Admin Authorization</h3>
            <p className="text-xs text-rose-200 leading-relaxed font-mono bg-rose-950/60 p-3.5 rounded-xl border border-rose-800 text-left">
              Access Denied: Only Rachel Pickard (Procurement Manager / Superior Admin ADM001) can manage User Accounts and assign or restrict system permissions.
            </p>
          </div>

          <div className="text-xs text-slate-400">
            Signed in as:{' '}
            <strong className="text-slate-200">{currentUser ? currentUser.IssuerName : 'Guest'}</strong> (
            {currentUser ? currentUser.Role : 'Read-Only'})
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer whitespace-nowrap"
          >
            Acknowledge &amp; Close
          </button>
        </div>
      </DraggableResizableModal>
    );
  }

  const handleStartEdit = (admin: AdminUser) => {
    setShowCreateForm(true);
    setEditingId(admin.IssuerID);
    setSelectedUserId(admin.IssuerID);
    setFormData({
      ...admin,
      Email: admin.Email || `${admin.IssuerID.toLowerCase()}@paramountexports.local`,
      Permissions: resolveUserPermissions(admin),
    });
    setPassword('');
    setFormError('');
    setSuccessMsg('');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setShowCreateForm(false);
    setFormData({
      IssuerID: '',
      IssuerName: '',
      Email: '',
      Role: 'Procurement Assistant',
      Active: true,
    });
    setPassword('');
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSuccessMsg('');

    const cleanId = formData.IssuerID.trim().toUpperCase();
    const cleanName = formData.IssuerName.trim();
    const cleanEmail = (formData.Email || `${cleanId.toLowerCase()}@paramountexports.local`).trim().toLowerCase();

    if (!cleanId || !cleanName || (!editingId && password.length < 12)) {
      setFormError(
        editingId
          ? 'Please enter Work ID and Full Name.'
          : 'Enter Work ID, Full Name, and an initial password of at least 12 characters.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingId) {
        const existing = admins.find((a) => a.IssuerID === editingId);
        const updatedPayload: AdminUser = {
          ...formData,
          IssuerID: editingId,
          IssuerName: cleanName,
          Email: cleanEmail,
          Permissions: existing ? resolveUserPermissions(existing) : resolveUserPermissions(formData),
        };
        await onUpdateAdmin?.(updatedPayload);
        setSuccessMsg(`User '${cleanName}' updated successfully.`);
        setSelectedUserId(editingId);
        setEditingId(null);
        setShowCreateForm(false);
      } else {
        if (admins.some((a) => a.IssuerID.toLowerCase() === cleanId.toLowerCase())) {
          setFormError(`Work ID '${cleanId}' already exists.`);
          return;
        }
        const defaultPerms = getDefaultPermissionsForRole(formData.Role, cleanId);
        await onAddAdmin?.(
          {
            ...formData,
            IssuerID: cleanId,
            IssuerName: cleanName,
            Email: cleanEmail,
            Permissions: defaultPerms,
          },
          password
        );
        setSuccessMsg(
          `Created account '${cleanName}' (${cleanId}). Click permissions on the right to customize access.`
        );
        setSelectedUserId(cleanId);
        setShowCreateForm(false);
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Could not save user account.');
      return;
    } finally {
      setIsSubmitting(false);
    }

    setFormData({
      IssuerID: '',
      IssuerName: '',
      Email: '',
      Role: 'Procurement Assistant',
      Active: true,
    });
    setPassword('');
  };

  const handleToggleActive = async (admin: AdminUser) => {
    setFormError('');
    setSuccessMsg('');
    if (admin.IssuerID === 'ADM001') {
      setFormError('Rachel Pickard (Superior Admin ADM001) cannot be deactivated.');
      return;
    }
    if (!onUpdateAdmin) return;
    try {
      await onUpdateAdmin({
        ...admin,
        Active: !admin.Active,
        Permissions: resolveUserPermissions(admin),
      });
      setSuccessMsg(
        `Account '${admin.IssuerName}' (${admin.IssuerID}) is now ${!admin.Active ? 'Active' : 'Blocked'}.`
      );
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Failed to update account status.');
    }
  };

  const handleDelete = (admin: AdminUser) => {
    setFormError('');
    setSuccessMsg('');
    if (admin.IssuerID === 'ADM001') {
      setFormError('Rachel Pickard (Superior Admin ADM001) cannot be deactivated.');
      return;
    }
    setPendingDeactivateAdmin(admin);
  };

  const handleConfirmDeactivate = async () => {
    if (!pendingDeactivateAdmin) return;
    const target = pendingDeactivateAdmin;
    setPendingDeactivateAdmin(null);
    try {
      await Promise.resolve(onDeleteAdmin?.(target.IssuerID));
      setSuccessMsg(`Deactivated account '${target.IssuerName}' (${target.IssuerID}). User audit logs remain preserved.`);
      if (selectedUserId === target.IssuerID) {
        setSelectedUserId('ADM001');
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Failed to deactivate user account.');
    }
  };

  const handleSendPasswordResetEmail = async (issuerId: string) => {
    if (!onResetPassword) return;
    setFormError('');
    setSuccessMsg('');
    setIsSendingResetEmail(true);
    try {
      await onResetPassword(issuerId, '');
      setSuccessMsg(`Sent Firebase Password Reset Email for user ${issuerId}.`);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Failed to send password reset email.');
    } finally {
      setIsSendingResetEmail(false);
    }
  };

  const applyPermissionsUpdate = async (
    targetUser: AdminUser,
    nextPermissions: UserPermissions,
    feedbackLabel: string
  ) => {
    if (targetUser.IssuerID === 'ADM001') {
      setFormError('Superior Admin (ADM001) always retains full unrestricted permissions.');
      return;
    }
    if (!onUpdateAdmin) return;
    setFormError('');
    setSavingPermissionUserId(targetUser.IssuerID);
    try {
      await onUpdateAdmin({
        ...targetUser,
        Permissions: nextPermissions,
      });
      setSuccessMsg(feedbackLabel);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Failed to update user permissions.');
    } finally {
      setSavingPermissionUserId(null);
    }
  };

  const handleToggleSinglePermission = async (
    targetUser: AdminUser,
    key: SystemPermissionKey,
    nextAllowed: boolean
  ) => {
    const currentResolved = resolveUserPermissions(targetUser);
    const updated: UserPermissions = {
      ...currentResolved,
      [key]: nextAllowed,
    };
    const def = PERMISSION_DEFINITIONS.find((d) => d.key === key);
    await applyPermissionsUpdate(
      targetUser,
      updated,
      `${nextAllowed ? 'Allowed' : 'Restricted'} "${def?.label || key}" for ${targetUser.IssuerName} (${targetUser.IssuerID}).`
    );
  };

  const selectedIsSuperior = selectedAdmin?.IssuerID === 'ADM001';
  const selectedCounts = countAllowedPermissions(selectedAdmin);
  const isSavingSelected = Boolean(
    selectedAdmin && savingPermissionUserId === selectedAdmin.IssuerID
  );

  return (
    <DraggableResizableModal
      isOpen={true}
      onClose={onClose}
      modalId="user-management-modal"
      zIndex="z-50"
      defaultWidthRatio={0.7}
      defaultHeightRatio={0.94}
      minWidth={520}
      minHeight={420}
      showControls={false}
      closeOnEsc={true}
      title="User Accounts & System Permissions"
      minimizedLabel="User Accounts & Permissions"
      aria-label="User Accounts & System Permissions"
      className="bg-slate-50 dark:bg-slate-950 rounded-xl shadow-2xl border-2 border-emerald-600/80 overflow-hidden flex flex-col"
    >
      {/* Desktop Window Title Bar */}
      <DesktopWindowTitleBar
        accentTone="emerald"
        folderLabel="User Accounts"
        folderTooltip="Paramount Exports User Accounts & System Permissions"
        windowTitle="User Accounts — Assign & Restrict Permissions"
        headerIcon={<Users className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />}
        onClose={onClose}
        closeTitle="Close User Accounts"
        closeAriaLabel="Close User Accounts"
      />

      {/* Compact Superior Admin Bar */}
      <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white px-5 py-3 border-b border-emerald-800/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-white truncate">
              Registered User Accounts &amp; Permission Controls
            </h2>
            <p className="text-[11px] text-emerald-200/85 truncate">
              Select any registered user account to allow or restrict system actions.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            id="btn-toggle-create-user-form"
            onClick={() => {
              if (showCreateForm && editingId) {
                handleCancelEdit();
              } else {
                setShowCreateForm((prev) => !prev);
                setEditingId(null);
                setFormError('');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs transition cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5 shrink-0" />
            <span>{showCreateForm && !editingId ? 'Hide New User Form' : 'New User Account'}</span>
          </button>
        </div>
      </div>

      {/* Main @container Workspace */}
      <div className="@container flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
        {formError && (
          <div
            role="alert"
            className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-xl text-xs flex items-center gap-2 font-medium"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{formError}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-xl text-xs flex items-center gap-2 font-medium"
          >
            <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        {pendingDeactivateAdmin && (
          <div
            role="alertdialog"
            aria-label="Confirm Account Deactivation"
            className="p-3.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 font-medium">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>
                Deactivate account <strong>{pendingDeactivateAdmin.IssuerName}</strong> ({pendingDeactivateAdmin.IssuerID})? Firestore user records are preserved for audit compliance.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingDeactivateAdmin(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeactivate}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
              >
                Confirm Deactivate
              </button>
            </div>
          </div>
        )}

        {/* Create / Edit Credentials Drawer */}
        {showCreateForm && (
          <form
            onSubmit={handleSubmit}
            className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>{editingId ? `Edit User Account: ${editingId}` : 'Create New Registered User Account'}</span>
              </h4>
              <button
                type="button"
                onClick={handleCancelEdit}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 @[640px]:grid-cols-2 @[880px]:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Work ID (IssuerID)
                </label>
                <input
                  type="text"
                  value={formData.IssuerID}
                  onChange={(e) => setFormData({ ...formData, IssuerID: e.target.value })}
                  placeholder="e.g. STAFF02"
                  disabled={Boolean(editingId)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={formData.IssuerName}
                  onChange={(e) => setFormData({ ...formData, IssuerName: e.target.value })}
                  placeholder="e.g. Jane Moyo"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Email (Firebase Auth)
                </label>
                <input
                  type="email"
                  value={formData.Email || ''}
                  onChange={(e) => setFormData({ ...formData, Email: e.target.value })}
                  placeholder="jane@paramountexports.com"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Assigned Role
                </label>
                <select
                  value={formData.Role}
                  onChange={(e) => setFormData({ ...formData, Role: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="Procurement Manager">Procurement Manager</option>
                  <option value="Procurement Supervisor">Procurement Supervisor</option>
                  <option value="Procurement Assistant">Procurement Assistant</option>
                  <option value="Administrator">Administrator</option>
                  <option value="Master Inventory Controller">Master Inventory Controller</option>
                  <option value="Inventory Controller">Inventory Controller</option>
                  <option value="Staff">Staff</option>
                </select>
              </div>

              {editingId ? (
                <div className="flex flex-col justify-end">
                  <button
                    type="button"
                    disabled={isSendingResetEmail || !onResetPassword}
                    onClick={() => void handleSendPasswordResetEmail(editingId)}
                    className="w-full px-3 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition cursor-pointer whitespace-nowrap"
                  >
                    {isSendingResetEmail ? 'Sending Reset...' : 'Send Password Reset Email'}
                  </button>
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Initial Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 12 characters"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex items-center space-x-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formData.Active}
                  disabled={editingId === 'ADM001'}
                  onChange={(e) => setFormData({ ...formData, Active: e.target.checked })}
                  className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span>Account Active Status</span>
              </label>

              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-sm transition disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {isSubmitting ? 'Saving...' : editingId ? 'Save Account Changes' : 'Create Account'}
              </button>
            </div>
          </form>
        )}

        {/* Two-Column Split: Registered User Accounts (Left) & Interactive System Permissions (Right) */}
        <div className="grid grid-cols-1 @[760px]:grid-cols-[0.95fr_1.25fr] gap-4 items-start">
          {/* Left Column: Registered User Directory */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden flex flex-col">
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-slate-50/70 dark:bg-slate-900/80">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Registered Users ({admins.length})</span>
                </h3>
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  Click a user to configure
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  id="user-directory-search-input"
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search by Work ID, name, or role..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
              {filteredAdmins.map((adm) => {
                const isSuperior = adm.IssuerID === 'ADM001';
                const isSelected = selectedAdmin?.IssuerID === adm.IssuerID;
                const counts = countAllowedPermissions(adm);

                return (
                  <div
                    key={adm.IssuerID}
                    id={`user-account-row-${adm.IssuerID}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedUserId(adm.IssuerID)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedUserId(adm.IssuerID);
                      }
                    }}
                    className={`w-full text-left p-3 transition cursor-pointer flex items-center justify-between gap-2.5 ${
                      isSelected
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/50 ring-1 ring-inset ring-emerald-500/50'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                          {adm.IssuerID}
                        </span>
                        <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {adm.IssuerName}
                        </span>
                        {isSuperior && (
                          <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-label="Superior Admin" />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="truncate">{adm.Role}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                          {counts.allowed}/{counts.total} allowed
                        </span>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleActive(adm)}
                        title={
                          isSuperior
                            ? 'Superior Admin cannot be deactivated'
                            : adm.Active
                            ? 'Click to block account'
                            : 'Click to activate account'
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer whitespace-nowrap ${
                          adm.Active
                            ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                            : 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                        }`}
                      >
                        {adm.Active ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                        <span>{adm.Active ? 'Active' : 'Blocked'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStartEdit(adm)}
                        className="p-1.5 text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                        title={`Edit ${adm.IssuerName} details or password`}
                        aria-label={`Edit ${adm.IssuerName}`}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      {!isSuperior && (
                        <button
                          type="button"
                          onClick={() => handleDelete(adm)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                          title={`Deactivate ${adm.IssuerName}`}
                          aria-label={`Deactivate ${adm.IssuerName}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {filteredAdmins.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No registered user accounts matched &ldquo;{userSearch}&rdquo;.
                </div>
              )}
            </div>
          </section>

          {/* Right Column: Interactive System Permissions Editor */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden flex flex-col">
            {selectedAdmin ? (
              <>
                {/* Selected Account Header & Batch Actions */}
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {selectedAdmin.IssuerName}
                        </h3>
                        <span className="font-mono text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          ({selectedAdmin.IssuerID})
                        </span>
                        {isSavingSelected && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Role: <strong className="text-slate-700 dark:text-slate-200">{selectedAdmin.Role}</strong> ·{' '}
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {selectedCounts.allowed} of {selectedCounts.total} permissions allowed
                        </span>
                      </p>
                    </div>

                    {!selectedIsSuperior && (
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          id="btn-allow-all-permissions"
                          disabled={isSavingSelected}
                          onClick={() =>
                            applyPermissionsUpdate(
                              selectedAdmin,
                              createAllPermissions(true),
                              `Allowed all system permissions for ${selectedAdmin.IssuerName} (${selectedAdmin.IssuerID}).`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-3 h-3" />
                          <span>Allow All</span>
                        </button>

                        <button
                          type="button"
                          id="btn-restrict-all-permissions"
                          disabled={isSavingSelected}
                          onClick={() =>
                            applyPermissionsUpdate(
                              selectedAdmin,
                              createAllPermissions(false),
                              `Restricted all mutable permissions for ${selectedAdmin.IssuerName} (${selectedAdmin.IssuerID}).`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <Ban className="w-3 h-3" />
                          <span>Restrict All</span>
                        </button>

                        <button
                          type="button"
                          id="btn-reset-default-permissions"
                          disabled={isSavingSelected}
                          onClick={() =>
                            applyPermissionsUpdate(
                              selectedAdmin,
                              getDefaultPermissionsForRole(selectedAdmin.Role, selectedAdmin.IssuerID),
                              `Reset permissions to '${selectedAdmin.Role}' defaults for ${selectedAdmin.IssuerName}.`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-semibold transition disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Role Defaults</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {selectedIsSuperior && (
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800/80 text-amber-900 dark:text-amber-200 text-xs flex items-center gap-2">
                      <Crown className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>
                        <strong>ADM001 Protected:</strong> Superior Admin always holds full permissions across all workflows and cannot be restricted. Select another user on the left to customize their permissions.
                      </span>
                    </div>
                  )}
                </div>

                {/* Permission Groups */}
                <div className="p-4 space-y-5 max-h-[480px] overflow-y-auto">
                  {PERMISSION_GROUPS.map((groupName) => {
                    const defs = PERMISSION_DEFINITIONS.filter((d) => d.group === groupName);
                    return (
                      <div key={groupName} className="space-y-2">
                        <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                          <Shield className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>{groupName}</span>
                        </div>

                        <div className="space-y-2">
                          {defs.map((def) => {
                            const isAllowed = selectedPermissions[def.key];
                            const isDisabled = selectedIsSuperior || isSavingSelected;

                            return (
                              <div
                                key={def.key}
                                id={`permission-row-${selectedAdmin.IssuerID}-${def.key}`}
                                className={`p-3 rounded-xl border transition flex items-center justify-between gap-3 ${
                                  isAllowed
                                    ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/70'
                                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                                      {def.label}
                                    </span>
                                    <span
                                      className={`text-[10px] font-mono font-bold ${
                                        isAllowed
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : 'text-rose-600 dark:text-rose-400'
                                      }`}
                                    >
                                      {isAllowed ? 'Allowed' : 'Restricted'}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                    {def.description}
                                  </p>
                                </div>

                                {/* Explicit Clickable Allow / Restrict Controls */}
                                <div className="inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 shrink-0">
                                  <button
                                    type="button"
                                    id={`perm-allow-${selectedAdmin.IssuerID}-${def.key}`}
                                    disabled={isDisabled}
                                    onClick={() => handleToggleSinglePermission(selectedAdmin, def.key, true)}
                                    aria-pressed={isAllowed}
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer disabled:cursor-not-allowed whitespace-nowrap ${
                                      isAllowed
                                        ? 'bg-emerald-600 text-white shadow-2xs'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                  >
                                    Allow
                                  </button>
                                  <button
                                    type="button"
                                    id={`perm-restrict-${selectedAdmin.IssuerID}-${def.key}`}
                                    disabled={isDisabled}
                                    onClick={() => handleToggleSinglePermission(selectedAdmin, def.key, false)}
                                    aria-pressed={!isAllowed}
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer disabled:cursor-not-allowed whitespace-nowrap ${
                                      !isAllowed
                                        ? 'bg-rose-600 text-white shadow-2xs'
                                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                    }`}
                                  >
                                    Restrict
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Select a registered user account from the list to assign or restrict permissions.
              </div>
            )}
          </section>
        </div>
      </div>
    </DraggableResizableModal>
  );
};
