import React, { useState, useRef, useEffect } from 'react';
import {
  Lock,
  KeyRound,
  ShieldCheck,
  Crown,
  Search,
  Eye,
  EyeOff,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Shield,
  User,
  AlertTriangle,
  Download,
  Building2,
  Package,
  UserCheck,
  HelpCircle,
  RotateCcw,
  Layers,
} from 'lucide-react';
import { AdminUser } from '../../types';
import { ParamountLogo } from '../brand/ParamountLogo';
import { OfflineStatusBadge } from '../pwa/OfflineStatusBadge';

interface LandingLoginPageProps {
  admins: AdminUser[];
  needsInitialSetup?: boolean;
  onSuccess: (admin: AdminUser, password: string) => Promise<void> | void;
  onSetupInitialAdmin?: (params: { issuerName: string; role: string; password: string }) => Promise<void>;
  onRegisterAccount?: (params: {
    email: string;
    displayName: string;
    password: string;
    roleTitle?: string;
  }) => Promise<void>;
  isOffline?: boolean;
  onOpenInstallModal?: () => void;
  isInstallable?: boolean;
  embeddedInModal?: boolean;
}

export const LandingLoginPage: React.FC<LandingLoginPageProps> = ({
  admins = [],
  needsInitialSetup = false,
  onSuccess,
  onSetupInitialAdmin,
  onRegisterAccount,
  isOffline = false,
  onOpenInstallModal,
  isInstallable = false,
  embeddedInModal = false,
}) => {
  const [selectedAdmin, setSelectedAdmin] = useState<AdminUser | null>(null);
  const [directIssuerId, setDirectIssuerId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [showInstallBanner, setShowInstallBanner] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');

  // Firebase Email/Password account registration / initial Superior Admin bootstrap state
  const [registerEmail, setRegisterEmail] = useState('');
  const [setupName, setSetupName] = useState('Rachel Pickard');
  const [setupRole, setSetupRole] = useState('Procurement Manager');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');
  const [setupError, setSetupError] = useState('');

  const passwordInputRef = useRef<HTMLInputElement>(null);

  // Filter registered users based on search safely
  const safeAdmins = Array.isArray(admins) ? admins : [];
  const filteredAdmins = safeAdmins.filter((admin) => {
    if (!admin) return false;
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    const name = (admin.IssuerName || '').toLowerCase();
    const id = (admin.IssuerID || '').toLowerCase();
    const role = (admin.Role || '').toLowerCase();
    return name.includes(q) || id.includes(q) || role.includes(q);
  });

  const handleSelectUser = (admin: AdminUser) => {
    setSelectedAdmin(admin);
    setPassword('');
    setErrorMsg('');
    setTimeout(() => {
      passwordInputRef.current?.focus();
    }, 100);
  };

  const handleClearSelection = () => {
    setSelectedAdmin(null);
    setPassword('');
    setErrorMsg('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const rawIdentifier = directIssuerId.trim();
    const isEmailIdentifier = rawIdentifier.includes('@');
    const normalizedId = isEmailIdentifier ? rawIdentifier.toLowerCase() : rawIdentifier.toUpperCase();

    const targetAdmin: AdminUser | null = selectedAdmin
      ? selectedAdmin
      : !needsInitialSetup && rawIdentifier
      ? {
          Email: isEmailIdentifier ? normalizedId : undefined,
          IssuerID: isEmailIdentifier ? normalizedId.split('@')[0].toUpperCase() : normalizedId,
          IssuerName: rawIdentifier,
          Role: 'Staff',
          Active: true,
        }
      : null;

    if (!targetAdmin) {
      setErrorMsg(
        safeAdmins.length > 0
          ? 'Please select your user profile from the left side panel.'
          : 'Please enter your Email or Work ID.'
      );
      return;
    }

    const trimmedPass = password.trim();
    if (!trimmedPass) {
      setErrorMsg(`Please enter the password for ${targetAdmin.IssuerName || targetAdmin.IssuerID}.`);
      passwordInputRef.current?.focus();
      return;
    }

    if (!targetAdmin.Active) {
      setErrorMsg('This account is inactive. Contact the superior administrator.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSuccess(targetAdmin, trimmedPass);
      setAttempts(0);
    } catch (error) {
      const nextAttempts = attempts + 1;
      setAttempts(nextAttempts);
      setErrorMsg(error instanceof Error ? error.message : 'Sign-in failed.');
      setPassword('');
      passwordInputRef.current?.focus();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');
    if (!onSetupInitialAdmin && !onRegisterAccount) return;
    if (onRegisterAccount && !registerEmail.trim().includes('@')) {
      setSetupError('Please enter a valid email address.');
      return;
    }
    if (!setupName.trim()) {
      setSetupError('Please enter your full name.');
      return;
    }
    if (setupPassword.length < 12) {
      setSetupError('Password must be at least 12 characters long.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setSetupError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (onRegisterAccount) {
        await onRegisterAccount({
          email: registerEmail.trim().toLowerCase(),
          displayName: setupName.trim(),
          roleTitle: setupRole.trim() || 'Procurement Manager',
          password: setupPassword,
        });
      } else if (onSetupInitialAdmin) {
        await onSetupInitialAdmin({
          issuerName: setupName.trim(),
          role: setupRole.trim() || 'Procurement Manager',
          password: setupPassword,
        });
      }
    } catch (error) {
      setSetupError(error instanceof Error ? error.message : 'Account registration failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getInitials = (name?: string) => {
    if (!name || typeof name !== 'string') return 'PE';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  const getAvatarColor = (role: string = '', isSuperior: boolean = false) => {
    const r = (role || '').toLowerCase();
    if (isSuperior) return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40';
    if (r.includes('manager')) return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40';
    if (r.includes('supervisor')) return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40';
    if (r.includes('controller')) return 'bg-teal-500/15 text-teal-700 dark:text-teal-400 border-teal-500/40';
    return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-400/40';
  };

  return (
    <div
      className={`${
        embeddedInModal ? 'min-h-full flex-1' : 'min-h-screen'
      } flex flex-col bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.18),_transparent_28%),radial-gradient(circle_at_bottom_right,_rgba(22,101,52,0.16),_transparent_30%),linear-gradient(180deg,#030d0a_0%,#071a14_25%,#0a1512_100%)] text-slate-100 transition-colors duration-200`}
    >
      {/* Top Brand Header */}
      <header
        className={`${
          embeddedInModal ? 'relative' : 'sticky top-0 z-30'
        } border-b border-emerald-500/20 bg-[#071b15]/85 backdrop-blur-2xl shadow-[0_10px_40px_-18px_rgba(16,185,129,0.4)] shrink-0`}
      >
        <div
          className={`max-w-7xl mx-auto px-4 sm:px-6 ${
            embeddedInModal ? 'py-2.5' : 'h-18'
          } flex items-center justify-between gap-3`}
        >
          <div className="flex items-center space-x-3 min-w-0">
            <div
              className={`${
                embeddedInModal ? 'w-9 h-9 rounded-xl' : 'w-11 h-11 rounded-2xl'
              } bg-gradient-to-br from-emerald-400 via-emerald-500 to-green-700 flex items-center justify-center shadow-[0_10px_30px_rgba(16,185,129,0.35)] ring-1 ring-emerald-300/30 shrink-0`}
            >
              <Package className={embeddedInModal ? 'w-4 h-4 text-white' : 'w-5 h-5 text-white'} />
            </div>
            <div className="min-w-0">
              <h1
                className={`${
                  embeddedInModal ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
                } font-black tracking-[-0.04em] text-white leading-none truncate`}
              >
                Paramount Exports
              </h1>
              <p className="text-[10px] sm:text-[11px] text-emerald-200/80 font-semibold tracking-[0.16em] uppercase truncate">
                Stationery &amp; Cleaning Inventory
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2.5 shrink-0">
            <OfflineStatusBadge isOffline={isOffline} showStorageIndicator={!embeddedInModal} />
            {isInstallable && onOpenInstallModal && (
              <button
                id="btn-login-install-pwa"
                type="button"
                onClick={onOpenInstallModal}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-emerald-100 bg-emerald-500/12 border border-emerald-400/30 rounded-xl hover:bg-emerald-500/18 cursor-pointer transition whitespace-nowrap shadow-[0_0_0_1px_rgba(16,185,129,0.15)]"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>Install PWA</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* PWA In-App Install Floating Banner (Standalone view only) */}
      {!embeddedInModal && isInstallable && onOpenInstallModal && showInstallBanner && (
        <aside
          id="pwa-install-banner-login"
          className="pwa-install-banner fixed bottom-4 left-4 right-4 z-40 mx-auto flex max-w-2xl items-center gap-4 rounded-2xl p-4 shadow-2xl bg-white dark:bg-slate-900 border border-emerald-500/30"
          aria-live="polite"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <Download className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <strong className="block text-sm text-slate-900 dark:text-white">Install Paramount Stock</strong>
            <span className="block text-xs text-slate-600 dark:text-slate-300">
              Install app for full workspace features and reliable offline document access.
            </span>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              id="btn-login-install-now"
              type="button"
              onClick={onOpenInstallModal}
              className="min-h-11 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer whitespace-nowrap"
            >
              Install Now
            </button>
            <button
              id="btn-login-install-later"
              type="button"
              onClick={() => setShowInstallBanner(false)}
              className="min-h-11 rounded-xl bg-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200 cursor-pointer whitespace-nowrap"
            >
              Maybe Later
            </button>
          </div>
        </aside>
      )}

      {/* Main Content Area */}
      <main
        className={`flex-1 w-full ${
          embeddedInModal ? 'px-3.5 sm:px-5 py-4 sm:py-5' : 'px-4 sm:px-6 lg:px-8 py-6 sm:py-10'
        } flex flex-col justify-center`}
      >
        <div className={`w-full max-w-6xl mx-auto ${embeddedInModal ? 'space-y-4' : 'space-y-7'}`}>
          {/* Welcome Banner / Introductory Section */}
          <div className="text-center max-w-4xl mx-auto">
            <h2
              className={`${
                embeddedInModal
                  ? 'text-xl sm:text-2xl lg:text-3xl tracking-[-0.03em]'
                  : 'text-3xl sm:text-4xl lg:text-6xl tracking-[-0.06em]'
              } font-black text-white text-balance`}
            >
              Paramount Exports Stationery &amp; Cleaning Items Inventory
            </h2>
          </div>

          {/* SPLIT 2-COLUMN MODERN LOGIN CONTAINER WITH VERTICAL BORDER */}
          <div
            id="login-split-portal-card"
            className="@container bg-[linear-gradient(135deg,rgba(9,16,13,0.94),rgba(12,22,18,0.96))] border border-emerald-500/20 rounded-[24px] sm:rounded-[28px] shadow-[0_35px_90px_-36px_rgba(16,185,129,0.5)] overflow-hidden ring-1 ring-emerald-500/10"
          >
            <div className="grid grid-cols-1 @[740px]:grid-cols-[1.08fr_0.92fr]">
              {/* ======================================================== */}
              {/* LEFT HALF: REGISTERED USERNAMES (2 COLUMNS, SCROLLABLE) */}
              {/* ======================================================== */}
              <div
                className={`${
                  embeddedInModal ? 'p-4 sm:p-5' : 'p-5 sm:p-6 lg:p-7'
                } flex flex-col justify-between border-b @[740px]:border-b-0 @[740px]:border-r border-emerald-500/15 bg-[linear-gradient(180deg,rgba(10,22,18,0.96),rgba(6,16,13,0.98))]`}
              >
                <div className="space-y-4">
                  {/* Left Half Header & Search */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-emerald-500/15">
                    <div className="flex items-center space-x-3">
                      <div className="p-2 rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-[0_12px_30px_rgba(16,185,129,0.24)] text-white">
                        <UserCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-base font-black tracking-[-0.02em] text-white leading-tight">
                          Registered Users
                        </h3>
                        <p className="text-[11px] text-emerald-100/70 font-medium">
                          Select your access profile
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-emerald-100 bg-emerald-500/10 border border-emerald-400/30 px-2.5 py-1.5 rounded-full self-start sm:self-auto whitespace-nowrap shadow-sm">
                      {filteredAdmins.length} Active Users
                    </span>
                  </div>

                  {/* Search Input for Quick User Lookup */}
                  <div className="relative w-full">
                    <Search className="w-4 h-4 text-emerald-200/70 absolute left-3.5 top-3.5 pointer-events-none" />
                    <input
                      id="input-search-users"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Find a user by name, role, or ID..."
                      className="w-full pl-10 pr-16 py-3 bg-[#0b1c18] border border-emerald-500/20 rounded-2xl text-sm text-white placeholder-emerald-100/40 focus:outline-none focus:ring-2 focus:ring-emerald-500/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition"
                    />
                    {searchQuery && (
                      <button
                        id="btn-clear-search-users"
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3 top-3 text-xs font-semibold text-emerald-100/70 hover:text-white px-1.5 py-1 rounded cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {/* Scrollable 2-Column User Grid (Displays 2 names per row going down) */}
                  <div
                    id="users-scrollable-grid-container"
                    className={`overflow-y-auto ${
                      embeddedInModal ? 'max-h-[340px] sm:max-h-[390px]' : 'max-h-[510px] sm:max-h-[540px]'
                    } pr-1.5 space-y-3`}
                    tabIndex={0}
                    aria-label="Registered users directory list"
                  >
                    {safeAdmins.length === 0 ? (
                      needsInitialSetup ? (
                        <div className="py-12 px-4 text-center text-xs text-slate-300 space-y-2.5">
                          <Crown className="w-7 h-7 text-amber-400 mx-auto" />
                          <p className="font-bold text-white text-sm">Initial Server Provisioning Required</p>
                          <p className="text-slate-400 max-w-xs mx-auto leading-relaxed">
                            No user accounts exist in the database yet. Create the Superior Administrator (ADM001) profile on the right to begin.
                          </p>
                        </div>
                      ) : (
                        <div className="py-12 px-4 text-center text-xs text-slate-300 space-y-2.5">
                          <ShieldCheck className="w-7 h-7 text-emerald-400 mx-auto" />
                          <p className="font-bold text-white text-sm">Cloud Authentication Protected</p>
                          <p className="text-slate-400 max-w-xs mx-auto leading-relaxed">
                            Sign in with your Email or Work ID (e.g. <span className="font-mono text-emerald-300">ADM001</span>) on the right, or create a new Firebase account. The first account provisioned becomes Superior Admin.
                          </p>
                        </div>
                      )
                    ) : filteredAdmins.length === 0 ? (
                      <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                        <AlertTriangle className="w-6 h-6 text-amber-500 mx-auto" />
                        <p>No registered user matches &quot;{searchQuery}&quot;.</p>
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-semibold cursor-pointer"
                        >
                          Reset Search Filter
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {filteredAdmins.map((admin) => {
                          const isSelected = selectedAdmin?.IssuerID === admin.IssuerID;
                          const isSuperior = admin.IssuerID === 'ADM001';
                          const roleDisplay = admin.Role || 'Authorized Staff';
                          const avatarColor = getAvatarColor(roleDisplay, isSuperior);

                          return (
                            <button
                              key={admin.IssuerID}
                              id={`user-card-${admin.IssuerID}`}
                              type="button"
                              onClick={() => handleSelectUser(admin)}
                              className={`text-left p-3.5 rounded-2xl border transition-all duration-200 cursor-pointer flex items-center justify-between gap-2.5 relative group ${
                                isSelected
                                  ? 'bg-gradient-to-r from-emerald-500/14 to-emerald-400/8 border-emerald-400/50 shadow-[0_0_0_1px_rgba(16,185,129,0.12),0_24px_50px_-28px_rgba(16,185,129,0.85)] ring-2 ring-emerald-500/20'
                                  : 'bg-[#0d1e1a] border-emerald-500/10 hover:border-emerald-400/30 hover:shadow-[0_16px_36px_-28px_rgba(16,185,129,0.8)] hover:-translate-y-0.5'
                              }`}
                            >
                              <div className="flex items-center space-x-3 min-w-0 flex-1">
                                <div
                                  className={`w-11 h-11 rounded-2xl border flex items-center justify-center font-black text-sm shrink-0 transition-transform group-hover:scale-105 ${avatarColor}`}
                                >
                                  {getInitials(admin.IssuerName)}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className={`text-sm font-black truncate block ${
                                        isSelected
                                          ? 'text-emerald-100'
                                          : 'text-slate-100'
                                      }`}
                                    >
                                      {admin.IssuerName}
                                    </span>
                                    {isSuperior && (
                                      <Crown
                                        className="w-3.5 h-3.5 text-amber-300 shrink-0"
                                        aria-label="Superior Admin"
                                      />
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5 text-[10px] text-emerald-50/70 mt-1">
                                    <span className="font-mono text-[9px] bg-[#10231d] px-1.5 py-0.5 rounded-lg border border-emerald-500/20 font-semibold shrink-0">
                                      {admin.IssuerID}
                                    </span>
                                    <span className="truncate font-medium">{roleDisplay}</span>
                                  </div>
                                </div>
                              </div>

                              <div className="shrink-0">
                                {isSelected ? (
                                  <div className="w-6 h-6 rounded-full bg-emerald-400 text-[#04130f] flex items-center justify-center shadow-sm">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  </div>
                                ) : (
                                  <div className="w-6 h-6 rounded-full bg-[#10231d] border border-emerald-500/20 text-emerald-200/80 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Left Half Footer Info */}
                <div className="pt-3 mt-3 border-t border-emerald-500/15 text-[11px] text-slate-400 flex items-center justify-between">
                  <span>Showing {filteredAdmins.length} registered profiles</span>
                  <span className="font-mono text-[10px] text-emerald-400">Firebase Offline Cache Active</span>
                </div>
              </div>

              {/* ======================================================== */}
              {/* RIGHT HALF: DYNAMIC PASSWORD / WELCOME AUTHENTICATION    */}
              {/* ======================================================== */}
              <div
                id="login-right-auth-panel"
                className={`${
                  embeddedInModal ? 'p-5 sm:p-6 lg:p-7' : 'p-6 sm:p-8 lg:p-10'
                } flex flex-col justify-center bg-[linear-gradient(180deg,rgba(10,18,15,0.96),rgba(5,12,10,1))]`}
              >
                {(needsInitialSetup || (authMode === 'register' && onRegisterAccount)) && safeAdmins.length === 0 ? (
                  <div className="space-y-4 animate-in fade-in duration-200">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300 bg-amber-500/10 border border-amber-400/30 px-2.5 py-0.5 rounded-full">
                          <Crown className="w-3 h-3" />
                          <span>Firebase Account Registration</span>
                        </div>
                        <h3 className="text-xl font-extrabold text-white tracking-tight">
                          Create Inventory Account
                        </h3>
                        <p className="text-xs text-slate-400">
                          First registered account automatically receives Superior Admin (ADM001) privileges.
                        </p>
                      </div>
                      {!needsInitialSetup && (
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('signin');
                            setSetupError('');
                          }}
                          className="text-xs font-semibold text-emerald-300 hover:text-emerald-200 underline cursor-pointer whitespace-nowrap"
                        >
                          Back to Sign In
                        </button>
                      )}
                    </div>

                    {setupError && (
                      <div
                        role="alert"
                        className="flex items-center space-x-2 bg-rose-950/60 border border-rose-700/60 text-rose-200 p-3 rounded-xl text-xs font-medium"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                        <span>{setupError}</span>
                      </div>
                    )}

                    <form onSubmit={handleSetupSubmit} className="space-y-3">
                      {onRegisterAccount && (
                        <div>
                          <label htmlFor="setup-admin-email" className="block text-xs font-bold text-slate-300 mb-1">
                            Work Email Address
                          </label>
                          <input
                            id="setup-admin-email"
                            type="email"
                            value={registerEmail}
                            onChange={(e) => setRegisterEmail(e.target.value)}
                            placeholder="name@paramountexports.com"
                            required
                            className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="setup-admin-name" className="block text-xs font-bold text-slate-300 mb-1">
                            Full Name
                          </label>
                          <input
                            id="setup-admin-name"
                            type="text"
                            value={setupName}
                            onChange={(e) => setSetupName(e.target.value)}
                            required
                            className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div>
                          <label htmlFor="setup-admin-role" className="block text-xs font-bold text-slate-300 mb-1">
                            Role Title
                          </label>
                          <input
                            id="setup-admin-role"
                            type="text"
                            value={setupRole}
                            onChange={(e) => setSetupRole(e.target.value)}
                            required
                            className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="setup-admin-password" className="block text-xs font-bold text-slate-300 mb-1">
                          Password (min 12 characters)
                        </label>
                        <input
                          id="setup-admin-password"
                          type="password"
                          value={setupPassword}
                          onChange={(e) => setSetupPassword(e.target.value)}
                          placeholder="Enter at least 12 characters..."
                          minLength={12}
                          required
                          className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div>
                        <label htmlFor="setup-admin-confirm" className="block text-xs font-bold text-slate-300 mb-1">
                          Confirm Password
                        </label>
                        <input
                          id="setup-admin-confirm"
                          type="password"
                          value={setupConfirmPassword}
                          onChange={(e) => setSetupConfirmPassword(e.target.value)}
                          placeholder="Re-enter password..."
                          minLength={12}
                          required
                          className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <button
                        id="btn-create-initial-admin"
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full flex items-center justify-center space-x-2 py-3 px-6 text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-600 rounded-xl shadow-md transition cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>{isSubmitting ? 'Creating Account...' : 'Create Account & Sign In'}</span>
                      </button>
                    </form>
                  </div>
                ) : safeAdmins.length === 0 ? (
                  <div className="space-y-5 animate-in fade-in duration-200">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-400 bg-emerald-950/80 border border-emerald-800 px-2.5 py-0.5 rounded-full">
                          <Lock className="w-3 h-3" />
                          <span>Firebase Email / Work ID Sign-In</span>
                        </div>
                        <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                          Sign In to Paramount Inventory
                        </h3>
                        <p className="text-xs text-slate-400">
                          Enter your Email address or Work ID and password to authenticate.
                        </p>
                      </div>
                      {onRegisterAccount && (
                        <button
                          type="button"
                          id="btn-switch-to-register"
                          onClick={() => {
                            setAuthMode('register');
                            setErrorMsg('');
                          }}
                          className="text-xs font-semibold text-emerald-300 hover:text-emerald-200 underline cursor-pointer whitespace-nowrap"
                        >
                          Register Account
                        </button>
                      )}
                    </div>

                    {errorMsg && (
                      <div
                        id="login-error-alert"
                        className="flex items-center space-x-2 bg-rose-950/50 border border-rose-800 text-rose-300 p-3 rounded-xl text-xs font-medium"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
                        <span>{errorMsg}</span>
                      </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
                      <div>
                        <label htmlFor="input-direct-issuer-id" className="block text-xs font-bold text-slate-300 mb-1.5">
                          Email or Work ID
                        </label>
                        <div className="relative">
                          <input
                            id="input-direct-issuer-id"
                            type="text"
                            value={directIssuerId}
                            onChange={(e) => setDirectIssuerId(e.target.value)}
                            placeholder="name@paramountexports.com or ADM001"
                            required
                            className="w-full px-4 py-3 pl-10 bg-slate-950 border border-slate-700 rounded-xl text-xs sm:text-sm text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
                          />
                          <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="input-login-password" className="block text-xs font-bold text-slate-300 mb-1.5">
                          Password
                        </label>
                        <div className="relative">
                          <input
                            id="input-login-password"
                            ref={passwordInputRef}
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password..."
                            disabled={attempts >= 5}
                            autoFocus
                            className="w-full px-4 py-3 pl-10 pr-10 bg-slate-950 border border-slate-700 rounded-xl text-xs sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono transition"
                          />
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
                          <button
                            id="btn-toggle-password-visibility"
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 top-3 text-slate-400 hover:text-slate-200 p-0.5 rounded cursor-pointer"
                            title={showPassword ? 'Hide password' : 'Show password'}
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <button
                        id="btn-submit-login"
                        type="submit"
                        disabled={isSubmitting || attempts >= 5}
                        className="w-full flex items-center justify-center space-x-2 py-3 px-6 text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-600 rounded-xl shadow-md transition cursor-pointer"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>{isSubmitting ? 'Signing in…' : 'Log In'}</span>
                      </button>
                    </form>
                  </div>
                ) : !selectedAdmin ? (
                  /* Initial State: Prompt to select a user from the left side panel */
                  <div className="text-center py-6 sm:py-8 space-y-5 animate-in fade-in duration-200">
                    <div className="w-16 h-16 rounded-2xl bg-emerald-950/70 border border-emerald-700/60 flex items-center justify-center text-emerald-400 mx-auto shadow-xs">
                      <Lock className="w-8 h-8" />
                    </div>

                    <div className="space-y-2 max-w-md mx-auto">
                      <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight text-balance">
                        Select Your Username &amp; Enter Your Password
                      </h3>
                    </div>

                    {/* Quick Guidance Note */}
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-900/90 border border-emerald-500/20 text-slate-200 text-xs font-semibold">
                      <ArrowRight className="w-3.5 h-3.5 text-emerald-400 rotate-180 shrink-0" />
                      <span>Choose your user card on the left to begin</span>
                    </div>

                  </div>
                ) : (
                  /* Active State: User has clicked a username -> Show Welcome Back & Password Login */
                  <div className="space-y-4 animate-in fade-in zoom-in-95 duration-150">
                    {/* Welcome Header */}
                    <div className="space-y-1">
                      <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 bg-emerald-950/80 border border-emerald-700/70 px-2.5 py-0.5 rounded-md">
                        <Sparkles className="w-3 h-3" />
                        <span>User Selected</span>
                      </div>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight">
                        Welcome Back, {selectedAdmin.IssuerName}
                      </h3>
                      <p className="text-xs sm:text-sm font-semibold text-emerald-400">
                        Enter Your Password
                      </p>
                    </div>

                    {/* User Profile Summary Card with Change Button */}
                    <div className="p-4 rounded-2xl bg-[linear-gradient(135deg,rgba(11,26,21,0.9),rgba(8,17,14,0.95))] border border-emerald-500/20 shadow-[0_18px_40px_-28px_rgba(16,185,129,0.8)] flex items-center justify-between gap-3">
                      <div className="flex items-center space-x-3 min-w-0">
                        <div
                          className={`w-12 h-12 rounded-2xl border flex items-center justify-center font-black text-sm shrink-0 shadow-sm ${getAvatarColor(
                            selectedAdmin.Role,
                            selectedAdmin.IssuerID === 'ADM001'
                          )}`}
                        >
                          {getInitials(selectedAdmin.IssuerName)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-base font-black text-white truncate">
                              {selectedAdmin.IssuerName}
                            </span>
                            {selectedAdmin.IssuerID === 'ADM001' && (
                              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 bg-amber-500/10 text-amber-200 border border-amber-400/30 rounded-full text-[9px] font-bold uppercase tracking-[0.08em]">
                                <Crown className="w-2.5 h-2.5 text-amber-300" />
                                <span>Superior Admin</span>
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 text-xs text-emerald-50/70 mt-1">
                            <span className="font-mono text-[10px] bg-[#0c1d18] px-1.5 py-0.5 rounded-md border border-emerald-500/20 font-semibold">
                              {selectedAdmin.IssuerID}
                            </span>
                            <span className="truncate font-medium">{selectedAdmin.Role}</span>
                          </div>
                        </div>
                      </div>

                      <button
                        id="btn-change-selected-user"
                        type="button"
                        onClick={handleClearSelection}
                        className="text-xs text-emerald-100/80 hover:text-white px-3 py-2 rounded-xl hover:bg-emerald-500/10 border border-emerald-500/15 font-bold transition cursor-pointer whitespace-nowrap"
                      >
                        Change
                      </button>
                    </div>

                    {/* Error Alert Box */}
                    {errorMsg && (
                      <div
                        id="login-error-alert"
                        className="flex items-center space-x-2 bg-rose-950/60 border border-rose-700/80 text-rose-200 p-3 rounded-xl text-xs font-medium"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                        <span>{errorMsg}</span>
                      </div>
                    )}

                    {/* Password Authentication Form */}
                    <form onSubmit={handleSubmit} className="space-y-4">
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="input-login-password"
                            className="text-xs font-bold text-slate-200"
                          >
                            Enter Your Password
                          </label>
                          <span className="text-[10px] text-slate-400 font-mono">
                            Security Verified
                          </span>
                        </div>
                        <div className="relative">
                          <input
                            id="input-login-password"
                            ref={passwordInputRef}
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder={`Enter password for ${selectedAdmin.IssuerName}...`}
                            disabled={attempts >= 4}
                            autoFocus
                            className="w-full px-4 py-3 pl-10 pr-10 bg-slate-950 border border-slate-700 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono transition"
                          />
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
                          <button
                            id="btn-toggle-password-visibility"
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 top-3 text-slate-400 hover:text-slate-200 p-0.5 rounded cursor-pointer"
                            title={showPassword ? 'Hide password' : 'Show password'}
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      {/* Submit & Cancel Buttons */}
                      <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
                        <button
                          id="btn-submit-login"
                          type="submit"
                          disabled={isSubmitting || attempts >= 5}
                          className="w-full sm:flex-1 flex items-center justify-center space-x-2 py-3 px-6 text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-600 rounded-xl shadow-md transition cursor-pointer whitespace-nowrap"
                        >
                          <KeyRound className="w-4 h-4" />
                          <span>{isSubmitting ? 'Signing in…' : 'Log In'}</span>
                        </button>
                        <button
                          id="btn-cancel-user-selection"
                          type="button"
                          onClick={handleClearSelection}
                          className="w-full sm:w-auto py-3 px-6 text-xs sm:text-sm font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl transition cursor-pointer whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="pt-3 border-t border-emerald-500/15">
                        <p className="text-[10px] text-center text-slate-400 mt-1">
                          Forgot your password? Contact the superior administrator to reset it securely.
                        </p>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

    </div>
  );
};

