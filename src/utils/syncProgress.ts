import { OfflineMutation, SyncDrainProgress } from '../types';

export const IDLE_SYNC_PROGRESS: SyncDrainProgress = {
  phase: 'IDLE',
  totalQueued: 0,
  processedCount: 0,
  remainingCount: 0,
  percentage: 0,
  reconnectedFromOffline: false,
};

export type SyncFailureCategory =
  | 'AUTH_EXPIRED'
  | 'PERMISSION_DENIED'
  | 'REVISION_CONFLICT'
  | 'VALIDATION_ERROR'
  | 'NETWORK_OFFLINE'
  | 'SERVER_ERROR'
  | 'UNKNOWN';

export type SyncSuggestedAction = 'LOGIN' | 'REFRESH' | 'RETRY';

export interface SyncFailureDiagnostic {
  category: SyncFailureCategory;
  statusCode?: number;
  reasonTitle: string;
  reasonSummary: string;
  advice: string;
  relatedProcess: string;
  suggestedAction: SyncSuggestedAction;
  suggestedActionLabel: string;
}

export function describeOfflineMutation(
  mutation?: Pick<OfflineMutation, 'type' | 'payload'> | null
): string {
  if (!mutation) return 'Queued transaction';
  const payload = mutation.payload as Record<string, any> | undefined;

  switch (mutation.type) {
    case 'ISSUE_TRANSACTION': {
      const slip = payload?.issueDoc?.slipNumber;
      return slip ? `Issue Slip ${slip}` : 'Issue Transaction';
    }
    case 'DELIVERY_TRANSACTION': {
      const voucher = payload?.receivedDoc?.voucherNumber;
      return voucher ? `Goods Receipt ${voucher}` : 'Goods Receipt (GRN)';
    }
    case 'ADJUSTMENT_TRANSACTION': {
      const voucher = payload?.adjDoc?.voucherNumber;
      return voucher ? `Stock Adjustment ${voucher}` : 'Stock Adjustment';
    }
    case 'ADJUSTMENT_REQUEST': {
      const reqId = payload?.id;
      return reqId ? `Adjustment Request ${reqId}` : 'Adjustment Request';
    }
    case 'STOCK_UPDATE': {
      const sku = payload?.ItemID;
      return sku ? `Stock Item ${sku}` : 'Stock Item Update';
    }
    case 'STOCK_BATCH': {
      const count = Array.isArray(payload) ? payload.length : 0;
      return count > 0 ? `Batch Stock Update (${count} SKUs)` : 'Batch Stock Update';
    }
    case 'STOCK_DELETE':
      return typeof payload === 'string' && payload
        ? `Delete Stock ${payload}`
        : 'Stock Item Deletion';
    case 'DEPARTMENT_UPDATE':
      return payload?.DeptName ? `Department ${payload.DeptName}` : 'Department Update';
    case 'MANAGER_UPDATE':
      return payload?.ManagerName ? `Manager ${payload.ManagerName}` : 'Manager Update';
    case 'ADMIN_UPDATE':
      return 'User Directory Update';
    case 'BACKUP_UPDATE':
      return 'Backup Vault Sync';
    default:
      return 'Queued Transaction';
  }
}

