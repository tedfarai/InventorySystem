import React, { useState } from 'react';
import {
  SlidersHorizontal,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Zap,
  TrendingDown,
  TrendingUp,
  FileText,
  UserCheck,
  XCircle,
  Play,
  RotateCcw,
  Search,
  Filter,
  Check,
  ArrowRight,
  Lock,
  Layers,
  Sparkles,
} from 'lucide-react';
import {
  StockItem,
  AdminUser,
  StockAdjustmentRequest,
  StockAdjustmentRequestItem,
  TimedAccessWindow,
  AdjustmentReasonCode,
} from '../../types';
import { DraggableResizableModal } from '../common/DraggableResizableModal';
import { DesktopWindowTitleBar } from '../common/DesktopWindowTitleBar';
import { formatCurrency } from '../../utils/currencyUtils';

interface SuperiorAdminAdjustmentManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: AdminUser | null;
  stockItems: StockItem[];
  requests: StockAdjustmentRequest[];
  activeTimedWindow?: TimedAccessWindow | null;
  onApproveAndExecuteRequest: (requestId: string, adminNotes: string) => void | Promise<unknown>;
  onGrantTimedAccess: (requestId: string, durationMinutes: number, adminNotes: string) => void | Promise<void>;
  onRevokeTimedAccess: (requestId: string) => void | Promise<void>;
  onRejectRequest: (requestId: string, adminNotes: string) => void | Promise<void>;
}

export const SuperiorAdminAdjustmentManagerModal: React.FC<SuperiorAdminAdjustmentManagerModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  stockItems,
  requests,
  activeTimedWindow,
  onApproveAndExecuteRequest,
  onGrantTimedAccess,
  onRevokeTimedAccess,
  onRejectRequest,
}) => {
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRequest, setSelectedRequest] = useState<StockAdjustmentRequest | null>(null);

  // Timed Access Modal Sub-dialog State
  const [timedModalRequest, setTimedModalRequest] = useState<StockAdjustmentRequest | null>(null);
  const [customDurationMinutes, setCustomDurationMinutes] = useState<number>(30);
  const [timedNotes, setTimedNotes] = useState<string>('Authorized by Rachel Pickard for physical count discrepancy entry.');

  // Direct Execution Confirmation Sub-dialog State
  const [executeModalRequest, setExecuteModalRequest] = useState<StockAdjustmentRequest | null>(null);
  const [executionNotes, setExecutionNotes] = useState<string>('Authorized and executed directly by Rachel Pickard.');

  // Rejection Notes State
  const [rejectModalRequest, setRejectModalRequest] = useState<StockAdjustmentRequest | null>(null);
  const [rejectNotes, setRejectNotes] = useState<string>('Physical count requires secondary audit verification before authorization.');

  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [isExecutingDirect, setIsExecutingDirect] = useState(false);

  if (!isOpen) return null;

  const isSuperiorAdmin = currentUser?.IssuerID === 'ADM001';

  // Non-Superior Admin Guard
  if (!isSuperiorAdmin) {
    return (
      <DraggableResizableModal
        isOpen={true}
        onClose={onClose}
        modalId="adjustment-manager-access-restricted"
        zIndex="z-50"
        defaultWidthRatio={0.7}
        defaultHeightRatio={0.94}
        minWidth={440}
        minHeight={360}
        showControls={false}
        closeOnEsc={true}
        title="Stock Adjustment Manager — Access Restricted"
        minimizedLabel="Adjustment Manager — Restricted"
        aria-label="Stock Adjustment Manager — Access Restricted"
        className="bg-white dark:bg-slate-900 rounded-xl border-2 border-rose-600/80 shadow-2xl overflow-hidden flex flex-col"
      >
        <DesktopWindowTitleBar
          accentTone="rose"
          folderLabel="Stock Adjustments"
          folderTooltip="Stock Adjustment Authorization & Timed Access Manager"
          windowTitle="Access Restricted — Superior Admin Only"
          headerIcon={<Lock className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />}
          onClose={onClose}
          closeTitle="Close Access Restricted Notice"
          closeAriaLabel="Close Access Restricted Notice"
        />

        <div className="flex-1 min-h-0 overflow-y-auto p-6 sm:p-8 flex items-center justify-center">
          <div className="max-w-lg w-full bg-slate-50 dark:bg-slate-950/70 border border-rose-200 dark:border-rose-900/70 rounded-2xl p-6 sm:p-8 text-center space-y-4 shadow-sm">
            <div className="w-14 h-14 rounded-full bg-rose-100 dark:bg-rose-950/80 border border-rose-300 dark:border-rose-700 flex items-center justify-center mx-auto">
              <XCircle className="w-8 h-8 text-rose-600 dark:text-rose-400" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Access Restricted</h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Only Rachel Pickard (Superior Super Admin - ADM001) has clearance to manage stock adjustment requests and grant timed access windows.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 bg-slate-900 dark:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer hover:bg-slate-800 dark:hover:bg-slate-700 transition"
              >
                Close Window
              </button>
            </div>
          </div>
        </div>
      </DraggableResizableModal>
    );
  }

  const safeRequests = Array.isArray(requests) ? requests : [];

  const filteredRequests = safeRequests.filter((r) => {
    if (!r) return false;
    if (filterStatus !== 'ALL' && r.status !== filterStatus) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchId = (r.id || '').toLowerCase().includes(q);
      const matchTitle = (r.requestTitle || '').toLowerCase().includes(q);
      const matchRequester = ((r.requesterName || '') + ' ' + (r.requesterId || '')).toLowerCase().includes(q);
      const matchItem = Array.isArray(r.items) && r.items.some((it) => (it?.ItemName || '').toLowerCase().includes(q) || (it?.ItemID || '').toLowerCase().includes(q));
      if (!matchId && !matchTitle && !matchRequester && !matchItem) return false;
    }
    return true;
  });

  const pendingCount = safeRequests.filter((r) => r?.status === 'PENDING').length;
  const activeTimedCount = safeRequests.filter((r) => r?.status === 'TIMED_ACCESS_GRANTED' && r?.timedAccessWindow?.isActive).length;

  const handleConfirmDirectExecution = async () => {
    if (!executeModalRequest || isExecutingDirect) return;
    const reqId = executeModalRequest.id;
    setIsExecutingDirect(true);
    try {
      await onApproveAndExecuteRequest(reqId, executionNotes);
      setActionFeedback(`Request #${reqId} authorized & executed directly into Master_Stock! Opening PDF voucher...`);
      setExecuteModalRequest(null);
      setSelectedRequest(null);
      setTimeout(() => setActionFeedback(null), 4500);
    } catch (err: any) {
      console.error('Error during direct adjustment execution:', err);
      setActionFeedback(err?.message || `Failed to authorize request #${reqId}.`);
    } finally {
      setIsExecutingDirect(false);
    }
  };

  const handleConfirmGrantTimedAccess = () => {
    if (!timedModalRequest) return;
    onGrantTimedAccess(timedModalRequest.id, customDurationMinutes, timedNotes);
    setActionFeedback(
      `Custom timed access (${customDurationMinutes} min) granted to ${timedModalRequest.requesterName} (${timedModalRequest.requesterId}) for ${timedModalRequest.items.length} requested items.`
    );
    setTimedModalRequest(null);
    setSelectedRequest(null);
    setTimeout(() => setActionFeedback(null), 5000);
  };

  const handleConfirmReject = () => {
    if (!rejectModalRequest) return;
    onRejectRequest(rejectModalRequest.id, rejectNotes);
    setActionFeedback(`Request #${rejectModalRequest.id} rejected and returned with notes.`);
    setRejectModalRequest(null);
    setSelectedRequest(null);
    setTimeout(() => setActionFeedback(null), 4500);
  };

  return (
    <DraggableResizableModal
      isOpen={true}
      onClose={onClose}
      modalId="superior-admin-adjustment-manager-modal"
      zIndex="z-50"
      defaultWidthRatio={0.7}
      defaultHeightRatio={0.94}
      minWidth={520}
      minHeight={420}
      showControls={false}
      closeOnEsc={!timedModalRequest && !executeModalRequest && !rejectModalRequest}
      title="Stock Adjustment Authorization & Timed Access Manager"
      minimizedLabel="Stock Adjustment Manager"
      aria-label="Stock Adjustment Authorization & Timed Access Manager"
      className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl border-2 border-purple-600/80 overflow-hidden flex flex-col"
    >
      {/* Desktop Window Title Bar (Folder Icon/Name Left, Window Controls Far Top-Right) */}
      <DesktopWindowTitleBar
        accentTone="purple"
        folderLabel="Stock Adjustments"
        folderTooltip="Stock Adjustment Authorization & Timed Access Manager"
        windowTitle="Stock Adjustment Authorization & Timed Access Manager"
        headerIcon={<ShieldCheck className="w-3.5 h-3.5 text-purple-400 shrink-0" aria-hidden="true" />}
        onClose={onClose}
        closeTitle="Close Stock Adjustment Authorization & Timed Access Manager"
        closeAriaLabel="Close Stock Adjustment Authorization & Timed Access Manager"
      />

      {/* Compact Superior Super Admin Sub-Header */}
      <div className="bg-gradient-to-r from-slate-950 via-purple-950/80 to-slate-950 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-purple-800/50 shrink-0">
        <div className="flex items-center space-x-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-purple-500/20 text-purple-300 flex items-center justify-center border border-purple-500/40 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-sm text-slate-100 truncate">
                Stock Adjustment Authorization &amp; Timed Access Manager
              </span>
              <span className="bg-purple-950/90 text-purple-200 px-2 py-0.5 rounded text-[10px] font-mono font-bold border border-purple-700/80 whitespace-nowrap">
                Superior Super Admin: Rachel Pickard (ADM001)
              </span>
            </div>
            <p className="text-xs text-slate-300/85 mt-0.5 truncate">
              Review staff stock adjustment request batches, directly authorize 1-click execution, or grant custom-timed access windows.
            </p>
          </div>
        </div>
      </div>

      {/* Metric Summary Ribbon */}
      <div className="bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 px-5 py-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs shrink-0">
        <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-bold">Total Requests</span>
          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{safeRequests.length} Batches</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-bold">Pending Authorization</span>
          <span className="text-sm font-bold text-amber-600 dark:text-amber-400">{pendingCount} Awaiting Action</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-bold">Active Timed Windows</span>
          <span className="text-sm font-bold text-purple-600 dark:text-purple-400">{activeTimedCount} Active Passes</span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-bold">Authority Level</span>
          <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">Exclusive Sole Sign-Off</span>
        </div>
      </div>

      {/* Feedback Alert */}
      {actionFeedback && (
        <div className="mx-5 mt-4 mb-0 bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 p-3.5 rounded-xl text-xs font-semibold flex items-center space-x-2 animate-in fade-in shrink-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{actionFeedback}</span>
        </div>
      )}

        {/* Main Body */}
        <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto space-y-5">
          {/* Search & Filter Bar */}
          <div className="bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search by Request ID, Requester, Title, or Stock Item..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center space-x-1 shrink-0 overflow-x-auto">
              {(['ALL', 'PENDING', 'APPROVED_AND_EXECUTED', 'TIMED_ACCESS_GRANTED', 'REJECTED'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                    filterStatus === st
                      ? 'bg-purple-600 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {st === 'ALL'
                    ? 'All Requests'
                    : st === 'APPROVED_AND_EXECUTED'
                    ? 'Directly Executed'
                    : st === 'TIMED_ACCESS_GRANTED'
                    ? 'Timed Pass Granted'
                    : st}
                </button>
              ))}
            </div>
          </div>

          {/* Requests List */}
          <div className="space-y-4">
            {filteredRequests.map((req) => {
              const statusBadgeColor =
                req.status === 'APPROVED_AND_EXECUTED'
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                  : req.status === 'TIMED_ACCESS_GRANTED'
                  ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-800'
                  : req.status === 'REJECTED'
                  ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                  : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800';

              const isPending = req.status === 'PENDING';
              const isTimed = req.status === 'TIMED_ACCESS_GRANTED' && req.timedAccessWindow?.isActive;

              return (
                <div
                  key={req.id}
                  className="bg-white dark:bg-slate-900 p-4 rounded-xl border-2 border-slate-200 dark:border-slate-800 shadow-sm space-y-3"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-mono font-bold text-xs text-purple-700 dark:text-purple-400">
                          {req.id}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${statusBadgeColor}`}>
                          {req.status === 'APPROVED_AND_EXECUTED'
                            ? 'DIRECTLY EXECUTED & APPROVED'
                            : req.status === 'TIMED_ACCESS_GRANTED'
                            ? 'TIMED ACCESS WINDOW ACTIVE'
                            : req.status === 'REJECTED'
                            ? 'REJECTED'
                            : 'PENDING SUPERIOR ADMIN ACTION'}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono">
                          {req.createdAt}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-1">
                        {req.requestTitle}
                      </h4>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Requester: <strong>{req.requesterName}</strong> ({req.requesterId} - {req.requesterRole})
                      </div>
                    </div>

                    {/* Superior Admin Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isPending && (
                        <>
                          {/* Option 1: 1-Click Authorize & Execute Directly */}
                          <button
                            type="button"
                            onClick={() => setExecuteModalRequest(req)}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs shadow-xs transition flex items-center space-x-1.5 cursor-pointer"
                            title="Execute all item adjustments immediately on Master_Stock on behalf of requester"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>1-Click Authorize &amp; Execute</span>
                          </button>

                          {/* Option 2: Grant Custom Timed Access Pass */}
                          <button
                            type="button"
                            onClick={() => setTimedModalRequest(req)}
                            className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold text-xs shadow-xs transition flex items-center space-x-1.5 cursor-pointer"
                            title="Grant requester a custom timed window to adjust ONLY the items on their list"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Grant Timed Access Pass</span>
                          </button>

                          {/* Option 3: Reject / Recount */}
                          <button
                            type="button"
                            onClick={() => setRejectModalRequest(req)}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}

                      {isTimed && (
                        <div className="flex items-center space-x-2">
                          <span className="text-[11px] font-mono text-purple-600 dark:text-purple-400 font-bold flex items-center gap-1">
                            <Zap className="w-3.5 h-3.5" /> Window Active ({req.timedAccessWindow?.durationMinutes}m)
                          </span>
                          <button
                            type="button"
                            onClick={() => onRevokeTimedAccess(req.id)}
                            className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            Revoke Access
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Item List Table */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto text-xs">
                    <table className="w-full min-w-[760px] text-left">
                      <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                        <tr>
                          <th className="p-2">Item ID & Description</th>
                          <th className="p-2 text-right">System Qty</th>
                          <th className="p-2 text-right">Physical Count</th>
                          <th className="p-2 text-right">Variance</th>
                          <th className="p-2 text-right">Price &amp; Currency</th>
                          <th className="p-2 text-right">Variance Impact</th>
                          <th className="p-2">Discrepancy Reason & Tag</th>
                          <th className="p-2">Audit Finding Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {req.items.map((it) => (
                          <tr key={it.ItemID} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="p-2 font-mono">
                              <strong className="text-slate-800 dark:text-slate-200">{it.ItemID}</strong>
                              <div className="text-[11px] text-slate-600 dark:text-slate-400 font-sans">{it.ItemName}</div>
                            </td>
                            <td className="p-2 text-right font-mono">{it.CurrentSystemQty} {it.Unit}</td>
                            <td className="p-2 text-right font-mono font-bold text-amber-600 dark:text-amber-400">
                              {it.ProposedPhysicalQty} {it.Unit}
                            </td>
                            <td className="p-2 text-right font-mono font-bold">
                              {it.VarianceQty < 0 ? (
                                <span className="text-red-600">{it.VarianceQty} {it.Unit}</span>
                              ) : it.VarianceQty > 0 ? (
                                <span className="text-emerald-600">+{it.VarianceQty} {it.Unit}</span>
                              ) : (
                                <span className="text-teal-600">0</span>
                              )}
                            </td>
                            <td className="p-2 text-right font-mono text-[11px]">
                              {it.UnitPrice !== undefined && it.UnitPrice > 0 ? (
                                <span className="font-bold text-slate-700 dark:text-slate-300">
                                  {formatCurrency(it.UnitPrice, it.Currency || 'USD', { showCode: true })}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="p-2 text-right font-mono text-[11px] font-bold">
                              {it.TotalVarianceCost !== undefined ? (
                                <span className={it.TotalVarianceCost < 0 ? 'text-red-600' : it.TotalVarianceCost > 0 ? 'text-emerald-600' : 'text-slate-600'}>
                                  {formatCurrency(Math.abs(it.TotalVarianceCost), it.Currency || 'USD', { showCode: true })}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="p-2">
                              <span className="font-semibold text-slate-800 dark:text-slate-200 block text-[11px]">{it.ReasonLabel}</span>
                              <span className="text-[10px] font-mono text-slate-500">{it.CountRef}</span>
                            </td>
                            <td className="p-2 text-[11px] text-slate-600 dark:text-slate-400">{it.Notes}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Review / Admin Notes Footer */}
                  {req.superiorAdminNotes && (
                    <div className="p-2.5 bg-slate-50 dark:bg-slate-800/80 rounded-lg text-[11px] font-mono text-slate-700 dark:text-slate-300">
                      <strong>Superior Admin Log ({req.reviewedBy}):</strong> {req.superiorAdminNotes}
                    </div>
                  )}
                </div>
              );
            })}

            {filteredRequests.length === 0 && (
              <div className="p-12 text-center text-slate-400 italic text-xs bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
                No stock adjustment requests found matching filter "{filterStatus}".
              </div>
            )}
          </div>
        </div>

        {/* SUB-MODAL: GRANT CUSTOM TIMED ACCESS PASS */}
        {timedModalRequest && (
          <DraggableResizableModal
            isOpen={true}
            onClose={() => setTimedModalRequest(null)}
            modalId="grant-timed-access-modal"
            zIndex="z-60"
            defaultWidthRatio={0.7}
            defaultHeightRatio={0.94}
            minWidth={460}
            minHeight={380}
            showControls={false}
            closeOnEsc={true}
            title="Grant Custom-Timed Stock Adjustment Access"
            minimizedLabel={`Timed Access — ${timedModalRequest.id}`}
            aria-label="Grant Custom-Timed Stock Adjustment Access"
            className="bg-white dark:bg-slate-900 rounded-xl border-2 border-purple-500 shadow-2xl overflow-hidden flex flex-col"
          >
            <DesktopWindowTitleBar
              accentTone="purple"
              folderLabel="Timed Access"
              folderTooltip="Stock Adjustment Timed Access Authorization"
              windowTitle="Grant Custom-Timed Stock Adjustment Access"
              headerIcon={<Clock className="w-3.5 h-3.5 text-purple-400 shrink-0" aria-hidden="true" />}
              onClose={() => setTimedModalRequest(null)}
              closeTitle="Close Grant Timed Access"
              closeAriaLabel="Close Grant Timed Access"
            />

            <div className="bg-gradient-to-r from-purple-700 via-purple-800 to-slate-900 text-white px-5 py-3 flex items-center space-x-3 border-b border-purple-500/40 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 text-purple-100" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">Grant Custom-Timed Stock Adjustment Access</div>
                <p className="text-[11px] text-purple-100/85 truncate">
                  Configure an exclusive adjustment time window scoped strictly to the requested SKUs.
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto">
              <div className="max-w-3xl mx-auto space-y-5 text-xs">
                <div className="bg-slate-50 dark:bg-slate-800/70 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2 font-mono text-[11px]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-bold">Requester</span>
                      <strong className="text-slate-900 dark:text-slate-100">{timedModalRequest.requesterName} ({timedModalRequest.requesterId})</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-bold">Batch Reference</span>
                      <strong className="text-purple-700 dark:text-purple-300">{timedModalRequest.id}</strong>
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-bold">Batch Title</span>
                    <span className="text-slate-800 dark:text-slate-200 font-sans font-semibold">{timedModalRequest.requestTitle}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-bold mb-1">
                      Permitted Items ({timedModalRequest.items.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {timedModalRequest.items.map((i) => (
                        <span
                          key={i.ItemID}
                          className="inline-flex items-center px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-mono text-slate-800 dark:text-slate-200"
                        >
                          {i.ItemID} — {i.ItemName}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <label className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider block">
                    Select Access Window Duration:
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[15, 30, 45, 60].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => setCustomDurationMinutes(mins)}
                        className={`py-2.5 rounded-lg font-mono font-bold text-xs transition cursor-pointer ${
                          customDurationMinutes === mins
                            ? 'bg-purple-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-purple-400'
                        }`}
                      >
                        {mins} Mins
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center space-x-2 pt-2">
                    <span className="text-slate-500 font-mono text-[11px]">Or Custom Minutes:</span>
                    <input
                      type="number"
                      min="5"
                      max="480"
                      value={customDurationMinutes}
                      onChange={(e) => setCustomDurationMinutes(Math.max(5, parseInt(e.target.value, 10) || 5))}
                      className="w-24 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono font-bold"
                    />
                    <span className="text-slate-500 text-[11px]">Minutes (5–480)</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-slate-800 dark:text-slate-200 block">
                    Authorization Memo / Notes:
                  </label>
                  <textarea
                    rows={3}
                    value={timedNotes}
                    onChange={(e) => setTimedNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
                  />
                </div>

                <div className="bg-purple-50 dark:bg-purple-950/40 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800 text-[11px] text-purple-900 dark:text-purple-200 flex items-start space-x-2">
                  <Sparkles className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Strict Access Scope:</strong> {timedModalRequest.requesterName} will be granted access to the Stock Adjustment dialogue for <strong>{customDurationMinutes} minutes</strong>, strictly restricted to adjust the <strong>{timedModalRequest.items.length} items</strong> on this approved list.
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-100 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end space-x-2 shrink-0">
              <button
                type="button"
                onClick={() => setTimedModalRequest(null)}
                className="px-4 py-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmGrantTimedAccess}
                className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center space-x-1.5 cursor-pointer"
              >
                <Zap className="w-4 h-4" />
                <span>Activate {customDurationMinutes}-Min Timed Pass</span>
              </button>
            </div>
          </DraggableResizableModal>
        )}

        {/* SUB-MODAL: DIRECT EXECUTION CONFIRMATION */}
        {executeModalRequest && (
          <DraggableResizableModal
            isOpen={true}
            onClose={() => setExecuteModalRequest(null)}
            modalId="direct-execution-confirmation-modal"
            zIndex="z-60"
            defaultWidthRatio={0.7}
            defaultHeightRatio={0.94}
            minWidth={460}
            minHeight={380}
            showControls={false}
            closeOnEsc={true}
            title="Direct Stock Adjustment Authorization"
            minimizedLabel={`Authorize — ${executeModalRequest.id}`}
            aria-label="Direct Stock Adjustment Authorization"
            className="bg-white dark:bg-slate-900 rounded-xl border-2 border-emerald-500 shadow-2xl overflow-hidden flex flex-col"
          >
            <DesktopWindowTitleBar
              accentTone="emerald"
              folderLabel="Direct Authorization"
              folderTooltip="Direct Stock Adjustment Execution"
              windowTitle="Direct Stock Adjustment Authorization"
              headerIcon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />}
              onClose={() => setExecuteModalRequest(null)}
              closeTitle="Close Direct Stock Adjustment Authorization"
              closeAriaLabel="Close Direct Stock Adjustment Authorization"
            />

            <div className="bg-gradient-to-r from-emerald-700 via-emerald-800 to-slate-900 text-white px-5 py-3 flex items-center space-x-3 border-b border-emerald-500/40 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-100" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">Direct Stock Adjustment Authorization</div>
                <p className="text-[11px] text-emerald-100/85 truncate">
                  Verify physical count variances below before committing straight to Master_Stock and issuing an Adjustment Voucher PDF.
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto">
              <div className="max-w-3xl mx-auto space-y-4 text-xs">
                <p className="leading-relaxed text-slate-700 dark:text-slate-300">
                  You are about to directly execute and apply the following stock discrepancy reconciliation batch into <strong>Master_Stock</strong>:
                </p>

                <div className="bg-slate-50 dark:bg-slate-800/70 p-4 rounded-xl border border-slate-200 dark:border-slate-700 font-mono text-[11px] grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-bold">Batch Ref</span>
                    <strong className="text-slate-900 dark:text-slate-100">{executeModalRequest.id}</strong>
                    <div className="font-sans text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{executeModalRequest.requestTitle}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-bold">Requester</span>
                    <strong className="text-slate-900 dark:text-slate-100">{executeModalRequest.requesterName}</strong>
                    <div className="text-[10px] text-slate-500">{executeModalRequest.requesterId}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-bold">Items to Adjust</span>
                    <strong className="text-emerald-700 dark:text-emerald-400">{executeModalRequest.items.length} Stock Item(s)</strong>
                  </div>
                </div>

                {/* Itemized Preview Table */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto bg-white dark:bg-slate-900">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 font-mono text-[10px] uppercase">
                      <tr>
                        <th className="p-2.5">SKU &amp; Item</th>
                        <th className="p-2.5 text-right">System Qty</th>
                        <th className="p-2.5 text-right">Physical Count</th>
                        <th className="p-2.5 text-right">Variance</th>
                        <th className="p-2.5">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {executeModalRequest.items.map((it) => (
                        <tr key={it.ItemID}>
                          <td className="p-2.5 font-mono">
                            <strong>{it.ItemID}</strong>
                            <div className="font-sans text-[11px] text-slate-600 dark:text-slate-400">{it.ItemName}</div>
                          </td>
                          <td className="p-2.5 text-right font-mono">{it.CurrentSystemQty} {it.Unit}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-amber-600 dark:text-amber-400">
                            {it.ProposedPhysicalQty} {it.Unit}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold">
                            <span className={it.VarianceQty < 0 ? 'text-red-600' : it.VarianceQty > 0 ? 'text-emerald-600' : 'text-teal-600'}>
                              {it.VarianceQty > 0 ? `+${it.VarianceQty}` : it.VarianceQty} {it.Unit}
                            </span>
                          </td>
                          <td className="p-2.5 text-[11px] text-slate-700 dark:text-slate-300">{it.ReasonLabel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-slate-800 dark:text-slate-200 block">
                    Superior Admin Execution Memo:
                  </label>
                  <textarea
                    rows={3}
                    value={executionNotes}
                    onChange={(e) => setExecutionNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-100 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end space-x-2 shrink-0">
              <button
                type="button"
                disabled={isExecutingDirect}
                onClick={() => setExecuteModalRequest(null)}
                className="px-4 py-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isExecutingDirect}
                onClick={handleConfirmDirectExecution}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center space-x-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isExecutingDirect ? 'Executing & Generating PDF...' : 'Authorize & Execute into Master_Stock'}</span>
              </button>
            </div>
          </DraggableResizableModal>
        )}

        {/* SUB-MODAL: REJECTION NOTES */}
        {rejectModalRequest && (
          <DraggableResizableModal
            isOpen={true}
            onClose={() => setRejectModalRequest(null)}
            modalId="reject-stock-adjustment-modal"
            zIndex="z-60"
            defaultWidthRatio={0.7}
            defaultHeightRatio={0.94}
            minWidth={440}
            minHeight={360}
            showControls={false}
            closeOnEsc={true}
            title="Reject Stock Adjustment Request"
            minimizedLabel={`Reject Request — ${rejectModalRequest.id}`}
            aria-label="Reject Stock Adjustment Request"
            className="bg-white dark:bg-slate-900 rounded-xl border-2 border-rose-500 shadow-2xl overflow-hidden flex flex-col"
          >
            <DesktopWindowTitleBar
              accentTone="rose"
              folderLabel="Rejection Review"
              folderTooltip="Stock Adjustment Rejection & Recount Notice"
              windowTitle="Reject Stock Adjustment Request"
              headerIcon={<AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />}
              onClose={() => setRejectModalRequest(null)}
              closeTitle="Close Reject Stock Adjustment Request"
              closeAriaLabel="Close Reject Stock Adjustment Request"
            />

            <div className="bg-gradient-to-r from-rose-700 via-rose-800 to-slate-900 text-white px-5 py-3 flex items-center space-x-3 border-b border-rose-500/40 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-rose-100" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">Reject Stock Adjustment Request</div>
                <p className="text-[11px] text-rose-100/85 truncate">
                  Return request #{rejectModalRequest.id} to {rejectModalRequest.requesterName} with recount or audit instructions.
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto">
              <div className="max-w-2xl mx-auto space-y-4 text-xs">
                <div className="bg-slate-50 dark:bg-slate-800/70 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1 font-mono text-[11px]">
                  <div><strong>Batch Ref:</strong> {rejectModalRequest.id}</div>
                  <div><strong>Title:</strong> <span className="font-sans">{rejectModalRequest.requestTitle}</span></div>
                  <div><strong>Requester:</strong> {rejectModalRequest.requesterName} ({rejectModalRequest.requesterId})</div>
                  <div><strong>Items Listed:</strong> {rejectModalRequest.items.length} SKU(s)</div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-bold text-slate-800 dark:text-slate-200 block">
                    Reason for Rejection / Recount Instructions:
                  </label>
                  <textarea
                    rows={5}
                    value={rejectNotes}
                    onChange={(e) => setRejectNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs"
                    required
                  />
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-100 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-end space-x-2 shrink-0">
              <button
                type="button"
                onClick={() => setRejectModalRequest(null)}
                className="px-4 py-2 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer"
              >
                Confirm Rejection
              </button>
            </div>
          </DraggableResizableModal>
        )}
    </DraggableResizableModal>
  );
};