export function summarizeMutationTypes(mutations: OfflineMutation[]): string {
  if (!Array.isArray(mutations) || mutations.length === 0) return '';
  const counts = new Map<string, number>();

  for (const m of mutations) {
    let label = 'Other';
    switch (m?.type) {
      case 'ISSUE_TRANSACTION':
        label = 'Issue';
        break;
      case 'DELIVERY_TRANSACTION':
        label = 'Receipt';
        break;
      case 'ADJUSTMENT_TRANSACTION':
      case 'ADJUSTMENT_REQUEST':
        label = 'Adjustment';
        break;
      case 'STOCK_UPDATE':
      case 'STOCK_BATCH':
      case 'STOCK_DELETE':
        label = 'Catalog';
        break;
      case 'DEPARTMENT_UPDATE':
      case 'MANAGER_UPDATE':
      case 'ADMIN_UPDATE':
        label = 'Org/Admin';
        break;
      case 'BACKUP_UPDATE':
        label = 'Backup';
        break;
    }
    counts.set(label, (counts.get(label) || 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([label, count]) => `${count} ${label}`)
    .join(' · ');
}

function classifyFailureCategory(params: {
  errorStatus?: number;
  errorMessage?: string;
  isAuthenticated?: boolean;
}): SyncFailureCategory {
  const { errorStatus, errorMessage = '', isAuthenticated = true } = params;
  const msg = errorMessage.toLowerCase();

  if (
    errorStatus === 401 ||
    !isAuthenticated ||
    msg.includes('authentication required') ||
    msg.includes('session expired') ||
    msg.includes('unauthorized') ||
    msg.includes('sign in')
  ) {
    return 'AUTH_EXPIRED';
  }

  if (
    errorStatus === 403 ||
    msg.includes('forbidden') ||
    msg.includes('superior admin') ||
    msg.includes('adm001') ||
    msg.includes('timed access') ||
    msg.includes('permission') ||
    msg.includes('only the superior')
  ) {
    return 'PERMISSION_DENIED';
  }

  if (
    errorStatus === 409 ||
    msg.includes('conflict') ||
    msg.includes('revision') ||
    msg.includes('stale') ||
    msg.includes('out of date')
  ) {
    return 'REVISION_CONFLICT';
  }

  if (
    errorStatus === 400 ||
    errorStatus === 422 ||
    msg.includes('invalid') ||
    msg.includes('validation') ||
    msg.includes('negative') ||
    msg.includes('insufficient') ||
    msg.includes('must be') ||
    msg.includes('required field') ||
    msg.includes('duplicate')
  ) {
    return 'VALIDATION_ERROR';
  }

  if (
    errorStatus === 0 ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('failed to fetch') ||
    msg.includes('unreachable') ||
    msg.includes('offline') ||
    msg.includes('connection')
  ) {
    return 'NETWORK_OFFLINE';
  }

  if ((typeof errorStatus === 'number' && errorStatus >= 500) || msg.includes('server error') || msg.includes('internal server')) {
    return 'SERVER_ERROR';
  }

  return 'UNKNOWN';
}

export function diagnoseSyncFailure(params: {
  errorMessage?: string;
  errorStatus?: number;
  mutationType?: OfflineMutation['type'];
  isAuthenticated?: boolean;
  currentUserId?: string;
}): SyncFailureDiagnostic {
  const { errorMessage, errorStatus, mutationType, isAuthenticated = true, currentUserId } = params;
  const category = classifyFailureCategory({ errorStatus, errorMessage, isAuthenticated });
  const rawDetail = errorMessage?.trim();

  switch (category) {
    case 'AUTH_EXPIRED':
      return {
        category,
        statusCode: errorStatus ?? 401,
        reasonTitle: 'Authentication Session Required',
        reasonSummary:
          rawDetail || 'Your login session expired or was signed out before this queued transaction could commit.',
        advice:
          'Open the Log In portal in the header, sign back in with your user account, then click Retry on the failed transaction.',
        relatedProcess: 'User Login Portal & Session Guard',
        suggestedAction: 'LOGIN',
        suggestedActionLabel: 'Open Log In',
      };

    case 'PERMISSION_DENIED': {
      let advice =
        'Your active role does not have server authorization for this change. Sign in with an authorized account or discard the queued change.';
      let relatedProcess = 'Role-Based Access Control (RBAC)';

      if (mutationType === 'STOCK_DELETE') {
        advice =
          'Deleting items from the Master Stock Sheet is restricted to Superior Admin (ADM001 Rachel Pickard). Sign in as ADM001 to retry, or discard this deletion.';
        relatedProcess = 'Master Stock Sheet · Delete Stock-Item (ADM001)';
      } else if (mutationType === 'ADJUSTMENT_TRANSACTION' || mutationType === 'ADJUSTMENT_REQUEST') {
        advice =
          'Physical stock adjustments require Superior Admin (ADM001) clearance or an active Timed Access Window. Request approval in Stock Adjustment Authorization Portal or ask ADM001 to grant timed access before retrying.';
        relatedProcess = 'Stock Adjustment Authorization Portal';
      } else if (mutationType === 'ADMIN_UPDATE' || mutationType === 'BACKUP_UPDATE') {
        advice =
          'User directory and backup vault commits require Superior Administration (ADM001). Sign in as ADM001 before retrying.';
        relatedProcess = 'Superior Administration';
      } else if (currentUserId && currentUserId !== 'ADM001') {
        advice =
          `Account ${currentUserId} lacks server permission for this action. Sign in as Superior Admin (ADM001) or ask an administrator to complete it via the corresponding module.`;
      }

      return {
        category,
        statusCode: errorStatus ?? 403,
        reasonTitle: 'Insufficient Role Permission',
        reasonSummary: rawDetail || 'The server denied this operation under role-based access rules.',
        advice,
        relatedProcess,
        suggestedAction: 'LOGIN',
        suggestedActionLabel: 'Switch Account',
      };
    }

    case 'REVISION_CONFLICT':
      return {
        category,
        statusCode: errorStatus ?? 409,
        reasonTitle: 'Server Revision Conflict',
        reasonSummary:
          rawDetail || 'Another workstation updated inventory quantities or records while this transaction was queued offline.',
        advice:
          'Click Retry below (or Refresh Data in the header first)—retrying pulls the latest server snapshot revision and re-merges this transaction via Last-Write-Wins.',
        relatedProcess: 'LWW Conflict Reconciliation & Snapshot Sync',
        suggestedAction: 'RETRY',
        suggestedActionLabel: 'Refresh & Retry',
      };

    case 'VALIDATION_ERROR': {
      let advice =
        'Review the item SKU, quantities, and required voucher fields against the current Master Stock Sheet, then refresh data or re-create the transaction.';
      let relatedProcess = 'Master Stock & Voucher Validation';

      if (mutationType === 'ISSUE_TRANSACTION') {
        advice =
          'Check available stock Qty on the Master Stock Sheet and Department details—another issue may have consumed stock while offline. Refresh data and re-submit from Issue Out Requests if balances changed.';
        relatedProcess = 'Issue Out Requests & Master Stock Sheet';
      } else if (mutationType === 'DELIVERY_TRANSACTION') {
        advice =
          'Check GRN voucher number, SKU IDs, and positive delivery quantities in Receive +, then refresh and retry or re-enter the delivery.';
        relatedProcess = 'Receive + (Single / Bulk Delivery)';
      } else if (mutationType === 'ADJUSTMENT_TRANSACTION' || mutationType === 'ADJUSTMENT_REQUEST') {
        advice =
          'Verify physical count, reason code, and SKU existence in Stock Adjustment before retrying or submitting a fresh adjustment slip.';
        relatedProcess = 'Stock Adjustment Workflow';
      } else if (mutationType === 'STOCK_UPDATE' || mutationType === 'STOCK_BATCH') {
        advice =
          'Verify SKU code, Category, Unit, and non-negative Qty / Reorder Level in Stock-Items -> Edit Stock Item, then retry.';
        relatedProcess = 'Stock-Items Management';
      }

      return {
        category,
        statusCode: errorStatus ?? 400,
        reasonTitle: 'Data or Business Rule Rejected',
        reasonSummary:
          rawDetail || 'The server rejected this transaction because one or more values failed inventory validation checks.',
        advice,
        relatedProcess,
        suggestedAction: 'REFRESH',
        suggestedActionLabel: 'Refresh Data',
      };
    }

    case 'NETWORK_OFFLINE':
      return {
        category,
        statusCode: errorStatus ?? 0,
        reasonTitle: 'Network or Connection Interrupted',
        reasonSummary:
          rawDetail || 'The connection to the inventory server dropped or timed out before confirmation was received.',
        advice:
          'Check your Wi-Fi / LAN connection and wait for the online indicator, then click Retry. Your transaction remains safely saved in the local offline queue.',
        relatedProcess: 'PWA Offline Queue & Background Sync',
        suggestedAction: 'RETRY',
        suggestedActionLabel: 'Retry Sync',
      };

    case 'SERVER_ERROR':
      return {
        category,
        statusCode: errorStatus ?? 500,
        reasonTitle: 'Temporary Server Save Failure',
        reasonSummary:
          rawDetail || `The inventory backend returned a server error${errorStatus ? ` (${errorStatus})` : ''} while saving.`,
        advice:
          'Wait a few seconds and click Retry to re-process this transaction. If it continues failing, refresh SQLite data or verify server health from Superior Administration.',
        relatedProcess: 'SQLite Persistence Engine',
        suggestedAction: 'RETRY',
        suggestedActionLabel: 'Retry Now',
      };

    default:
      return {
        category: 'UNKNOWN',
        statusCode: errorStatus,
        reasonTitle: 'Transaction Sync Interrupted',
        reasonSummary:
          rawDetail || 'This queued transaction could not be synchronized on the last attempt.',
        advice:
          'Try clicking Retry on the specific transaction below. If it repeats, click Refresh SQLite Data in the header and check the Movement Log or Master Stock Sheet.',
        relatedProcess: 'Offline Queue Reconciliation',
        suggestedAction: 'RETRY',
        suggestedActionLabel: 'Retry',
      };
  }
}

export type HeaderSyncBarTone = 'amber' | 'teal' | 'emerald' | 'rose';

export interface HeaderSyncBarPresentation {
  visible: boolean;
  tone: HeaderSyncBarTone;
  headline: string;
  detailLine: string;
  countsLine: string;
  queueBreakdown: string;
  percentage: number;
  processedCount: number;
  totalQueued: number;
  remainingCount: number;
  showIndeterminate: boolean;
  showRetryButton: boolean;
  showSyncNowButton: boolean;
  showDismissButton: boolean;
  hasErrors: boolean;
  failedCount: number;
  errorIndicatorLabel: string;
  failureDiagnostic: SyncFailureDiagnostic | null;
}

export function buildSyncProgressPresentation(params: {
  isOffline: boolean;
  syncStatus: string;
  pendingMutations: OfflineMutation[];
  syncProgress: SyncDrainProgress;
  isAuthenticated?: boolean;
  currentUserId?: string;
}): HeaderSyncBarPresentation {
  const {
    isOffline,
    syncStatus,
    pendingMutations,
    syncProgress,
    isAuthenticated = true,
    currentUserId,
  } = params;

  const safeQueue = Array.isArray(pendingMutations) ? pendingMutations : [];
  const queueBreakdown = summarizeMutationTypes(safeQueue);
  const failedMutations = safeQueue.filter((m) => m.status === 'FAILED');

  if (isOffline) {
    return {
      visible: false,
      tone: 'amber',
      headline: '',
      detailLine: '',
      countsLine: '',
      queueBreakdown: '',
      percentage: 0,
      processedCount: 0,
      totalQueued: safeQueue.length,
      remainingCount: safeQueue.length,
      showIndeterminate: false,
      showRetryButton: false,
      showSyncNowButton: false,
      showDismissButton: false,
      hasErrors: false,
      failedCount: failedMutations.length,
      errorIndicatorLabel: '',
      failureDiagnostic: null,
    };
  }

  const total = Math.max(syncProgress.totalQueued, safeQueue.length);
  const processed = Math.min(syncProgress.processedCount, total);
  const remaining =
    syncProgress.phase === 'COMPLETED'
      ? 0
      : Math.max(0, syncProgress.remainingCount || total - processed);

  const primaryFailed = failedMutations[0];
  const hasErrors = syncProgress.phase === 'FAILED' || failedMutations.length > 0;
  const failedCount =
    failedMutations.length > 0
      ? failedMutations.length
      : syncProgress.phase === 'FAILED'
      ? Math.max(1, syncProgress.failedCount ?? remaining)
      : 0;
  const errorIndicatorLabel =
    failedCount > 0 ? `${failedCount} Failed` : syncProgress.phase === 'FAILED' ? 'Sync Error' : '';

  const failureDiagnostic = hasErrors
    ? diagnoseSyncFailure({
        errorMessage: syncProgress.errorMessage || primaryFailed?.errorMessage,
        errorStatus: syncProgress.errorStatus ?? primaryFailed?.lastErrorStatus,
        mutationType: syncProgress.currentMutationType || primaryFailed?.type,
        isAuthenticated,
        currentUserId,
      })
    : null;

  if (syncProgress.phase === 'RECONNECTING') {
    return {
      visible: true,
      tone: 'amber',
      headline: 'Reconnecting — Preparing Offline Queue',
      detailLine:
        syncProgress.currentMutationLabel ||
        `Found ${total} queued transaction${total === 1 ? '' : 's'} to sync`,
      countsLine: `0 of ${total} processed · ${total} remaining`,
      queueBreakdown,
      percentage: Math.max(0, Math.min(100, syncProgress.percentage)),
      processedCount: 0,
      totalQueued: total,
      remainingCount: total,
      showIndeterminate: true,
      showRetryButton: false,
      showSyncNowButton: false,
      showDismissButton: false,
      hasErrors,
      failedCount,
      errorIndicatorLabel,
      failureDiagnostic,
    };
  }

  if (syncProgress.phase === 'SYNCING_STATE') {
    return {
      visible: true,
      tone: 'teal',
      headline: 'Reconnecting — Syncing Server Snapshot',
      detailLine:
        syncProgress.currentMutationLabel ||
        `Committing ${total} queued transaction${total === 1 ? '' : 's'} to server`,
      countsLine: `${processed} of ${total} processed · ${remaining} remaining`,
      queueBreakdown,
      percentage: Math.max(8, Math.min(100, syncProgress.percentage)),
      processedCount: processed,
      totalQueued: total,
      remainingCount: remaining,
      showIndeterminate: false,
      showRetryButton: false,
      showSyncNowButton: false,
      showDismissButton: false,
      hasErrors,
      failedCount,
      errorIndicatorLabel,
      failureDiagnostic,
    };
  }

  if (syncProgress.phase === 'REPLAYING') {
    return {
      visible: true,
      tone: 'teal',
      headline: 'Reconnecting — Processing Queued Transactions',
      detailLine: syncProgress.currentMutationLabel
        ? `Processing: ${syncProgress.currentMutationLabel}`
        : 'Replaying queued offline transactions...',
      countsLine: `${processed} of ${total} processed · ${remaining} remaining`,
      queueBreakdown,
      percentage: Math.max(5, Math.min(100, syncProgress.percentage)),
      processedCount: processed,
      totalQueued: total,
      remainingCount: remaining,
      showIndeterminate: false,
      showRetryButton: false,
      showSyncNowButton: false,
      showDismissButton: false,
      hasErrors,
      failedCount,
      errorIndicatorLabel,
      failureDiagnostic,
    };
  }

  if (syncProgress.phase === 'COMPLETED') {
    return {
      visible: true,
      tone: failedCount > 0 ? 'rose' : 'emerald',
      headline:
        failedCount > 0
          ? 'Partial Sync Complete — Action Needed'
          : 'Back Online — Queue Sync Complete',
      detailLine:
        failedCount > 0
          ? `${failedCount} transaction${failedCount === 1 ? '' : 's'} still need attention`
          : `Reconciled all ${total} queued transaction${total === 1 ? '' : 's'}`,
      countsLine:
        failedCount > 0
          ? `${processed} synced · ${failedCount} failed`
          : `${total} of ${total} processed · 0 remaining`,
      queueBreakdown: failedCount > 0 ? queueBreakdown : '',
      percentage: failedCount > 0 ? Math.max(10, Math.round((processed / Math.max(1, total)) * 100)) : 100,
      processedCount: total,
      totalQueued: total,
      remainingCount: failedCount,
      showIndeterminate: false,
      showRetryButton: failedCount > 0 && isAuthenticated,
      showSyncNowButton: false,
      showDismissButton: failedCount === 0,
      hasErrors: failedCount > 0,
      failedCount,
      errorIndicatorLabel,
      failureDiagnostic,
    };
  }

  if (syncProgress.phase === 'FAILED') {
    return {
      visible: true,
      tone: 'rose',
      headline: 'Reconnection Sync Paused',
      detailLine:
        syncProgress.errorMessage ||
        primaryFailed?.errorMessage ||
        'Could not finish syncing queued offline transactions.',
      countsLine: `${processed} of ${total} processed · ${remaining} remaining`,
      queueBreakdown,
      percentage: Math.max(0, Math.min(100, syncProgress.percentage)),
      processedCount: processed,
      totalQueued: total,
      remainingCount: remaining,
      showIndeterminate: false,
      showRetryButton: isAuthenticated,
      showSyncNowButton: false,
      showDismissButton: false,
      hasErrors: true,
      failedCount: Math.max(1, failedCount),
      errorIndicatorLabel: failedCount > 0 ? `${failedCount} Failed` : 'Sync Failed',
      failureDiagnostic,
    };
  }

  if (failedMutations.length > 0) {
    const isDraining = syncStatus === 'DRAINING';
    const firstFailedLabel = describeOfflineMutation(primaryFailed);
    return {
      visible: true,
      tone: isDraining ? 'teal' : 'rose',
      headline: isDraining
        ? 'Retrying Failed Transactions'
        : isAuthenticated
        ? 'Sync Attention Needed — Failed Transactions'
        : 'Sign In to Retry Failed Transactions',
      detailLine:
        primaryFailed?.errorMessage ||
        `${firstFailedLabel} could not finish syncing`,
      countsLine: `0 of ${safeQueue.length} processed · ${failedMutations.length} failed`,
      queueBreakdown,
      percentage: isDraining ? 15 : 0,
      processedCount: 0,
      totalQueued: safeQueue.length,
      remainingCount: safeQueue.length,
      showIndeterminate: isDraining,
      showRetryButton: !isDraining && isAuthenticated,
      showSyncNowButton: false,
      showDismissButton: false,
      hasErrors: true,
      failedCount: failedMutations.length,
      errorIndicatorLabel: `${failedMutations.length} Failed`,
      failureDiagnostic,
    };
  }

  if (safeQueue.length > 0) {
    const isDraining = syncStatus === 'DRAINING';
    const nextLabel = describeOfflineMutation(safeQueue[0]);
    return {
      visible: true,
      tone: isDraining ? 'teal' : 'amber',
      headline: isDraining
        ? 'Reconnecting — Processing Queued Transactions'
        : isAuthenticated
        ? 'Back Online — Queued Transactions Ready'
        : 'Back Online — Sign In to Sync Queue',
      detailLine: isDraining
        ? `Processing: ${nextLabel}`
        : isAuthenticated
        ? `Next queued: ${nextLabel}`
        : `${safeQueue.length} offline transaction${safeQueue.length === 1 ? '' : 's'} waiting for authentication`,
      countsLine: `0 of ${safeQueue.length} processed · ${safeQueue.length} remaining`,
      queueBreakdown,
      percentage: isDraining ? 10 : 0,
      processedCount: 0,
      totalQueued: safeQueue.length,
      remainingCount: safeQueue.length,
      showIndeterminate: isDraining,
      showRetryButton: false,
      showSyncNowButton: !isDraining && isAuthenticated,
      showDismissButton: false,
      hasErrors: false,
      failedCount: 0,
      errorIndicatorLabel: '',
      failureDiagnostic: null,
    };
  }

  return {
    visible: false,
    tone: 'emerald',
    headline: '',
    detailLine: '',
    countsLine: '',
    queueBreakdown: '',
    percentage: 0,
    processedCount: 0,
    totalQueued: 0,
    remainingCount: 0,
    showIndeterminate: false,
    showRetryButton: false,
    showSyncNowButton: false,
    showDismissButton: false,
    hasErrors: false,
    failedCount: 0,
    errorIndicatorLabel: '',
    failureDiagnostic: null,
  };
}
