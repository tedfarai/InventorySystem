import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Lock,
  LogIn,
  Search,
  AlertTriangle,
  CheckSquare,
  FolderOpen,
  FileSpreadsheet,
  Shield,
  Layers,
  Building2,
  Crown,
  ExternalLink,
  SlidersHorizontal,
  LockKeyhole,
  Database,
  History,
  RefreshCw,
  Package,
  ChevronDown,
  ChevronRight,
  Calendar,
  Truck,
  Coins,
  FileText,
} from 'lucide-react';
import {
  StockItem,
  MovementLogEntry,
  AdminUser,
  Department,
  Manager,
  IssuedDocument,
  ReceivedDocument,
  AdjustmentDocument,
  IssueCartItem,
  AdjustmentReasonCode,
  BackupSnapshot,
  BackupType,
  BackupProtocolPolicy,
  StockAdjustmentRequest,
  TimedAccessWindow,
  CurrencyCode,
  ItemCategory,
} from '../../types';
import { searchStockItems } from '../../utils/searchEngine';
import { groupMovementLogsByItem } from '../../utils/movementLogIndex';
import { MasterStockSheetSkeleton } from '../common/SkeletonLoader';
import { MovementQtyDisplay } from '../common/MovementQtyDisplay';
import { LoginDialog } from './LoginDialog';
import { NavigationDialog } from './NavigationDialog';
import { ProcurementOperationsDialog, ProcurementTabType } from './ProcurementOperationsDialog';
import { PreviewConfirmationModal } from './PreviewConfirmationModal';
import { ReceivedPdfPreviewModal } from './ReceivedPdfPreviewModal';
import { StockSearchBar } from './StockSearchBar';
import { UserManagementModal } from './UserManagementModal';
import { MasterFolderConfigModal } from './MasterFolderConfigModal';
import { DocumentViewerModal, DisplayableDocument } from './DocumentViewerModal';
import { IssuedDocumentsArchiveModal } from './IssuedDocumentsArchiveModal';
import { BackupRecoveryModal } from './BackupRecoveryModal';
import { StockAdjustmentRequestModal } from './StockAdjustmentRequestModal';
import { SuperiorAdminAdjustmentManagerModal } from './SuperiorAdminAdjustmentManagerModal';
import { AdminDashboardView } from './AdminDashboardView';
import { BulkStockActionsBar } from './BulkStockActionsBar';
import { BulkBatchUpdateModal } from './BulkBatchUpdateModal';
import { BulkDeleteConfirmationModal } from './BulkDeleteConfirmationModal';
import { BulkDeliveryConfirmationModal, BulkDeliveryReviewItem } from './BulkDeliveryConfirmationModal';
import { BulkIssueVoucherModal } from './BulkIssueVoucherModal';
import { LowStockWarningOverlay } from './LowStockWarningOverlay';
import { StockItemContextMenuModal } from './StockItemContextMenuModal';
import {
  TableViewOptionsMenu,
  loadSavedColumnVisibility,
  countHiddenColumns,
  ColumnVisibilityState,
} from './TableViewOptionsMenu';
import { useToast } from '../../context/ToastContext';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { useWriteGuard } from '../../hooks/useWriteGuard';
import { SearchHighlightText } from '../common/SearchHighlightText';
import { formatCurrency, convertCurrency } from '../../utils/currencyUtils';
import { UsageTrendIndicator } from '../common/UsageTrendIndicator';
import type { VoucherPdfFile } from '../../utils/voucherPdfGenerator';
import { analyzeReorderInventory } from '../../utils/reorderInventoryAnalysis';
import type { ReorderItemAnalysis } from '../../utils/reorderInventoryAnalysis';
import { authApi } from '../../api/inventoryApi';
import {
  countAllowedPermissions,
  hasPermission,
} from '../../utils/userPermissions';
import {
  resolveMovementDocumentFromLog,
  countSlipItemsForMovementLog,
} from '../../utils/movementDocumentResolver';

const ReorderReportModal = React.lazy(() => import('./ReorderReportModal').then((module) => ({ default: module.ReorderReportModal })));
const PurchaseRequisitionModal = React.lazy(() => import('./PurchaseRequisitionModal').then((module) => ({ default: module.PurchaseRequisitionModal })));
const BulkStockImportWizard = React.lazy(() => import('./BulkStockImportWizard').then((module) => ({ default: module.BulkStockImportWizard })));

interface ExcelSimulatorProps {
  masterFolderPath: string;
  onUpdateMasterFolderPath: (path: string) => void;
  stockItems: StockItem[];
  movementLogs: MovementLogEntry[];
  admins: AdminUser[];
  departments: Department[];
  issuedDocs: IssuedDocument[];
  receivedDocs: ReceivedDocument[];
  adjustmentDocs?: AdjustmentDocument[];
  currentUser: AdminUser | null;
  setCurrentUser: (user: AdminUser | null) => void;
  adjustmentRequests?: StockAdjustmentRequest[];
  activeTimedWindow?: TimedAccessWindow | null;
  onCreateAdjustmentRequest?: (request: Omit<StockAdjustmentRequest, 'id' | 'createdAt' | 'status'>) => StockAdjustmentRequest | Promise<StockAdjustmentRequest>;
  onApproveAndExecuteRequest?: (requestId: string, adminNotes: string) => void | AdjustmentDocument | Promise<AdjustmentDocument | undefined | void>;
  onGrantTimedAccess?: (requestId: string, durationMinutes: number, adminNotes: string) => void;
  onRevokeTimedAccess?: (requestId: string) => void;
  onRejectRequest?: (requestId: string, adminNotes: string) => void;
  onSaveDelivery: (itemId: string, addQty: number, deliveryNoteRef?: string, supplier?: string, unitPrice?: number) => Promise<ReceivedDocument | void> | ReceivedDocument | void;
  onSaveBulkDeliveries?: (
    deliveries: { itemId: string; addQty: number; supplier?: string; unitPrice?: number; currency?: CurrencyCode }[],
    deliveryNoteRef?: string,
    defaultSupplier?: string,
    targetDept?: Department
  ) => Promise<ReceivedDocument | void> | ReceivedDocument | void;
  onSaveAdjustment?: (adjData: {
    itemId: string;
    physicalQty: number;
    reasonCode: AdjustmentReasonCode;
    reasonLabel: string;
    countRef: string;
    notes: string;
    requestId?: string;
    unitPrice?: number;
    currency?: CurrencyCode;
  }) => Promise<{ success: boolean; allAdjusted?: boolean; voucherNumber?: string; error?: string; doc?: AdjustmentDocument } | void> | void;
  onExecuteIssue: (
    dept: Department,
    cart: IssueCartItem[],
    options?: { slipPrefix?: 'SLIP' | 'SIV'; customRef?: string; voucherTitle?: string }
  ) => Promise<IssuedDocument> | IssuedDocument;
  onAddNewStockItem: (item: StockItem) => void;
  onAddBulkStockItems: (items: StockItem[]) => Promise<void>;
  onUpdateStockItemName: (itemId: string, newName: string) => void;
  onUpdateStockItem?: (updatedItem: StockItem) => void;
  onDeleteStockItem?: (itemId: string) => void;
  onAddDepartment: (dept: Department) => void;
  onUpdateDepartment: (dept: Department) => void;
  onDeleteDepartment: (deptId: string) => void;
  managers?: Manager[];
  onAddManager?: (mgr: Manager) => void;
  onUpdateManager?: (mgr: Manager) => void;
  onDeleteManager?: (mgrId: string) => void;
  onAddAdmin?: (admin: AdminUser, password: string) => Promise<void>;
  onUpdateAdmin?: (admin: AdminUser) => Promise<void>;
  onResetAdminPassword?: (issuerId: string, password: string) => Promise<void>;
  onDeleteAdmin?: (issuerId: string) => void;
  backups?: BackupSnapshot[];
  backupPolicy?: BackupProtocolPolicy;
  onCreateBackup?: (type: BackupType, description: string) => BackupSnapshot | Promise<BackupSnapshot>;
  onRestoreBackup?: (snapshot: BackupSnapshot) => void;
  onImportBackup?: (importedData: any) => boolean | Promise<boolean>;
  onDeleteBackup?: (snapId: string) => void;
  onPruneBackups?: (retentionDays?: number) => void;
  externalAction?: {
    type: 'NAVIGATE_SHEET' | 'OPEN_TAB' | 'OPEN_MODAL' | 'NAVIGATE_APP_TAB';
    sheet?: 'Master_Stock' | 'Movement_Log' | 'Adjustment_Hub' | 'Admin_Config';
    tab?: ProcurementTabType;
    subMode?: 'single' | 'bulkQueue' | 'bulkGrid';
    modal?: string;
  } | null;
  onClearExternalAction?: () => void;
  onActiveSheetChange?: (sheet: 'Master_Stock' | 'Movement_Log' | 'Adjustment_Hub' | 'Admin_Config') => void;
  onOpenLogin?: () => void;
  isLoading?: boolean;
}

export const ExcelSimulator: React.FC<ExcelSimulatorProps> = ({
  masterFolderPath = 'C:\\Stationery & Cleaning',
  onUpdateMasterFolderPath = () => {},
  stockItems = [],
  movementLogs = [],
  admins = [],
  departments = [],
  issuedDocs = [],
  receivedDocs = [],
  adjustmentDocs = [],
  currentUser,
  setCurrentUser,
  onOpenLogin,
  adjustmentRequests = [],
  activeTimedWindow = null,
  onCreateAdjustmentRequest = (_req: any) => ({} as any),
  onApproveAndExecuteRequest = (_reqId: string, _notes: string) => {},
  onGrantTimedAccess = (_reqId: string, _mins: number, _notes: string) => {},
  onRevokeTimedAccess = (_reqId: string) => {},
  onRejectRequest = (_reqId: string, _notes: string) => {},
  onSaveDelivery,
  onSaveBulkDeliveries,
  onSaveAdjustment,
  onExecuteIssue,
  onAddNewStockItem,
  onAddBulkStockItems,
  onUpdateStockItemName,
  onUpdateStockItem,
  onDeleteStockItem,
  onAddDepartment,
  onUpdateDepartment,
  onDeleteDepartment,
  managers = [],
  onAddManager,
  onUpdateManager,
  onDeleteManager,
  onAddAdmin,
  onUpdateAdmin,
  onResetAdminPassword,
  onDeleteAdmin,
  backups = [],
  backupPolicy = {
    scheduleFrequency: 'Hourly Differential + Mon-Fri 16:30 COB + Automatic On-Transaction',
    retentionDays: 30,
    autoBackupOnTransaction: true,
    hourlyDifferential: true,
    dailyFullBackupTime: 'Mon - Fri at 16:30 (Close of Business Full Master Backup)',
    offsiteMirrorProtocol: 'Daily Synchronized Encrypted Archive (NAS / Cloud Mirror)',
    rpoMinutes: 0,
    rtoMinutes: 3,
    backupDirectory: 'C:\\Stationery & Cleaning\\Backups\\',
    encryptionMode: 'AES-256 Workbook Archive Packaging',
  },
  onCreateBackup = () => ({} as any),
  onRestoreBackup = () => {},
  onImportBackup = () => false,
  externalAction,
  onClearExternalAction,
  onActiveSheetChange,
  isLoading = false,
}) => {
  const safeStockItems = Array.isArray(stockItems) ? stockItems : [];
  const safeMovementLogs = Array.isArray(movementLogs) ? movementLogs : [];
  const safeAdmins = Array.isArray(admins) ? admins : [];
  const safeDepartments = Array.isArray(departments) ? departments : [];
  const safeManagers = Array.isArray(managers) ? managers : [];
  const safeBackups = Array.isArray(backups) ? backups : [];
  const safeAdjustmentRequests = Array.isArray(adjustmentRequests) ? adjustmentRequests : [];
  const safeIssuedDocs = Array.isArray(issuedDocs) ? issuedDocs : [];
  const safeReceivedDocs = Array.isArray(receivedDocs) ? receivedDocs : [];
  const safeAdjustmentDocs = Array.isArray(adjustmentDocs) ? adjustmentDocs : [];
  const { showToast } = useToast();
  const addToast = ({ title, message, type }: { title: string; message?: string; type?: 'success' | 'error' | 'warning' | 'info' }) => {
    showToast(title, type, message);
  };

  // Write-guard: intercepts write actions while logged out and opens login modal
  const openLoginFn = onOpenLogin ?? (() => setActiveModal('login'));
  const { guardWrite } = useWriteGuard(currentUser, openLoginFn);
  const pendingReplenishmentItemIds = Array.from(
    new Set(
      safeAdjustmentRequests
        .filter((r) => r.status === 'PENDING')
        .flatMap((r) => (Array.isArray(r.items) ? r.items.map((item) => item.ItemID) : []))
    )
  );
  const [activeSheet, setActiveSheet] = useState<'Master_Stock' | 'Movement_Log' | 'Adjustment_Hub' | 'Admin_Config'>('Master_Stock');
  const [activeModal, setActiveModal] = useState<
    | 'none'
    | 'login'
    | 'navigation'
    | 'procurement'
    | 'preview'
    | 'docPreview'
    | 'receivedDocPreview'
    | 'issuedArchive'
    | 'userManagement'
    | 'backupRecovery'
    | 'adjustmentRequests'
    | 'superiorAdjustmentManager'
    | 'reorderReport'
  >('none');
  const [procurementInitialTab, setProcurementInitialTab] = useState<ProcurementTabType>('departments');
  const [procurementInitialItemId, setProcurementInitialItemId] = useState<string | undefined>(undefined);
  const [procurementInitialItemIds, setProcurementInitialItemIds] = useState<string[] | undefined>(undefined);
  const [procurementInitialDeliveryMode, setProcurementInitialDeliveryMode] = useState<'single' | 'bulkQueue' | 'bulkGrid' | undefined>(undefined);
  const [selectedUserIdForModal, setSelectedUserIdForModal] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<ItemCategory[]>([]);
  const [stockStatusFilter, setStockStatusFilter] = useState<import('../../utils/searchEngine').StockStatusFilter>('All');
  const [skuRangeFrom, setSkuRangeFrom] = useState('');
  const [skuRangeTo, setSkuRangeTo] = useState('');

  // Table Column Visibility State (Persisted in localStorage)
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>(() => loadSavedColumnVisibility());
  const visibleColCount =
    3 + // Checkbox, ItemID (Col A), ItemName (Col B)
    (columnVisibility.rowNumber ? 1 : 0) +
    (columnVisibility.category ? 1 : 0) +
    1 + // Available Qty (Col D)
    (columnVisibility.reorderLevel ? 1 : 0) +
    (columnVisibility.unitPrice ? 1 : 0) +
    (columnVisibility.stockStatus ? 1 : 0);

  // Master Folder & Movement Log Document Viewer State
  const [showFolderConfigModal, setShowFolderConfigModal] = useState(false);
  const [showStockImportWizard, setShowStockImportWizard] = useState(false);
  const [selectedMovementDoc, setSelectedMovementDoc] = useState<DisplayableDocument | null>(null);
  const [selectedMovementPdfFile, setSelectedMovementPdfFile] = useState<VoucherPdfFile | null>(null);
  const [movementSearchQuery, setMovementSearchQuery] = useState('');
  const [movementTypeFilter, setMovementTypeFilter] = useState<'ALL' | 'DELIVERY' | 'ISSUE' | 'ADJUSTMENT'>('ALL');
  const [securityAlert, setSecurityAlert] = useState<string | null>(null);

  // Right-Click Context Menu State for Stock Items
  const [contextMenuItem, setContextMenuItem] = useState<StockItem | null>(null);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [isContextMenuOpen, setIsContextMenuOpen] = useState(false);
  const [activeReceivingList, setActiveReceivingList] = useState<{ ItemID: string; ItemName: string }[]>([]);
  const [activeAdjustmentList, setActiveAdjustmentList] = useState<{ ItemID: string; ItemName: string }[]>([]);

  // Expandable Master Stock Rows State
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(new Set());

  const movementLogsByItem = React.useMemo(() => {
    const grouped = groupMovementLogsByItem(safeMovementLogs);
    grouped.forEach((logs) => logs.sort((a, b) => (b.Timestamp > a.Timestamp ? 1 : -1)));
    return grouped;
  }, [safeMovementLogs]);

  const handleToggleExpandRow = (itemId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const getLastSupplierForItem = (item: StockItem): string => {
    if (item.LastSupplier && item.LastSupplier.trim()) return item.LastSupplier;
    const docWithItem = safeReceivedDocs.find((d) => d.items?.some((i) => i.ItemID === item.ItemID));
    if (docWithItem?.supplier && docWithItem.supplier.trim()) return docWithItem.supplier;
    const matchedItem = docWithItem?.items?.find((i) => i.ItemID === item.ItemID);
    if (matchedItem?.Supplier && matchedItem.Supplier.trim()) return matchedItem.Supplier;
    if (item.Category === 'Stationery') return 'Paramount Paper & Stationery Co.';
    if (item.Category === 'Cleaning') return 'Hygiene Supplies Direct Ltd';
    return 'Prime Commercial Merchants';
  };

  const getLastReceivedDateForItem = (item: StockItem): string => {
    if (item.LastReceivedDate && item.LastReceivedDate.trim()) return item.LastReceivedDate;
    const deliveryLog = safeMovementLogs
      .filter((l) => l.ItemID === item.ItemID && l.Type === 'DELIVERY')
      .sort((a, b) => (b.Timestamp > a.Timestamp ? 1 : -1))[0];
    if (deliveryLog?.Timestamp) return deliveryLog.Timestamp;
    const doc = safeReceivedDocs.find((d) => d.items?.some((i) => i.ItemID === item.ItemID));
    if (doc?.timestamp) return doc.timestamp;
    return 'Initial Stock Setup';
  };

  const getItemHistoryLogs = (itemId: string): MovementLogEntry[] => {
    return movementLogsByItem.get(itemId) ?? [];
  };

  const handleRowContextMenu = (e: React.MouseEvent, item: StockItem) => {
    e.preventDefault();
    if (!selectedStockItemIds.includes(item.ItemID)) {
      setSelectedStockItemIds([item.ItemID]);
    }
    setContextMenuItem(item);
    setContextMenuPos(null);
    setIsContextMenuOpen(true);
  };

  const handleAddToListFromContext = (
    targetProcess: 'receiving' | 'issue' | 'editing' | 'adjustment',
    items: StockItem[]
  ) => {
    if (targetProcess === 'receiving') {
      setActiveReceivingList((prev) => {
        const existingIds = new Set(prev.map((p) => p.ItemID));
        const newOnes = items.filter((i) => !existingIds.has(i.ItemID)).map((i) => ({ ItemID: i.ItemID, ItemName: i.ItemName }));
        return [...prev, ...newOnes];
      });
      setProcurementInitialItemIds((prev) => Array.from(new Set([...prev, ...items.map((i) => i.ItemID)])));
      addToast({
        title: 'Added to Receiving List',
        message: `Added ${items.length} item(s) to the active Receiving Manifest queue.`,
        type: 'success',
      });
    } else if (targetProcess === 'issue') {
      const newCartItems: IssueCartItem[] = items.map((i) => ({
        ItemID: i.ItemID,
        ItemName: i.ItemName,
        Category: i.Category,
        AvailableQty: i.Qty,
        RequestedQty: 1,
      }));
      setTempIssueCart((prev) => {
        const existingIds = new Set(prev.map((c) => c.ItemID));
        const filteredNew = newCartItems.filter((c) => !existingIds.has(c.ItemID));
        return [...prev, ...filteredNew];
      });
      addToast({
        title: 'Added to Issue Requisition Cart',
        message: `Added ${items.length} item(s) to the active Requisition Issue Cart.`,
        type: 'success',
      });
    } else if (targetProcess === 'editing') {
      setSelectedStockItemIds((prev) => Array.from(new Set([...prev, ...items.map((i) => i.ItemID)])));
      addToast({
        title: 'Added to Batch Edit Selection',
        message: `Added ${items.length} item(s) to the current batch editing selection.`,
        type: 'success',
      });
    } else if (targetProcess === 'adjustment') {
      setActiveAdjustmentList((prev) => {
        const existingIds = new Set(prev.map((p) => p.ItemID));
        const newOnes = items.filter((i) => !existingIds.has(i.ItemID)).map((i) => ({ ItemID: i.ItemID, ItemName: i.ItemName }));
        return [...prev, ...newOnes];
      });
      setProcurementInitialItemIds((prev) => Array.from(new Set([...prev, ...items.map((i) => i.ItemID)])));
      addToast({
        title: 'Added to Adjustment Draft',
        message: `Added ${items.length} item(s) to the active physical stock adjustment draft.`,
        type: 'success',
      });
    }
  };

  const handleBulkAdjustmentFromContext = (targetItems: StockItem[]) => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canDirectAdjust && !canSubmitAdjustReq) {
      showToast('Permission Restricted', 'error', 'Your account does not have stock adjustment permissions.');
      return;
    }
    const itemIds = targetItems.map((i) => i.ItemID);
    setSelectedStockItemIds(itemIds);
    setProcurementInitialTab('adjustment');
    if (targetItems.length > 0) {
      setProcurementInitialItemId(targetItems[0].ItemID);
      setProcurementInitialItemIds(itemIds);
    }
    setActiveModal('procurement');
  };

  const handleBulkStockEditFromContext = (targetItems: StockItem[]) => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canEditStock) {
      showToast('Permission Restricted', 'error', 'Your account is restricted from editing stock items.');
      return;
    }
    setSelectedStockItemIds(targetItems.map((i) => i.ItemID));
    setShowBatchUpdateModal(true);
  };

  const handleQuickReceiveFromContext = (targetItems: StockItem[], mode: 'single' | 'bulkGrid') => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canReceiveStock) {
      showToast('Permission Restricted', 'error', 'Your account is restricted from receiving stock deliveries.');
      return;
    }
    setProcurementInitialTab('delivery');
    setProcurementInitialDeliveryMode(mode);
    if (mode === 'bulkGrid') {
      const ids = targetItems.map((i) => i.ItemID);
      setProcurementInitialItemIds(ids);
      setProcurementInitialItemId(ids[0]);
    } else {
      setProcurementInitialItemId(targetItems[0]?.ItemID);
      setProcurementInitialItemIds([targetItems[0]?.ItemID]);
    }
    setActiveModal('procurement');
  };

  const handleQuickIssueFromContext = (targetItems: StockItem[]) => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canIssueStock) {
      showToast('Permission Restricted', 'error', 'Your account is restricted from issuing stock.');
      return;
    }
    setProcurementInitialTab('issue');
    const ids = targetItems.map((i) => i.ItemID);
    setProcurementInitialItemId(ids[0]);
    setProcurementInitialItemIds(ids);
    setActiveModal('procurement');
  };

  const handleQuickEditFromContext = (item: StockItem) => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canEditStock) {
      showToast('Permission Restricted', 'error', 'Your account is restricted from editing stock items.');
      return;
    }
    setProcurementInitialTab('editStockItem');
    setProcurementInitialItemId(item.ItemID);
    setProcurementInitialItemIds([item.ItemID]);
    setActiveModal('procurement');
  };

  const handleExportItemFromContext = (targetItems: StockItem[]) => {
    if (currentUser && !canExportReports) {
      showToast('Permission Restricted', 'error', 'Your account is restricted from exporting stock reports.');
      return;
    }
    if (!targetItems.length) return;
    const headers = ['ItemID', 'ItemName', 'Category', 'Qty', 'Unit', 'ReorderLevel', 'StockStatus'];
    const rows = targetItems.map((item) => {
      const isOos = (item.Qty || 0) <= 0;
      const isLow = (item.Qty || 0) <= (item.ReorderLevel || 10);
      const status = isOos ? 'Out of Stock' : isLow ? 'Low Stock' : 'Optimal Stock';
      return [
        item.ItemID,
        `"${(item.ItemName || '').replace(/"/g, '""')}"`,
        item.Category,
        item.Qty,
        item.Unit,
        item.ReorderLevel,
        status,
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    const filename =
      targetItems.length === 1
        ? `Stock_Export_${targetItems[0].ItemID}_${new Date().toISOString().slice(0, 10)}.csv`
        : `Stock_Export_Selected_${targetItems.length}_Items_${new Date().toISOString().slice(0, 10)}.csv`;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast('Export Completed', 'success', `Exported ${targetItems.length} item(s) to CSV`);
  };

  const handleQuickAdjustFromContext = (item: StockItem) => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canDirectAdjust && !canSubmitAdjustReq) {
      showToast('Permission Restricted', 'error', 'Your account does not have stock adjustment permissions.');
      return;
    }
    setProcurementInitialTab('adjustment');
    setProcurementInitialItemId(item.ItemID);
    setProcurementInitialItemIds([item.ItemID]);
    setActiveModal('procurement');
    setSelectedStockItemIds([item.ItemID]);
  };

  // Superior Admin & granular permission checks
  const isSuperiorAdmin = currentUser?.IssuerID === 'ADM001';
  const canCreateStock = hasPermission(currentUser, 'createStockItems');
  const canEditStock = hasPermission(currentUser, 'editStockItems');
  const canDeleteStock = hasPermission(currentUser, 'deleteStockItems');
  const canReceiveStock = hasPermission(currentUser, 'receiveStock');
  const canIssueStock = hasPermission(currentUser, 'issueStock');
  const canDirectAdjust = hasPermission(currentUser, 'directStockAdjustment');
  const canSubmitAdjustReq = hasPermission(currentUser, 'submitAdjustmentRequests');
  const canApproveAdjustReq = hasPermission(currentUser, 'approveAdjustmentRequests');
  const canManageOrg = hasPermission(currentUser, 'manageOrganization');
  const canManageBackups = hasPermission(currentUser, 'manageBackups');
  const canExportReports = hasPermission(currentUser, 'exportReports');

  const isProcurementTabPermitted = (tab: ProcurementTabType): boolean => {
    switch (tab) {
      case 'createStock':
        return canCreateStock;
      case 'editStockItem':
        return canEditStock || canDeleteStock;
      case 'delivery':
        return canReceiveStock;
      case 'issue':
        return canIssueStock;
      case 'departments':
        return canManageOrg;
      case 'adjustment':
        return true;
      default:
        return true;
    }
  };

  // Listen to external sidebar actions
  React.useEffect(() => {
    if (!externalAction) return;

    if (externalAction.type === 'NAVIGATE_SHEET' && externalAction.sheet) {
      if (externalAction.sheet === 'Admin_Config' && !isSuperiorAdmin) {
        showToast('Permission Restricted', 'error', 'User Accounts & Config are restricted to Superior Admin.');
      } else if (externalAction.sheet === 'Adjustment_Hub' && !canApproveAdjustReq) {
        showToast('Permission Restricted', 'error', 'Adjustment Hub requires approval permissions.');
      } else {
        setActiveSheet(externalAction.sheet);
      }
    } else if (externalAction.type === 'OPEN_TAB' && externalAction.tab) {
      if (!isProcurementTabPermitted(externalAction.tab)) {
        showToast('Permission Restricted', 'error', 'This operation is restricted for your user account.');
      } else {
        setProcurementInitialTab(externalAction.tab);
        setProcurementInitialItemId(undefined);
        setProcurementInitialItemIds(undefined);
        setProcurementInitialDeliveryMode(externalAction.subMode);
        setActiveModal('procurement');
      }
    } else if (externalAction.type === 'OPEN_MODAL' && externalAction.modal) {
      if (externalAction.modal === 'folderConfig') {
        if (isSuperiorAdmin) setShowFolderConfigModal(true);
        else showToast('Permission Restricted', 'error', 'File repository paths are restricted to Superior Admin.');
      } else if (externalAction.modal === 'backupRecovery') {
        handleOpenBackupRecovery();
      } else if (externalAction.modal === 'userManagement' && !isSuperiorAdmin) {
        showToast('Permission Restricted', 'error', 'User permissions management is restricted to Superior Admin.');
      } else if (externalAction.modal === 'superiorAdjustmentManager' && !canApproveAdjustReq) {
        setActiveModal('adjustmentRequests');
      } else if (externalAction.modal === 'issuedArchive') {
        setActiveModal('issuedArchive');
      } else {
        setActiveModal(externalAction.modal as any);
      }
    }

    if (onClearExternalAction) {
      onClearExternalAction();
    }
  }, [externalAction, onClearExternalAction, isSuperiorAdmin, canApproveAdjustReq, canCreateStock, canEditStock, canDeleteStock, canReceiveStock, canIssueStock, canManageOrg, canManageBackups]);

  // Guard Admin_Config & Adjustment_Hub sheets
  React.useEffect(() => {
    if (activeSheet === 'Admin_Config' && !isSuperiorAdmin) {
      setActiveSheet('Master_Stock');
    } else if (activeSheet === 'Adjustment_Hub' && !canApproveAdjustReq) {
      setActiveSheet('Master_Stock');
    }
  }, [currentUser, isSuperiorAdmin, canApproveAdjustReq, activeSheet]);

  // Sync active sheet changes with parent application
  React.useEffect(() => {
    onActiveSheetChange?.(activeSheet);
  }, [activeSheet, onActiveSheetChange]);

  const handleSheetTabClick = (sheet: 'Master_Stock' | 'Movement_Log' | 'Adjustment_Hub' | 'Admin_Config') => {
    if (sheet === 'Admin_Config' && !isSuperiorAdmin) {
      if (!currentUser) {
        if (onOpenLogin) onOpenLogin();
        else setActiveModal('login');
        return;
      }
      showToast('Access Restricted', 'error', 'Admin_Config is restricted to Superior Admin (ADM001).');
      return;
    }
    if (sheet === 'Adjustment_Hub' && !canApproveAdjustReq) {
      if (!currentUser) {
        if (onOpenLogin) onOpenLogin();
        else setActiveModal('login');
        return;
      }
      showToast('Access Restricted', 'error', 'Adjustment_Hub requires adjustment approval permission.');
      return;
    }
    setActiveSheet(sheet);
  };

  // Determine available sheet tabs
  const availableSheets: ('Master_Stock' | 'Movement_Log' | 'Adjustment_Hub' | 'Admin_Config')[] =
    isSuperiorAdmin
      ? ['Master_Stock', 'Movement_Log', 'Adjustment_Hub', 'Admin_Config']
      : canApproveAdjustReq
      ? ['Master_Stock', 'Movement_Log', 'Adjustment_Hub']
      : ['Master_Stock', 'Movement_Log'];

  // Issue flow temporary state
  const [tempIssueDept, setTempIssueDept] = useState<Department | null>(null);
  const [tempIssueCart, setTempIssueCart] = useState<IssueCartItem[]>([]);
  const [activeDocForPreview, setActiveDocForPreview] = useState<IssuedDocument | null>(null);
  const [activeDocPdfFile, setActiveDocPdfFile] = useState<VoucherPdfFile | null>(null);
  const [activeReceivedDocForPreview, setActiveReceivedDocForPreview] = useState<ReceivedDocument | null>(null);

  // Global Simulator Keyboard Shortcuts
  useKeyboardShortcuts({
    onSearchFocus: () => {
      const searchInput = document.getElementById('stock-inventory-search-input');
      if (searchInput) {
        searchInput.focus();
        (searchInput as HTMLInputElement).select();
      }
    },
    onNewStockItem: () => {
      handleOpenProcurementTab('createStock');
    },
    onIssueRequest: () => {
      handleOpenProcurementTab('issue');
    },
    onReceiveDelivery: () => {
      handleOpenProcurementTab('delivery');
    },
    onBackupManager: () => {
      handleOpenBackupRecovery();
    },
    onUserLogin: () => {
      handleOpenLogin();
    },
    onDepartmentManager: () => {
      handleOpenProcurementTab('departments');
    },
    onSuperiorManager: () => {
      if (!currentUser) {
        setActiveModal('login');
      } else if (canApproveAdjustReq) {
        setActiveModal('superiorAdjustmentManager');
      } else {
        setActiveModal('adjustmentRequests');
      }
    },
    onEscape: () => {
      setActiveModal(null);
      setShowBatchUpdateModal(false);
      setShowBulkDeleteModal(false);
      setShowBulkDeliveryConfirmModal(false);
      setShowBulkIssueVoucherModal(false);
      setShowFolderConfigModal(false);
      setSelectedStockItemIds([]);
      setIsMultiSelectMode(false);
    },
  });

  const handleOpenLogin = () => {
    if (onOpenLogin) onOpenLogin();
    else setActiveModal('login');
  };

  const handleOpenNavigation = () => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
    } else {
      setActiveModal('navigation');
    }
  };

  const handleOpenProcurementTab = (tab: ProcurementTabType) => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!isProcurementTabPermitted(tab)) {
      showToast('Permission Restricted', 'error', 'This operation is restricted by Superior Admin permissions.');
      return;
    }
    setProcurementInitialTab(tab);
    setProcurementInitialItemId(undefined);
    setProcurementInitialItemIds(undefined);
    setProcurementInitialDeliveryMode(undefined);
    setActiveModal('procurement');
  };

  const handleLoginSuccess = async (user: AdminUser, password: string) => {
    const authenticatedUser = await authApi.login(user.IssuerID, password);
    setCurrentUser(authenticatedUser);
    setActiveSheet('Master_Stock');
    setActiveModal('navigation');
  };

  const handleSelectNavOption = (option: ProcurementTabType) => {
    if (!isProcurementTabPermitted(option)) {
      showToast('Permission Restricted', 'error', 'This operation is restricted by Superior Admin permissions.');
      return;
    }
    setProcurementInitialTab(option);
    setProcurementInitialItemId(undefined);
    setProcurementInitialItemIds(undefined);
    setProcurementInitialDeliveryMode(undefined);
    setActiveModal('procurement');
  };

  const handleTriggerIssuePreview = (dept: Department, cart: IssueCartItem[]) => {
    setTempIssueDept(dept);
    setTempIssueCart(cart);
    setActiveModal('preview');
  };

  const handleOpenIssueDocument = async (doc: IssuedDocument): Promise<VoucherPdfFile> => {
    const displayableDocument: DisplayableDocument = { type: 'ISSUE', data: doc };
    try {
      const { generateVoucherPdfFile } = await import('../../utils/voucherPdfGenerator');
      const pdfFile = await generateVoucherPdfFile(displayableDocument, {
        includeDirectoryLocations: isSuperiorAdmin,
      });
      if (activeDocPdfFile) URL.revokeObjectURL(activeDocPdfFile.url);
      setActiveDocPdfFile(pdfFile);
      setActiveDocForPreview(doc);
      setActiveModal('docPreview');
      return pdfFile;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to generate the issue voucher PDF.';
      showToast('Issue PDF Generation Failed', 'error', message, 6000);
      throw error;
    }
  };

  const handleOpenMovementDocument = async (document: DisplayableDocument) => {
    try {
      const { generateVoucherPdfFile } = await import('../../utils/voucherPdfGenerator');
      const pdfFile = await generateVoucherPdfFile(document, {
        includeDirectoryLocations: isSuperiorAdmin,
      });
      if (selectedMovementPdfFile) URL.revokeObjectURL(selectedMovementPdfFile.url);
      setSelectedMovementPdfFile(pdfFile);
      setSelectedMovementDoc(document);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to generate the voucher PDF.';
      showToast('Voucher PDF Generation Failed', 'error', message, 6000);
      throw error;
    }
  };

  const handleConfirmExecuteIssue = async (
    finalCart?: IssueCartItem[],
    targetDept?: Department,
    options?: { slipPrefix?: 'SLIP' | 'SIV'; customRef?: string; voucherTitle?: string }
  ) => {
    const deptToUse = targetDept || tempIssueDept || (departments && departments.length > 0 ? departments[0] : {
      DeptID: 'DEP01',
      DeptName: 'General Stores Requisition',
      DeptHeadName: 'Store Manager',
      DeptHeadEmail: 'stores@paramount.co.zw',
    });
    const cartToExecute = finalCart && finalCart.length > 0 ? finalCart : tempIssueCart;
    if (deptToUse && cartToExecute.length > 0) {
      let generatedDoc: IssuedDocument | undefined = undefined;
      try {
        generatedDoc = await onExecuteIssue(deptToUse, cartToExecute, options);
      } catch (err) {
        console.error('Error executing issue workflow:', err);
        const message = err instanceof Error ? err.message : 'Issue request could not be completed.';
        showToast('Issue Request Failed', 'error', message, 6000);
        throw err;
      }

      if (!generatedDoc) {
        const nowStr = new Date().toISOString().replace(/T/, ' ').replace(/\..+/, '');
        const timestampFile = new Date().toISOString().replace(/[-:]/g, '').replace(/T/, '_').substring(0, 15);
        const deptIdSafe = (deptToUse.DeptID || 'DEP01').replace(/[^a-zA-Z0-9]/g, '');
        const prefix = options?.slipPrefix || (cartToExecute.length > 1 ? 'SIV' : 'SLIP');
        const slipNumber =
          options?.customRef?.trim() ||
          `${prefix}-${Math.floor(prefix === 'SIV' ? 100000 + Math.random() * 900000 : 1000 + Math.random() * 9000)}`;
        const isSiv = prefix === 'SIV' || slipNumber.toUpperCase().startsWith('SIV-');
        const pdfFileName = `${isSiv ? 'SIV_Voucher' : 'IssueSlip'}_${deptIdSafe}_${timestampFile}.pdf`;
        generatedDoc = {
          docType: 'ISSUE',
          voucherTitle: options?.voucherTitle || (isSiv ? 'STOCK ISSUE VOUCHER (SIV)' : undefined),
          slipNumber,
          deptID: deptToUse.DeptID || 'DEP01',
          deptName: deptToUse.DeptName || 'General Stores Requisition',
          deptHeadName: (deptToUse as any).ManagerName || (deptToUse as any).DeptHeadName || 'Manager',
          deptHeadEmail: (deptToUse as any).DeptHeadEmail || (deptToUse as any).Email || '',
          timestamp: nowStr,
          issuerID: currentUser ? currentUser.IssuerID : 'ADM001',
          issuerName: currentUser ? currentUser.IssuerName : 'Rachel Pickard',
          items: cartToExecute.map((item) => ({
            ItemID: item.ItemID,
            ItemName: item.ItemName,
            Category: item.Category,
            Qty: Number(item.RequestedQty ?? item.Qty ?? 1),
          })),
          pdfFileName,
          folderPath: `${masterFolderPath}\\Issued_Items\\`,
          fullSavedPath: `${masterFolderPath}\\Issued_Items\\${pdfFileName}`,
        };
      }

      await handleOpenIssueDocument(generatedDoc);
    }
  };

  // Stock Adjustment Handler with Auto-Close & Visual Toast on Batch Completion
  const handleSaveAdjustmentWithAutoClose = async (adjData: {
    itemId: string;
    physicalQty: number;
    reasonCode: AdjustmentReasonCode;
    reasonLabel: string;
    countRef: string;
    notes: string;
    requestId?: string;
    unitPrice?: number;
    currency?: CurrencyCode;
  }) => {
    if (!onSaveAdjustment) return;
    try {
      const result = await onSaveAdjustment(adjData);
      if (result && typeof result === 'object') {
        if (!result.success && result.error) {
          showToast('Stock Adjustment Rejected', 'error', result.error, 6000);
          return result;
        }

        // Automatically open the generated Stock Adjustment PDF Voucher preview modal
        if (result.doc) {
          await handleOpenMovementDocument({ type: 'ADJUSTMENT', data: result.doc });
        }

        if (result.allAdjusted) {
          // Immediately close the adjustment modal or pane after the final adjustment is saved
          setActiveModal('none');

          // Visual 'Success' toast confirmation confirming the auto-close action
          showToast(
            'Adjustment Batch Completed & PDF Voucher Generated',
            'success',
            `All requested discrepancies for Request [${adjData.requestId || 'SAR'}] have been successfully saved and reconciled on Master_Stock. Official PDF voucher generated.`,
            6000
          );
        } else {
          showToast(
            'Stock Adjustment Logged & PDF Voucher Generated',
            'success',
            `Voucher ${result.voucherNumber || 'ADJ'} created for ${adjData.itemId}. Reconciled physical count on Master_Stock.`,
            5000
          );
        }
        return result;
      }
    } catch (err: any) {
      console.error('Error during stock adjustment save:', err);
      showToast('Adjustment Save Error', 'error', err?.message || 'Failed to save stock adjustment.', 6000);
    }
  };

  // Folder Access Control Handler: Superior Admin Only
  const handleOpenFolderConfig = () => {
    if (!isSuperiorAdmin) {
      setSecurityAlert("Folder Access Restricted: Underlying file repository and folder paths can only be configured by the Superior Admin (Rachel Pickard / ADM001). Users can view and reprint generated documents by clicking on any row in the Movement Log.");
      setTimeout(() => setSecurityAlert(null), 5000);
      return;
    }
    setShowFolderConfigModal(true);
  };

  // Backup & Disaster Recovery Access Control Handler
  const handleOpenBackupRecovery = () => {
    if (!currentUser) {
      setActiveModal('login');
      return;
    }
    if (!canManageBackups) {
      setSecurityAlert(
        "Access Denied: Backup & Disaster Recovery is restricted for your user account. Contact Rachel Pickard (ADM001) to request backup permission."
      );
      setTimeout(() => setSecurityAlert(null), 6000);
      return;
    }
    setActiveModal('backupRecovery');
  };

  const categoryCounts = React.useMemo(() => {
    const counts: Partial<Record<ItemCategory, number>> = {
      Stationery: 0,
      Cleaning: 0,
      General: 0,
    };
    safeStockItems.forEach((item) => {
      if (item?.Category) {
        counts[item.Category] = (counts[item.Category] || 0) + 1;
      }
    });
    return counts;
  }, [safeStockItems]);

  // Dynamic Multi-token Fuzzy & Substring Indexing Search Engine with Multi-Facet Filtering
  const filteredStock = React.useMemo(() => {
    return searchStockItems(safeStockItems, searchQuery, {
      categories: selectedCategories,
      stockStatus: stockStatusFilter,
      skuRangeFrom: skuRangeFrom.trim() || undefined,
      skuRangeTo: skuRangeTo.trim() || undefined,
    });
  }, [safeStockItems, searchQuery, selectedCategories, stockStatusFilter, skuRangeFrom, skuRangeTo]);

  // Real-time calculation of all items at or below safety threshold (Reorder Level)
  const reorderSummary = React.useMemo(() => {
    return analyzeReorderInventory(safeStockItems);
  }, [safeStockItems]);
  const belowSafetyThresholdCount = reorderSummary.belowThresholdCount;

  // Automated Low Stock Warning Overlay State
  const [isLowStockOverlayDismissed, setIsLowStockOverlayDismissed] = useState(false);
  const [isLowStockOverlayMinimized, setIsLowStockOverlayMinimized] = useState(false);
  const [requisitionPreviewItems, setRequisitionPreviewItems] = useState<ReorderItemAnalysis[] | null>(null);
  const prevLowStockIdsRef = React.useRef<Set<string>>(new Set());

  React.useEffect(() => {
    const currentIds = new Set(reorderSummary.items.map((entry) => entry.item.ItemID));
    const hasNewDepletedItem = reorderSummary.items.some(
      (entry) => !prevLowStockIdsRef.current.has(entry.item.ItemID)
    );
    if (hasNewDepletedItem && prevLowStockIdsRef.current.size > 0) {
      setIsLowStockOverlayDismissed(false);
    }
    prevLowStockIdsRef.current = currentIds;
  }, [reorderSummary.items]);

  // Multi-Select & Bulk Operations State
  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [selectedStockItemIds, setSelectedStockItemIds] = useState<string[]>([]);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const [showBatchUpdateModal, setShowBatchUpdateModal] = useState(false);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [showBulkDeliveryConfirmModal, setShowBulkDeliveryConfirmModal] = useState(false);
  const [bulkDeliveryModalMode, setBulkDeliveryModalMode] = useState<'GRN' | 'BRV'>('GRN');
  const [bulkDeliveryReviewItems, setBulkDeliveryReviewItems] = useState<BulkDeliveryReviewItem[]>([]);
  const [showBulkIssueVoucherModal, setShowBulkIssueVoucherModal] = useState(false);
  const [bulkIssueModalItems, setBulkIssueModalItems] = useState<StockItem[]>([]);
  const [adjustmentInitialItems, setAdjustmentInitialItems] = useState<StockItem[]>([]);

  // Handle clicking row: in Multi-Select Mode toggle selection; otherwise set active & expand/collapse
  const handleRowClick = (itemId: string, e: React.MouseEvent<HTMLTableRowElement>) => {
    setActiveRowId((prev) => (prev === itemId ? null : itemId));
    if (isMultiSelectMode) {
      handleToggleSelectRow(itemId);
    } else {
      handleToggleExpandRow(itemId);
    }
    const rowEl = e.currentTarget;
    if (rowEl) {
      rowEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  // Selection Helper Calculations
  const selectedStockItems = safeStockItems.filter((i) => selectedStockItemIds.includes(i.ItemID));
  const isAllVisibleSelected =
    filteredStock.length > 0 &&
    filteredStock.every((item) => selectedStockItemIds.includes(item.ItemID));
  const isPartiallySelected =
    selectedStockItemIds.length > 0 && !isAllVisibleSelected;

  const handleToggleSelectRow = (itemId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedStockItemIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  const handleToggleSelectAllVisible = () => {
    if (isAllVisibleSelected) {
      const visibleIds = new Set(filteredStock.map((i) => i.ItemID));
      setSelectedStockItemIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const visibleIds = filteredStock.map((i) => i.ItemID);
      setSelectedStockItemIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleSelectByStatus = (status: 'ALL' | 'OUT_OF_STOCK' | 'LOW_STOCK') => {
    if (status === 'OUT_OF_STOCK') {
      const oosIds = safeStockItems.filter((i) => (i.Qty || 0) <= 0).map((i) => i.ItemID);
      setSelectedStockItemIds(oosIds);
    } else if (status === 'LOW_STOCK') {
      const lowIds = safeStockItems
        .filter((i) => (i.Qty || 0) > 0 && (i.Qty || 0) <= (i.ReorderLevel || 10))
        .map((i) => i.ItemID);
      setSelectedStockItemIds(lowIds);
    } else {
      setSelectedStockItemIds(safeStockItems.map((i) => i.ItemID));
    }
  };

  const handleClearSelection = () => {
    setSelectedStockItemIds([]);
  };

  // Bulk Action Execution Handlers
  const handleTriggerBulkRestock = (items: StockItem[], mode: 'GRN' | 'BRV' = 'BRV') => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canReceiveStock) {
      showToast('Permission Restricted', 'error', 'Your account is restricted from receiving stock.');
      return;
    }
    if (items.length === 0) return;
    const deliveryItems: BulkDeliveryReviewItem[] = items.map((i) => ({
      itemId: i.ItemID,
      itemName: i.ItemName,
      category: i.Category,
      currentQty: i.Qty,
      addQty: i.Qty <= i.ReorderLevel ? Math.max(10, i.ReorderLevel * 2 - i.Qty) : 10,
      unit: i.Unit,
      supplier: i.LastSupplier || i.SupplierName || '',
      unitPrice: i.UnitPrice || undefined,
      currency: i.Currency || 'USD',
    }));
    setBulkDeliveryModalMode(mode);
    setBulkDeliveryReviewItems(deliveryItems);
    setShowBulkDeliveryConfirmModal(true);
  };

  const handleConfirmBulkDeliveryModal = async (
    deliveryNoteRef?: string,
    updatedDeliveries?: BulkDeliveryReviewItem[],
    batchSupplier?: string,
    targetDept?: Department
  ) => {
    const deliveriesToSave = updatedDeliveries || bulkDeliveryReviewItems;
    let resDoc: ReceivedDocument | undefined = undefined;
    if (onSaveBulkDeliveries) {
      try {
        const bulkDoc = await onSaveBulkDeliveries(
          deliveriesToSave.map((d) => ({
            itemId: d.itemId,
            addQty: d.addQty,
            supplier: d.supplier || batchSupplier,
            unitPrice: d.unitPrice,
            currency: d.currency || 'USD',
          })),
          deliveryNoteRef,
          batchSupplier,
          targetDept
        );
        if (bulkDoc) {
          resDoc = bulkDoc;
        }
      } catch (err) {
        console.error('Error in bulk delivery save:', err);
        const message = err instanceof Error ? err.message : 'Bulk delivery could not be saved.';
        showToast('Delivery Save Failed', 'error', message, 6000);
        throw err;
      }
    } else if (onSaveDelivery) {
      for (const d of deliveriesToSave) {
        try {
          const doc = await onSaveDelivery(
            d.itemId,
            d.addQty,
            deliveryNoteRef,
            d.supplier || batchSupplier,
            d.unitPrice
          );
          if (doc) resDoc = doc;
        } catch (err) {
          console.error('Error in delivery save:', err);
          const message = err instanceof Error ? err.message : 'Delivery could not be saved.';
          showToast('Delivery Save Failed', 'error', message, 6000);
          throw err;
        }
      }
    }

    if (!resDoc && deliveriesToSave.length > 0) {
      const nowStr = new Date().toISOString().replace(/T/, ' ').replace(/\..+/, '');
      const timestampFile = new Date().toISOString().replace(/[-:]/g, '').replace(/T/, '_').substring(0, 15);
      const isBrv =
        bulkDeliveryModalMode === 'BRV' ||
        Boolean(targetDept) ||
        String(deliveryNoteRef || '').toUpperCase().startsWith('BRV-');
      const voucherNumber =
        deliveryNoteRef || `${isBrv ? 'BRV' : 'GRN'}-${Math.floor(100000 + Math.random() * 900000)}`;
      const pdfFileName = `${isBrv ? 'BRV_Voucher' : 'GRN_Voucher'}_${voucherNumber}_${timestampFile}.pdf`;
      resDoc = {
        docType: 'DELIVERY',
        voucherTitle: isBrv ? 'BULK RECEIVE VOUCHER (BRV)' : undefined,
        voucherNumber,
        timestamp: nowStr,
        deliveryRef: voucherNumber,
        SupplierName: batchSupplier || deliveriesToSave[0]?.supplier,
        supplier: batchSupplier || deliveriesToSave[0]?.supplier,
        deptID: targetDept?.DeptID,
        deptName: targetDept?.DeptName,
        deptHeadName: targetDept?.DeptHeadName,
        deptHeadEmail: targetDept?.DeptHeadEmail,
        issuerID: currentUser ? currentUser.IssuerID : 'ADM001',
        issuerName: currentUser ? currentUser.IssuerName : 'Rachel Pickard',
        issuerRole: currentUser ? currentUser.Role : 'Procurement Manager',
        items: deliveriesToSave.map((d) => ({
          ItemID: d.itemId,
          ItemName: d.itemName,
          Category: d.category,
          Qty: d.addQty,
          Unit: d.unit,
          SupplierName: d.supplier || batchSupplier,
          Supplier: d.supplier || batchSupplier,
          UnitPrice: d.unitPrice,
          unitPrice: d.unitPrice,
          Currency: d.currency || 'USD',
        })),
        pdfFileName,
        folderPath: `${masterFolderPath}\\Received_Items\\`,
        fullSavedPath: `${masterFolderPath}\\Received_Items\\${pdfFileName}`,
      };
    }

    if (resDoc) {
      setActiveReceivedDocForPreview(resDoc);
      setActiveModal('receivedDocPreview');
    }
    setShowBulkDeliveryConfirmModal(false);
    handleClearSelection();
    setIsMultiSelectMode(false);
  };

  const handleTriggerBulkIssue = (items: StockItem[]) => {
    if (items.length === 0) return;
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canIssueStock) {
      showToast('Permission Restricted', 'error', 'Your account is restricted from issuing stock.');
      return;
    }
    setBulkIssueModalItems(items);
    setShowBulkIssueVoucherModal(true);
  };

  const handleTriggerBulkAdjustment = (items: StockItem[]) => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canDirectAdjust && !canSubmitAdjustReq) {
      showToast('Permission Restricted', 'error', 'Your account does not have stock adjustment permissions.');
      return;
    }
    if (items.length === 0) return;
    setAdjustmentInitialItems(items);
    setActiveModal('adjustmentRequests');
    showToast(
      'Batch Adjustment Initiated',
      'info',
      `Staged ${items.length} selected item${items.length > 1 ? 's' : ''} for physical count stocktake adjustment.`
    );
  };

  const handleApplyBatchUpdate = (updates: {
    category?: 'Stationery' | 'Cleaning' | 'General';
    reorderLevel?: number;
    reorderLevelDelta?: number;
  }) => {
    if (!canEditStock) {
      showToast('Permission Restricted', 'error', 'Your account is restricted from editing stock items.');
      return;
    }
    selectedStockItems.forEach((item) => {
      const updated = { ...item };
      if (updates.category) updated.Category = updates.category;
      if (updates.reorderLevel !== undefined) updated.ReorderLevel = updates.reorderLevel;
      if (updates.reorderLevelDelta !== undefined) {
        updated.ReorderLevel = Math.max(0, (updated.ReorderLevel || 10) + updates.reorderLevelDelta);
      }
      if (onUpdateStockItem) {
        onUpdateStockItem(updated);
      }
    });
    handleClearSelection();
  };

  const handleExportSelectedCsv = () => {
    if (currentUser && !canExportReports) {
      showToast('Permission Restricted', 'error', 'Your account is restricted from exporting stock reports.');
      return;
    }
    if (selectedStockItems.length === 0) return;
    const headers = ['ItemID', 'ItemName', 'Category', 'AvailableQty', 'Unit', 'ReorderLevel', 'StockStatus'];
    const rows = selectedStockItems.map((i) => {
      const status =
        (i.Qty || 0) <= 0
          ? 'Out of Stock'
          : (i.Qty || 0) <= (i.ReorderLevel || 10)
          ? 'Low Stock'
          : 'Optimal';
      return [
        `"${i.ItemID}"`,
        `"${i.ItemName.replace(/"/g, '""')}"`,
        `"${i.Category}"`,
        i.Qty,
        `"${i.Unit}"`,
        i.ReorderLevel,
        `"${status}"`,
      ].join(',');
    });
    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Stock_Inventory_Export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopySelectedClipboard = () => {
    if (currentUser && !canExportReports) {
      showToast('Permission Restricted', 'error', 'Your account is restricted from copying stock reports.');
      return;
    }
    if (selectedStockItems.length === 0) return;
    const header = 'ItemID\tItemName\tCategory\tAvailableQty\tUnit\tReorderLevel\tStockStatus';
    const lines = selectedStockItems.map((i) => {
      const status =
        (i.Qty || 0) <= 0
          ? 'Out of Stock'
          : (i.Qty || 0) <= (i.ReorderLevel || 10)
          ? 'Low Stock'
          : 'Optimal';
      return `${i.ItemID}\t${i.ItemName}\t${i.Category}\t${i.Qty}\t${i.Unit}\t${i.ReorderLevel}\t${status}`;
    });
    const text = [header, ...lines].join('\n');
    navigator.clipboard.writeText(text);
  };

  const handleBulkDelete = () => {
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canDeleteStock) {
      showToast('Permission Restricted', 'error', 'Your user account does not have permission to delete stock items.');
      return;
    }
    setShowBulkDeleteModal(true);
  };

  const handleSingleDelete = (item: StockItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!currentUser) {
      if (onOpenLogin) onOpenLogin();
      else setActiveModal('login');
      return;
    }
    if (!canDeleteStock) {
      showToast('Access Restricted', 'error', 'Your user account does not have permission to delete stock items.');
      return;
    }
    if (window.confirm(`Permanently delete stock item ${item.ItemID} ("${item.ItemName}") from Master_Stock?\n\nThis will remove the item record from the active inventory database.`)) {
      if (onDeleteStockItem) {
        onDeleteStockItem(item.ItemID);
        showToast('Stock Item Deleted', 'info', `Item ${item.ItemID} was permanently removed`);
      }
    }
  };

  const handleConfirmBulkDelete = () => {
    if (!canDeleteStock) {
      showToast('Access Restricted', 'error', 'Your user account does not have permission to delete stock items.');
      return;
    }
    if (onDeleteStockItem) {
      selectedStockItems.forEach((i) => onDeleteStockItem(i.ItemID));
    }
    handleClearSelection();
  };

  const handleMovementLogRowClick = (log: MovementLogEntry) => {
    const resolvedDoc = resolveMovementDocumentFromLog({
      log,
      movementLogs: safeMovementLogs,
      stockItems: safeStockItems,
      admins: safeAdmins,
      receivedDocs: safeReceivedDocs,
      issuedDocs: safeIssuedDocs,
      adjustmentDocs: safeAdjustmentDocs,
      masterFolderPath,
    });
    void handleOpenMovementDocument(resolvedDoc).catch(() => {
      // Toast already surfaced inside handleOpenMovementDocument
    });
  };

  const filteredMovementLogs = React.useMemo(() => {
    const query = movementSearchQuery.toLowerCase();
    return safeMovementLogs.filter((log) => {
      if (!log) return false;
      const matchesType = movementTypeFilter === 'ALL' || log.Type === movementTypeFilter;
      const matchesQuery =
        !query ||
        (log.ItemName && log.ItemName.toLowerCase().includes(query)) ||
        (log.ItemID && log.ItemID.toLowerCase().includes(query)) ||
        (log.DeptName && log.DeptName.toLowerCase().includes(query)) ||
        (log.DeptID && log.DeptID.toLowerCase().includes(query)) ||
        (log.IssuerID && log.IssuerID.toLowerCase().includes(query)) ||
        (log.DocumentRef && log.DocumentRef.toLowerCase().includes(query)) ||
        (log.DiscrepancyReason && log.DiscrepancyReason.toLowerCase().includes(query));
      return matchesType && matchesQuery;
    });
  }, [safeMovementLogs, movementTypeFilter, movementSearchQuery]);

  // Count pending stock adjustment requests
  const pendingRequestsCount = safeAdjustmentRequests.filter((r) => r?.status === 'PENDING').length;

  return (
    <div className={activeSheet === 'Master_Stock' ? 'w-full' : 'space-y-4'}>
      {/* Security Toast / Alert Banner */}
      {securityAlert && (
        <div className="bg-amber-500/10 border-2 border-amber-500/40 text-amber-900 dark:text-amber-200 px-4 py-3 rounded-xl flex items-start space-x-3 text-xs shadow-md animate-in fade-in slide-in-from-top-2 duration-200">
          <LockKeyhole className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold text-amber-800 dark:text-amber-300">Access Restricted by Security Policy</div>
            <div>{securityAlert}</div>
          </div>
        </div>
      )}

      {/* 1. DIRECT MASTER STOCK WORKSPACE VIEW (TAKES UP 96% OF HEIGHT FROM TOP TO BOTTOM, NO DEAD BOTTOM BAR) */}
      {activeSheet === 'Master_Stock' ? (
        isLoading ? (
          <MasterStockSheetSkeleton rows={12} message="Loading inventory records from SQLite..." />
        ) : (
        <div className="w-full flex flex-col font-sans space-y-2 pb-0 min-h-0">
          {/* Search & Multi-Facet Filter Container (Sticky below shrunk 40% top header) */}
          <div className="sticky top-9 sm:top-10 z-20 bg-[#f8fafc]/95 dark:bg-slate-950/95 backdrop-blur-md pt-0.5 pb-1.5 -mx-1 px-1 border-b border-slate-300/80 dark:border-slate-800/80 transition-all shadow-xs">
            <StockSearchBar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              selectedCategories={selectedCategories}
              onSelectedCategoriesChange={setSelectedCategories}
              categoryCounts={categoryCounts}
              stockStatusFilter={stockStatusFilter}
              onStockStatusChange={setStockStatusFilter}
              skuRangeFrom={skuRangeFrom}
              onSkuRangeFromChange={setSkuRangeFrom}
              skuRangeTo={skuRangeTo}
              onSkuRangeToChange={setSkuRangeTo}
              onResetAllFilters={() => {
                setSearchQuery('');
                setSelectedCategories([]);
                setStockStatusFilter('All');
                setSkuRangeFrom('');
                setSkuRangeTo('');
              }}
              totalCount={stockItems.length}
              filteredCount={filteredStock.length}
              belowThresholdCount={belowSafetyThresholdCount}
              onNewStockItem={() => guardWrite(() => handleOpenProcurementTab('createStock'))}
              canCreateStock={canCreateStock}
              isReadOnly={!currentUser}
            />
          </div>

          {/* Bulk Operations Toolbar & Selection Actions Menu */}
          {(isMultiSelectMode || selectedStockItemIds.length > 0) && (
            <div className="shrink-0">
              <BulkStockActionsBar
                selectedCount={selectedStockItemIds.length}
                totalFilteredCount={filteredStock.length}
                totalStockCount={stockItems.length}
                isAllSelected={isAllVisibleSelected}
                isPartiallySelected={isPartiallySelected}
                isMultiSelectMode={isMultiSelectMode}
                selectedItems={selectedStockItems}
                onToggleSelectAll={handleToggleSelectAllVisible}
                onSelectByStatus={handleSelectByStatus}
                onClearSelection={handleClearSelection}
                onExitMultiSelectMode={() => setIsMultiSelectMode(false)}
                onBulkRestock={(items) => handleTriggerBulkRestock(items, 'BRV')}
                onBulkIssue={handleTriggerBulkIssue}
                onBulkAdjustment={handleTriggerBulkAdjustment}
                onOpenBatchUpdateModal={() => {
                  if (!canEditStock) {
                    showToast('Permission Restricted', 'error', 'Your account is restricted from batch editing stock items.');
                    return;
                  }
                  setShowBatchUpdateModal(true);
                }}
                onExportSelectedCsv={handleExportSelectedCsv}
                onCopySelectedClipboard={handleCopySelectedClipboard}
                onBulkDelete={onDeleteStockItem ? handleBulkDelete : undefined}
                isSuperiorAdmin={isSuperiorAdmin}
                canBulkIssue={canIssueStock}
                canBulkReceive={canReceiveStock}
                canBulkAdjust={canDirectAdjust || canSubmitAdjustReq}
                canBulkEdit={canEditStock}
                canBulkDelete={canDeleteStock}
                canExportReports={canExportReports}
              />
            </div>
          )}

          {/* Read-Only Mode Indicator Banner for Unauthenticated Guest Session */}
          {!currentUser && (
            <div
              id="master-stock-readonly-banner"
              className="shrink-0 flex items-center justify-between px-3 sm:px-4 py-2 bg-amber-500/10 dark:bg-amber-950/40 border border-amber-500/30 rounded-xl text-xs text-amber-900 dark:text-amber-200 shadow-2xs"
            >
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="p-1.5 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold flex items-center gap-1.5 flex-wrap">
                    <span>Read-Only Mode</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-100 font-bold">Unauthenticated</span>
                  </div>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300/90 truncate">
                    Viewing live stock sheet & executive dashboard as Guest. Log in to create, edit, receive, issue, or adjust stock items.
                  </p>
                </div>
              </div>
              <button
                type="button"
                id="btn-stock-sheet-login"
                onClick={() => (onOpenLogin ? onOpenLogin() : setActiveModal('login'))}
                className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer shrink-0 ml-3 min-h-[34px]"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Log In to Edit</span>
              </button>
            </div>
          )}

          {/* Table Controls Bar with 'Multi-Select Mode' & 'Table View Options' above Inventory Table */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs rounded-xl border border-slate-300 dark:border-slate-700 shadow-2xs shrink-0">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                Master Stock Table
              </span>
              <span className="text-slate-300 dark:text-slate-600">•</span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {filteredStock.length} items
              </span>
              {selectedStockItemIds.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 border border-teal-300 dark:border-teal-700 tabular-nums">
                  <CheckSquare className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                  <span>{selectedStockItemIds.length} selected</span>
                </span>
              )}
              {countHiddenColumns(columnVisibility) > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                  <span>{countHiddenColumns(columnVisibility)} column{countHiddenColumns(columnVisibility) > 1 ? 's' : ''} hidden</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              {canCreateStock && (
                <button
                  type="button"
                  id="btn-bulk-stock-import"
                  onClick={() => setShowStockImportWizard(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition cursor-pointer whitespace-nowrap shrink-0"
                  title="Validate and import stock items from a CSV file"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Import CSV</span>
                </button>
              )}
              {belowSafetyThresholdCount > 0 && isLowStockOverlayDismissed && (
                <button
                  id="btn-reopen-low-stock-overlay"
                  type="button"
                  onClick={() => {
                    setIsLowStockOverlayDismissed(false);
                    setIsLowStockOverlayMinimized(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition cursor-pointer whitespace-nowrap shrink-0"
                  title="Show automated Low Stock Warning overlay"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Low Stock Alert ({belowSafetyThresholdCount})</span>
                </button>
              )}
              <button
                id="btn-toggle-multi-select-mode"
                type="button"
                aria-pressed={isMultiSelectMode}
                onClick={() => setIsMultiSelectMode((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                  isMultiSelectMode
                    ? 'bg-teal-600 hover:bg-teal-500 text-white border-teal-500 shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                }`}
                title={
                  isMultiSelectMode
                    ? 'Multi-Select Mode Active: click rows to select/deselect for Bulk Issue (SIV) or Interactive Bulk Receive (BRV)'
                    : 'Enable Multi-Select Mode to click-select multiple items for Bulk Issue (SIV) or Interactive Bulk Receive (BRV)'
                }
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Multi-Select Mode{isMultiSelectMode ? ' (On)' : ''}</span>
              </button>
              <TableViewOptionsMenu
                visibility={columnVisibility}
                onChange={setColumnVisibility}
              />
            </div>
          </div>

          {/* Stock Management Inventory Table with Fixed Table Header and Visible High-Contrast Borders (Fills 100% of remaining 96vh space) */}
          <div
            className="inventory-table-shell flex-1 min-h-0 border-2 border-slate-300 dark:border-slate-700 rounded-2xl overflow-x-auto bg-white dark:bg-slate-900 shadow-sm transition-colors relative"
            onWheel={(e) => {
              // Ensure vertical mouse scroll wheel works seamlessly anywhere over the master stock sheet
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.shiftKey) {
                const target = e.currentTarget;
                const canScrollVertically = target.scrollHeight > target.clientHeight;
                if (!canScrollVertically) {
                  window.scrollBy({ top: e.deltaY, behavior: 'auto' });
                }
              }
            }}
          >
            <table id="stock-management-table" className="w-full text-[11px] text-left border-collapse font-sans">
              <thead className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[10px] uppercase border-b-2 border-slate-300 dark:border-slate-700 shadow-xs select-none">
                <tr>
                  <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-2 w-10 border-r border-slate-300 dark:border-slate-700 text-center shadow-xs">
                    <div className="flex items-center justify-center">
                      <input
                        id="stock-table-master-checkbox"
                        type="checkbox"
                        checked={isAllVisibleSelected}
                        ref={(input) => {
                          if (input) input.indeterminate = isPartiallySelected;
                        }}
                        onChange={handleToggleSelectAllVisible}
                        className="w-4 h-4 text-teal-600 accent-teal-600 rounded focus:ring-teal-500 cursor-pointer"
                        title={isAllVisibleSelected ? 'Deselect all visible items' : 'Select all visible items'}
                        aria-label="Select all visible stock items for batch actions"
                      />
                    </div>
                  </th>
                  {columnVisibility.rowNumber && (
                    <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-2 border-r border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 font-bold shadow-xs whitespace-nowrap">Row</th>
                  )}
                  <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-2 border-r border-slate-300 dark:border-slate-700 font-bold shadow-xs whitespace-nowrap">ItemID (Col A)</th>
                  <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-2 border-r border-slate-300 dark:border-slate-700 font-bold shadow-xs min-w-[240px] md:min-w-[260px] lg:min-w-[280px] text-left">ItemName (Col B)</th>
                  {columnVisibility.category && (
                    <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-2 border-r border-slate-300 dark:border-slate-700 font-bold shadow-xs whitespace-nowrap">Category (Col C)</th>
                  )}
                  <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-2 border-r border-slate-300 dark:border-slate-700 text-right font-bold shadow-xs whitespace-nowrap">
                    Available Qty (Col D)
                  </th>
                  {columnVisibility.reorderLevel && (
                    <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-2 border-r border-slate-300 dark:border-slate-700 text-right font-bold shadow-xs whitespace-nowrap">Reorder Level (Col E)</th>
                  )}
                  {columnVisibility.unitPrice && (
                    <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-2 border-r border-slate-300 dark:border-slate-700 text-right font-bold shadow-xs whitespace-nowrap">Price / Unit (Col F)</th>
                  )}
                  {columnVisibility.stockStatus && (
                    <th className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 p-2 text-center font-bold shadow-xs whitespace-nowrap">Stock Status</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                {filteredStock.length === 0 ? (
                  <tr>
                    <td colSpan={visibleColCount} className="p-8 text-center bg-slate-50/50 dark:bg-slate-900/50">
                      <div className="flex flex-col items-center justify-center space-y-2 text-slate-500 dark:text-slate-400">
                        <Search className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                        <p className="text-xs font-semibold">
                          No inventory items matched &ldquo;{searchQuery}&rdquo;
                          {selectedCategories.length > 0
                            ? ` in ${selectedCategories.join(', ')}`
                            : ''}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setSelectedCategories([]);
                            setStockStatusFilter('All');
                            setSkuRangeFrom('');
                            setSkuRangeTo('');
                          }}
                          className="text-teal-600 dark:text-teal-400 text-xs font-bold hover:underline cursor-pointer"
                        >
                          Clear all filters
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredStock.map((item, idx) => {
                    const isSelected = selectedStockItemIds.includes(item.ItemID);
                    const isCurrentActive = activeRowId === item.ItemID;
                    const isRowActiveOrSelected = isCurrentActive || isSelected;
                    const isExpanded = expandedRowIds.has(item.ItemID);
                    const isOutOfStock = item.Qty === 0;
                    const isCritical = item.Qty > 0 && item.Qty <= item.ReorderLevel * 0.5;
                    const isLow = item.Qty > 0 && item.Qty <= item.ReorderLevel && !isCritical;
                    const hasPendingReplenishment = pendingReplenishmentItemIds.includes(item.ItemID);

                      return (
                        <React.Fragment key={item.ItemID}>
                          <motion.tr
                            key={item.ItemID}
                            layout={!isRowActiveOrSelected}
                            whileHover={isRowActiveOrSelected ? undefined : { scale: 1.006 }}
                            transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                            onClick={(e) => handleRowClick(item.ItemID, e)}
                            onContextMenu={(e) => handleRowContextMenu(e, item)}
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault();
                                handleRowClick(item.ItemID, e as any);
                              }
                            }}
                            title={
                              isMultiSelectMode
                                ? 'Click or press Enter to toggle multi-select checkbox for Bulk Issue (SIV) or Interactive Bulk Receive (BRV).'
                                : 'Click or press Enter on row to set active & expand/collapse details.'
                            }
                            aria-label={`Stock row ${item.ItemID} - ${item.ItemName}`}
                            data-active={isCurrentActive ? 'true' : undefined}
                            data-selected={isSelected ? 'true' : undefined}
                            className={`stock-table-row cursor-pointer transition-all duration-150 group border-b border-slate-300 dark:border-slate-700 relative origin-center overflow-visible ${
                              isRowActiveOrSelected ? 'is-active is-selected' : ''
                            } ${
                              isSelected
                                ? 'bg-purple-50/95 dark:bg-purple-950/50 border-l-4 border-l-purple-600 dark:border-l-purple-400 font-medium'
                                : isCurrentActive
                                ? 'bg-emerald-50/95 dark:bg-emerald-950/70 border-l-4 border-l-emerald-600 dark:border-l-emerald-400 font-medium'
                                : isExpanded
                                ? 'bg-slate-50 dark:bg-slate-800/70 border-l-4 border-l-teal-600 dark:border-l-teal-400'
                                : 'bg-white dark:bg-slate-900 hover:bg-slate-50/90 dark:hover:bg-slate-800/90'
                            }`}
                          >
                            <td
                              className="py-1.5 px-2 text-center border-r border-slate-300 dark:border-slate-700 align-middle"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleSelectRow(item.ItemID);
                              }}
                            >
                              <div className="flex items-center justify-center">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => handleToggleSelectRow(item.ItemID)}
                                  onClick={(e) => e.stopPropagation()}
                                  id={`stock-checkbox-${item.ItemID}`}
                                  aria-label={`Select ${item.ItemID} - ${item.ItemName}`}
                                  title={isSelected ? `Deselect ${item.ItemName} (${item.ItemID})` : `Select ${item.ItemName} (${item.ItemID}) for batch issue or adjustment`}
                                  className="w-4 h-4 rounded text-teal-600 accent-teal-600 border-2 border-slate-400 dark:border-slate-500 focus:ring-teal-500 cursor-pointer shadow-2xs transition"
                                />
                              </div>
                            </td>
                            {columnVisibility.rowNumber && (
                              <td className="py-1.5 px-2 font-mono text-slate-500 dark:text-slate-400 text-[10px] border-r border-slate-300 dark:border-slate-700 text-center whitespace-nowrap select-none">
                                <div className="flex items-center justify-center space-x-1">
                                  <button
                                    type="button"
                                    onClick={(e) => handleToggleExpandRow(item.ItemID, e)}
                                    className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition"
                                    title={isExpanded ? 'Collapse details' : 'Expand details'}
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <span>{idx + 2}</span>
                                </div>
                              </td>
                            )}
                            <td className="py-1.5 px-2.5 font-mono font-bold text-[10.5px] text-purple-700 dark:text-purple-300 border-r border-slate-300 dark:border-slate-700 group-hover:text-purple-900 dark:group-hover:text-purple-200 transition-colors whitespace-nowrap">
                              <div className="flex items-center space-x-1">
                                {!columnVisibility.rowNumber && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleToggleExpandRow(item.ItemID, e)}
                                    className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition"
                                    title={isExpanded ? 'Collapse details' : 'Expand details'}
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                                    ) : (
                                      <ChevronRight className="w-3 h-3" />
                                    )}
                                  </button>
                                )}
                                <SearchHighlightText text={item.ItemID} query={searchQuery} />
                              </div>
                            </td>
                            <td className="py-1.5 px-2.5 font-semibold text-xs text-slate-900 dark:text-slate-100 group-hover:text-black dark:group-hover:text-white border-r border-slate-300 dark:border-slate-700 min-w-[240px] md:min-w-[260px] lg:min-w-[280px]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-[11px] leading-snug tracking-tight">
                                  <SearchHighlightText text={item.ItemName} query={searchQuery} />
                                </span>
                                <div className="shrink-0 pl-1">
                                  <UsageTrendIndicator item={item} compact />
                                </div>
                              </div>
                            </td>
                            {columnVisibility.category && (
                              <td className="py-1.5 px-2.5 border-r border-slate-300 dark:border-slate-700 whitespace-nowrap">
                                <span
                                  className={`text-[10.5px] font-semibold ${
                                    item.Category === 'Cleaning'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : item.Category === 'Stationery'
                                      ? 'text-blue-700 dark:text-blue-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  <SearchHighlightText text={item.Category} query={searchQuery} />
                                </span>
                              </td>
                            )}
                            <td className="py-1.5 px-2.5 text-right font-mono border-r border-slate-300 dark:border-slate-700 whitespace-nowrap">
                              <span
                                className={`font-bold text-[11px] ${
                                  isOutOfStock
                                    ? 'text-rose-600 dark:text-rose-400 font-extrabold'
                                    : isCritical || isLow
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {item.Qty}
                              </span>{' '}
                              <span
                                className={`text-[10px] font-medium ml-1 ${
                                  isOutOfStock
                                    ? 'text-rose-500 dark:text-rose-400/90'
                                    : isCritical || isLow
                                    ? 'text-amber-600/90 dark:text-amber-400/90'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                <SearchHighlightText text={item.Unit} query={searchQuery} />
                              </span>
                            </td>
                            {columnVisibility.reorderLevel && (
                              <td className="py-1.5 px-2.5 text-right font-mono text-slate-600 dark:text-slate-400 border-r border-slate-300 dark:border-slate-700 whitespace-nowrap">
                                <span className="text-slate-800 dark:text-slate-200 font-semibold text-[10.5px]">{item.ReorderLevel}</span>{' '}
                                <span className="text-[10px] text-slate-400 dark:text-slate-500 font-normal ml-1">
                                  <SearchHighlightText text={item.Unit} query={searchQuery} />
                                </span>
                              </td>
                            )}
                            {columnVisibility.unitPrice && (
                              <td className="py-1.5 px-2.5 text-right font-mono border-r border-slate-300 dark:border-slate-700 whitespace-nowrap">
                                {item.UnitPrice && item.UnitPrice > 0 ? (
                                  <span className="font-bold text-[10.5px] text-emerald-700 dark:text-emerald-400">
                                    {formatCurrency(item.UnitPrice, item.Currency || 'USD', { showCode: true })}
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-slate-400 italic">—</span>
                                )}
                              </td>
                            )}
                            {columnVisibility.stockStatus && (
                              <td className="py-1.5 px-2 text-center whitespace-nowrap">
                                {hasPendingReplenishment ? (
                                  <span
                                    id={`status-text-replenish-${item.ItemID.toLowerCase()}`}
                                    className="font-bold text-[10.5px] text-purple-600 dark:text-purple-400"
                                    title="Replenishment or stock adjustment authorization is pending"
                                  >
                                    <SearchHighlightText text="Replenishment Pending" query={searchQuery} />
                                  </span>
                                ) : isOutOfStock ? (
                                  <span
                                    id={`status-text-oos-${item.ItemID.toLowerCase()}`}
                                    className="font-extrabold text-[10.5px] text-rose-600 dark:text-rose-400"
                                    title="Zero inventory available — immediate replenishment needed"
                                  >
                                    <SearchHighlightText text="Out of Stock" query={searchQuery} />
                                  </span>
                                ) : isCritical ? (
                                  <span
                                    id={`status-text-critical-${item.ItemID.toLowerCase()}`}
                                    className="font-bold text-[10.5px] text-amber-600 dark:text-amber-400"
                                    title={`Critical Low Stock: Available quantity is ≤ 50% of reorder threshold (${item.ReorderLevel} ${item.Unit})`}
                                  >
                                    <SearchHighlightText text="Critical Low" query={searchQuery} />
                                  </span>
                                ) : isLow ? (
                                  <span
                                    id={`status-text-low-${item.ItemID.toLowerCase()}`}
                                    className="font-semibold text-[10.5px] text-amber-500 dark:text-amber-400"
                                    title={`Low Stock: Below reorder threshold of ${item.ReorderLevel} ${item.Unit}`}
                                  >
                                    <SearchHighlightText text="Low Stock" query={searchQuery} />
                                  </span>
                                ) : (
                                  <span
                                    id={`status-text-healthy-${item.ItemID.toLowerCase()}`}
                                    className="font-semibold text-[10.5px] text-emerald-600 dark:text-emerald-400"
                                    title="Optimal Inventory"
                                  >
                                    <SearchHighlightText text="Optimal" query={searchQuery} />
                                  </span>
                                )}
                              </td>
                            )}
                          </motion.tr>

                          {/* Expandable Secondary Details Row */}
                          {isExpanded && (
                            <tr className="bg-slate-50/95 dark:bg-slate-950/90 border-b-2 border-slate-300 dark:border-slate-700">
                              <td colSpan={visibleColCount} className="p-4 pl-12 pr-6">
                                <div className="space-y-3.5 text-xs">
                                  {/* Secondary Details 4-Card Grid */}
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                    <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-300 dark:border-slate-700 shadow-2xs">
                                      <div className="flex items-center space-x-2 text-slate-500 dark:text-slate-400 mb-1">
                                        <Truck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                        <span className="font-semibold text-[10.5px] uppercase tracking-wider">Last Supplier</span>
                                      </div>
                                      <p className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                                        <SearchHighlightText text={getLastSupplierForItem(item)} query={searchQuery} />
                                      </p>
                                      <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                                        Verified procurement vendor
                                      </p>
                                    </div>

                                    <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-300 dark:border-slate-700 shadow-2xs">
                                      <div className="flex items-center space-x-2 text-slate-500 dark:text-slate-400 mb-1">
                                        <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                                        <span className="font-semibold text-[10.5px] uppercase tracking-wider">Last Received Date</span>
                                      </div>
                                      <p className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm font-mono">
                                        <SearchHighlightText text={getLastReceivedDateForItem(item)} query={searchQuery} />
                                      </p>
                                      <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                                        Most recent delivery batch logged
                                      </p>
                                    </div>

                                    <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-300 dark:border-slate-700 shadow-2xs">
                                      <div className="flex items-center space-x-2 text-slate-500 dark:text-slate-400 mb-1">
                                        <Package className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                                        <span className="font-semibold text-[10.5px] uppercase tracking-wider">Stock Health & Threshold</span>
                                      </div>
                                      <div className="flex items-baseline space-x-2">
                                        <span className="text-sm font-extrabold font-mono text-slate-900 dark:text-white">
                                          {item.Qty} {item.Unit}
                                        </span>
                                        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                                          (Safety: {item.ReorderLevel})
                                        </span>
                                      </div>
                                      <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                                        {item.Qty <= 0
                                          ? 'Out of Stock - Urgent replenishment required'
                                          : item.Qty <= item.ReorderLevel
                                          ? 'Below minimum safety reorder threshold'
                                          : 'Inventory levels optimal'}
                                      </p>
                                    </div>

                                    <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-300 dark:border-slate-700 shadow-2xs">
                                      <div className="flex items-center space-x-2 text-slate-500 dark:text-slate-400 mb-1">
                                        <Coins className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                                        <span className="font-semibold text-[10.5px] uppercase tracking-wider">Unit Cost & Valuation (ZW)</span>
                                      </div>
                                      <div className="flex items-baseline space-x-2">
                                        <span className="text-sm font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
                                          {item.UnitPrice && item.UnitPrice > 0
                                            ? formatCurrency(item.UnitPrice, item.Currency || 'USD', { showCode: true })
                                            : 'No price set'}
                                        </span>
                                      </div>
                                      {item.UnitPrice && item.UnitPrice > 0 && (
                                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 space-y-0.5">
                                          <div>
                                            ≈ {formatCurrency(
                                              convertCurrency(item.UnitPrice, item.Currency || 'USD', item.Currency === 'ZWG' ? 'USD' : 'ZWG'),
                                              item.Currency === 'ZWG' ? 'USD' : 'ZWG',
                                              { showCode: true }
                                            )}
                                          </div>
                                          <div className="font-bold text-slate-800 dark:text-slate-200 pt-0.5 border-t border-slate-200 dark:border-slate-700/60">
                                            Holding Value: {formatCurrency(item.Qty * item.UnitPrice, item.Currency || 'USD', { showCode: true })}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Item History (Movement Logs for this SKU) */}
                                  <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-300 dark:border-slate-700 shadow-2xs overflow-hidden">
                                    <div className="px-3.5 py-2.5 bg-slate-100/70 dark:bg-slate-800/70 border-b border-slate-300 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex items-center space-x-2">
                                        <History className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                                        <h5 className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                                          Item History &amp; Audit Trail: [{item.ItemID}] {item.ItemName}
                                        </h5>
                                      </div>
                                      <div className="flex items-center gap-2.5">
                                        {getItemHistoryLogs(item.ItemID).length > 0 && (
                                          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/70 border border-teal-200 dark:border-teal-800 text-[10.5px] font-semibold text-teal-700 dark:text-teal-300">
                                            <FileText className="w-3 h-3" />
                                            Click any trail entry to preview full slip in PDF Viewer
                                          </span>
                                        )}
                                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                          {getItemHistoryLogs(item.ItemID).length} recorded transaction{getItemHistoryLogs(item.ItemID).length === 1 ? '' : 's'}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="max-h-56 overflow-y-auto">
                                      {getItemHistoryLogs(item.ItemID).length === 0 ? (
                                        <div className="p-4 text-center text-xs text-slate-400 italic">
                                          {item.Description ? (
                                            <SearchHighlightText text={item.Description} query={searchQuery} />
                                          ) : (
                                            'No previous movement records logged for this item yet.'
                                          )}
                                        </div>
                                      ) : (
                                        <table className="w-full text-left text-xs border-collapse">
                                          <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 font-mono text-[10px] uppercase border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                                            <tr>
                                              <th className="py-2 px-3">Date / Time</th>
                                              <th className="py-2 px-3">Type</th>
                                              <th className="py-2 px-3 text-right">Qty</th>
                                              <th className="py-2 px-3">Reference / Voucher</th>
                                              <th className="py-2 px-3">Recipient / Dept / Supplier</th>
                                              <th className="py-2 px-3">Issuer</th>
                                              <th className="py-2 px-3">Details / Reason</th>
                                              <th className="py-2 px-3 text-center">PDF Slip</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                                            {getItemHistoryLogs(item.ItemID).map((log) => {
                                              const isDelivery = log.Type === 'DELIVERY';
                                              const isIssue = log.Type === 'ISSUE';
                                              const slipItemCount = countSlipItemsForMovementLog({
                                                log,
                                                movementLogs: safeMovementLogs,
                                                issuedDocs: safeIssuedDocs,
                                                receivedDocs: safeReceivedDocs,
                                                adjustmentDocs: safeAdjustmentDocs,
                                              });

                                              return (
                                                <tr
                                                  key={log.id}
                                                  role="button"
                                                  tabIndex={0}
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleMovementLogRowClick(log);
                                                  }}
                                                  onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ' ') {
                                                      e.preventDefault();
                                                      e.stopPropagation();
                                                      handleMovementLogRowClick(log);
                                                    }
                                                  }}
                                                  title={
                                                    slipItemCount > 1
                                                      ? `Click to preview complete voucher (${slipItemCount} items processed on this slip) in Authentic PDF Viewer`
                                                      : 'Click to preview voucher slip in Authentic PDF Viewer'
                                                  }
                                                  aria-label={`Preview ${log.Type} slip ${log.DocumentRef || log.id} in Authentic PDF Viewer${
                                                    slipItemCount > 1 ? ` (${slipItemCount} items on slip)` : ''
                                                  }`}
                                                  className="hover:bg-teal-50/80 dark:hover:bg-teal-950/35 active:bg-teal-100/70 dark:active:bg-teal-900/40 transition cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500"
                                                >
                                                  <td className="py-2 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                                    <SearchHighlightText text={log.Timestamp} query={searchQuery} />
                                                  </td>
                                                  <td className="py-2 px-3 whitespace-nowrap">
                                                    <span
                                                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold font-mono ${
                                                        isDelivery
                                                          ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300'
                                                          : isIssue
                                                          ? 'bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300'
                                                          : 'bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300'
                                                      }`}
                                                    >
                                                      <SearchHighlightText text={log.Type} query={searchQuery} />
                                                    </span>
                                                  </td>
                                                  <td className="py-2 px-3 text-right font-mono font-bold whitespace-nowrap">
                                                    <span
                                                      className={
                                                        isDelivery
                                                          ? 'text-emerald-600 dark:text-emerald-400'
                                                          : isIssue
                                                          ? 'text-blue-600 dark:text-blue-400'
                                                          : 'text-purple-600 dark:text-purple-400'
                                                      }
                                                    >
                                                      {isDelivery ? `+${log.Qty}` : isIssue ? `-${log.Qty}` : `${log.Qty >= 0 ? '+' : ''}${log.Qty}`}
                                                    </span>
                                                  </td>
                                                  <td className="py-2 px-3 font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-1.5">
                                                      <span className="font-semibold group-hover:text-teal-700 dark:group-hover:text-teal-300 group-hover:underline">
                                                        <SearchHighlightText text={log.DocumentRef || log.id} query={searchQuery} />
                                                      </span>
                                                      {slipItemCount > 1 && (
                                                        <span
                                                          className="inline-flex items-center px-1.5 py-0.2 rounded-full text-[9.5px] font-sans font-bold bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700"
                                                          title={`This slip includes ${slipItemCount} items processed together — all will be shown`}
                                                        >
                                                          {slipItemCount} items
                                                        </span>
                                                      )}
                                                    </div>
                                                  </td>
                                                  <td className="py-2 px-3 text-slate-700 dark:text-slate-300 truncate max-w-[150px]">
                                                    <SearchHighlightText text={log.DeptName || (isDelivery ? 'Stock Receiving' : 'General')} query={searchQuery} />
                                                  </td>
                                                  <td className="py-2 px-3 text-slate-600 dark:text-slate-400 truncate max-w-[130px]">
                                                    <SearchHighlightText text={log.IssuerName || log.IssuerID} query={searchQuery} />
                                                  </td>
                                                  <td className="py-2 px-3 text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                                                    <SearchHighlightText text={log.DiscrepancyNotes || log.DiscrepancyReason || log.AdjustmentReason || 'Standard Movement'} query={searchQuery} />
                                                  </td>
                                                  <td className="py-2 px-3 text-center whitespace-nowrap">
                                                    <button
                                                      type="button"
                                                      onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleMovementLogRowClick(log);
                                                      }}
                                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 group-hover:bg-teal-600 group-hover:text-white group-hover:border-teal-600 transition cursor-pointer"
                                                      title="Preview full slip in Authentic PDF Viewer"
                                                    >
                                                      <FileText className="w-3 h-3 shrink-0" />
                                                      <span>Preview</span>
                                                    </button>
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
              </tbody>
            </table>
          </div>
        </div>
        )
      ) : (
        /* 2. EXCEL APPLICATION WINDOW CONTAINER (FOR OTHER SHEETS: MOVEMENT LOG, ADMIN CONFIG, ADJUSTMENT HUB) */
        <div className="bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden font-sans transition-colors">
          {/* 1. EXCEL WORKBOOK HEADER */}
          <div className="bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-300 px-4 py-2.5 flex items-center justify-between border-b-2 border-slate-300 dark:border-slate-800 text-xs select-none">
            <div className="flex items-center space-x-3">
              <div className="flex items-center space-x-1.5 font-bold text-teal-700 dark:text-teal-400">
                <FileSpreadsheet className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>Stationery_&_Cleaning_System.xlsm [32-Bit VBA]</span>
              </div>
              <span className="text-[10px] bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 px-2 py-0.5 rounded font-mono font-medium">
                AutoSave ON
              </span>
            </div>

            <div className="flex items-center space-x-4 text-[11px]">
              {currentUser ? (
                <span className="text-teal-700 dark:text-teal-400 font-mono font-semibold flex items-center gap-1.5 bg-teal-50 dark:bg-teal-950/60 px-2.5 py-1 rounded-md border border-teal-200 dark:border-teal-800/60">
                  <Shield className="w-3.5 h-3.5" /> Active Session: {currentUser.IssuerName} ({currentUser.IssuerID})
                  {isSuperiorAdmin && (
                    <span className="bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[9px] px-1.5 py-0.2 rounded font-bold border border-amber-500/30">
                      SUPERIOR ADMIN
                    </span>
                  )}
                </span>
              ) : (
                <button
                  onClick={handleOpenLogin}
                  className="text-amber-700 dark:text-amber-400 hover:text-amber-800 dark:hover:text-amber-300 font-bold underline flex items-center gap-1 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" /> Trigger Workbook_Open Login
                </button>
              )}
            </div>
          </div>

          {/* 2. WORKSHEET CANVAS TOOLBAR */}
          <div className="bg-slate-50 dark:bg-slate-900/90 px-4 py-3 border-b-2 border-slate-300 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            {/* Active Sheet Name Header */}
            <div className="flex items-center space-x-2">
              <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400">ACTIVE WORKSHEET:</span>
              <span className="text-sm font-bold text-teal-700 dark:text-teal-400 font-mono bg-white dark:bg-slate-800 px-2.5 py-1 rounded border border-teal-300 dark:border-teal-500/30 shadow-xs">
                Sheet: {activeSheet}
              </span>
            </div>

            {/* Search & Filter Controls for Movement_Log */}
            {activeSheet === 'Movement_Log' && (
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                {/* Type Filter Buttons */}
                <div className="flex items-center space-x-1 bg-white dark:bg-slate-800 p-1 rounded-lg border border-slate-300 dark:border-slate-700 shadow-xs">
                  <button
                    type="button"
                    onClick={() => setMovementTypeFilter('ALL')}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition cursor-pointer ${
                      movementTypeFilter === 'ALL'
                        ? 'bg-teal-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    All ({safeMovementLogs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovementTypeFilter('DELIVERY')}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition cursor-pointer ${
                      movementTypeFilter === 'DELIVERY'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Deliveries ({safeMovementLogs.filter((m) => m?.Type === 'DELIVERY').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovementTypeFilter('ISSUE')}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition cursor-pointer ${
                      movementTypeFilter === 'ISSUE'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Issues ({safeMovementLogs.filter((m) => m?.Type === 'ISSUE').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMovementTypeFilter('ADJUSTMENT')}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition cursor-pointer ${
                      movementTypeFilter === 'ADJUSTMENT'
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Adjustments ({safeMovementLogs.filter((m) => m?.Type === 'ADJUSTMENT').length})
                  </button>
                </div>

                {/* Movement Search Input */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search log ref, item, reason..."
                    value={movementSearchQuery}
                    onChange={(e) => setMovementSearchQuery(e.target.value)}
                    className="pl-8 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-mono text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:ring-1 focus:ring-teal-500 w-48 sm:w-64"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 4. WORKSHEET GRID AREA */}
          <div className="bg-slate-100/60 dark:bg-slate-950 p-4 min-h-[420px] max-h-[560px] overflow-auto">
          {/* SHEET 2: Movement_Log (READ-ONLY AUDIT TRAIL — INTERACTIVE TO OPEN GENERATED DOCUMENTS) */}
          {activeSheet === 'Movement_Log' && (
            <div className="space-y-3">
              {/* Movement Log Banner */}
              <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 shadow-xs">
                <div className="flex items-center space-x-2">
                  <Shield className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                  <span>
                    <strong className="text-slate-900 dark:text-white">Read-Only Audit Trail:</strong> Immutable movement history. <span className="text-amber-700 dark:text-amber-300 font-bold">Click any row</span> to open and reprint the generated voucher PDF.
                  </span>
                </div>
                <div className="flex items-center space-x-2 text-[11px]">
                  <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded border border-slate-200 dark:border-slate-700 font-mono">
                    Direct Edit: Disabled (Read-Only)
                  </span>
                  <span className="px-2 py-0.5 bg-teal-50 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300 rounded border border-teal-200 dark:border-teal-800 font-mono font-bold">
                    Reprint Allowed
                  </span>
                </div>
              </div>

              {/* Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px] uppercase border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Timestamp</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Type</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Doc Reference / Location</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Item Description</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-700 text-right">Delta Qty</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Dept / Reason</th>
                      <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Issuer / Auditor</th>
                      <th className="p-2.5 text-center">Open & Reprint</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200 font-mono text-[11px]">
                    {isLoading ? (
                      Array.from({ length: 8 }).map((_, idx) => (
                        <tr key={`mov-skeleton-${idx}`} className="animate-pulse">
                          <td className="p-2.5 border-r border-slate-200 dark:border-slate-800">
                            <div className="h-3 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                          </td>
                          <td className="p-2.5 border-r border-slate-200 dark:border-slate-800">
                            <div className="h-4 w-16 bg-slate-200 dark:bg-slate-800 rounded" />
                          </td>
                          <td className="p-2.5 border-r border-slate-200 dark:border-slate-800">
                            <div className="h-3.5 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                          </td>
                          <td className="p-2.5 border-r border-slate-200 dark:border-slate-800">
                            <div className="h-3.5 w-40 bg-slate-200 dark:bg-slate-800 rounded" />
                          </td>
                          <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 text-right">
                            <div className="h-3.5 w-10 ml-auto bg-slate-200 dark:bg-slate-800 rounded" />
                          </td>
                          <td className="p-2.5 border-r border-slate-200 dark:border-slate-800">
                            <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
                          </td>
                          <td className="p-2.5 border-r border-slate-200 dark:border-slate-800">
                            <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-800 rounded" />
                          </td>
                          <td className="p-2.5 text-center">
                            <div className="h-5 w-16 mx-auto bg-slate-200 dark:bg-slate-800 rounded" />
                          </td>
                        </tr>
                      ))
                    ) : filteredMovementLogs.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-slate-400 italic">
                          No movement log entries match search filter.
                        </td>
                      </tr>
                    ) : (
                      <AnimatePresence mode="popLayout" initial={false}>
                        {filteredMovementLogs.map((log) => {
                          const isDelivery = log.Type === 'DELIVERY';
                          const isAdjustment = log.Type === 'ADJUSTMENT';
                          return (
                            <motion.tr
                              key={log.id}
                              layout
                              initial={{ opacity: 0, y: -8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.95 }}
                              transition={{ duration: 0.2 }}
                              onClick={() => handleMovementLogRowClick(log)}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/90 active:bg-slate-100 dark:active:bg-slate-700 transition cursor-pointer group"
                              title="Click row to open generated voucher PDF for reprinting"
                            >
                              <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
                                {log.Timestamp}
                              </td>
                              <td className="p-2.5 border-r border-slate-200 dark:border-slate-800">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                    isDelivery
                                      ? 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                      : isAdjustment
                                      ? 'bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                      : 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  }`}
                                >
                                  {log.Type}
                                </span>
                              </td>
                              <td className="p-2.5 border-r border-slate-200 dark:border-slate-800">
                                <div className="flex items-center space-x-1.5">
                                  <FolderOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                  <span className="font-bold text-slate-800 dark:text-slate-200 group-hover:text-amber-700 dark:group-hover:text-amber-300 transition">
                                    {log.DocumentRef || (isDelivery ? 'GRN-Voucher' : isAdjustment ? 'ADJ-Voucher' : 'Issue-Slip')}
                                  </span>
                                </div>
                              </td>
                              <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 font-sans font-medium text-slate-900 dark:text-slate-100">
                                {log.ItemName}
                              </td>
                              <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 text-right font-bold text-slate-900 dark:text-slate-100 font-mono">
                                <MovementQtyDisplay movement={log} />
                              </td>
                              <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 text-teal-700 dark:text-teal-400 font-bold font-sans">
                                {isAdjustment ? (
                                  <span className="text-amber-700 dark:text-amber-300">
                                    {log.DiscrepancyReason || log.DeptName}
                                  </span>
                                ) : log.DeptID !== 'N/A' ? (
                                  `${log.DeptID} (${log.DeptName})`
                                ) : (
                                  log.DeptName
                                )}
                              </td>
                              <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 text-amber-800 dark:text-amber-400 font-bold font-sans">
                                {log.IssuerName || log.IssuerID} ({log.IssuerID})
                              </td>
                              <td className="p-2.5 text-center">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMovementLogRowClick(log);
                                  }}
                                  className={`px-2 py-1 rounded text-[10px] font-bold border flex items-center justify-center space-x-1 mx-auto transition ${
                                    isDelivery
                                      ? 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/60 dark:text-blue-300 dark:border-blue-700 dark:hover:bg-blue-800'
                                      : isAdjustment
                                      ? 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900/60 dark:text-amber-300 dark:border-amber-700 dark:hover:bg-amber-800'
                                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/60 dark:text-emerald-300 dark:border-emerald-700 dark:hover:bg-emerald-800'
                                  }`}
                                >
                                  <span>{isDelivery ? 'View GRN' : isAdjustment ? 'View ADJ' : 'View Slip'}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              </td>
                            </motion.tr>
                          );
                        })}
                      </AnimatePresence>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SHEET 3: Admin_Config */}
          {activeSheet === 'Admin_Config' && (
            <div className="space-y-6">
              {/* Admins Table */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold text-teal-700 dark:text-teal-400 font-mono uppercase flex items-center gap-1.5">
                    <Shield className="w-4 h-4" /> Admin_Config Table 1: Registered User Accounts &amp; Permissions
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedUserIdForModal(null);
                      setActiveModal('userManagement');
                    }}
                    className="flex items-center space-x-1.5 px-3 py-1 bg-amber-600 hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-500 text-white font-bold rounded-lg text-xs shadow-xs transition cursor-pointer whitespace-nowrap"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Manage User Accounts &amp; Permissions</span>
                  </button>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px] uppercase border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Issuer Work ID</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Issuer Name</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Role</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Status</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Permissions</th>
                        <th className="p-2.5 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                      <AnimatePresence mode="popLayout" initial={false}>
                        {safeAdmins.map((adm) => {
                          const permSummary = countAllowedPermissions(adm);
                          return (
                            <motion.tr
                              key={adm.IssuerID}
                              layout
                              initial={{ opacity: 0, y: -6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.95 }}
                              transition={{ duration: 0.18 }}
                              onClick={() => {
                                setSelectedUserIdForModal(adm.IssuerID);
                                setActiveModal('userManagement');
                              }}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                              title={`Click to assign or restrict system permissions for ${adm.IssuerName}`}
                            >
                              <td className="p-2.5 font-mono font-bold text-amber-700 dark:text-amber-400 border-r border-slate-200 dark:border-slate-800">{adm.IssuerID}</td>
                              <td className="p-2.5 font-bold border-r border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">{adm.IssuerName}</td>
                              <td className="p-2.5 text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800">{adm.Role}</td>
                              <td className="p-2.5 border-r border-slate-200 dark:border-slate-800">
                                <span className={`font-semibold text-[11px] ${adm.Active ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                  {adm.Active ? 'Active' : 'Blocked'}
                                </span>
                              </td>
                              <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 font-mono text-[11px] tabular-nums">
                                <span className="font-bold text-teal-700 dark:text-teal-300">
                                  {permSummary.allowed}/{permSummary.total}
                                </span>{' '}
                                <span className="text-slate-500 dark:text-slate-400">Allowed</span>
                              </td>
                              <td className="p-2.5 text-center">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedUserIdForModal(adm.IssuerID);
                                    setActiveModal('userManagement');
                                  }}
                                  className="px-2.5 py-1 bg-teal-600 hover:bg-teal-500 text-white rounded-md text-[11px] font-bold transition whitespace-nowrap cursor-pointer"
                                >
                                  Assign Permissions
                                </button>
                              </td>
                            </motion.tr>
                          );
                        })}
                      </AnimatePresence>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Departments Reference Table */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold text-blue-700 dark:text-blue-400 font-mono uppercase flex items-center gap-1.5">
                    <Layers className="w-4 h-4" /> Admin_Config Table 2: Department Master Lookup
                  </h4>
                  <button
                    onClick={() => handleOpenProcurementTab('departments')}
                    className="text-xs text-teal-700 dark:text-teal-400 font-semibold hover:underline flex items-center gap-1"
                  >
                    <Building2 className="w-3.5 h-3.5" /> Manage / Edit Departments
                  </button>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px] uppercase border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Dept ID</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Dept Name</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Dept Head Name</th>
                        <th className="p-2.5">Dept Head Email</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                      <AnimatePresence mode="popLayout" initial={false}>
                        {safeDepartments.map((dept) => (
                          <motion.tr
                            key={dept.DeptID}
                            layout
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            transition={{ duration: 0.18 }}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          >
                            <td className="p-2.5 font-mono font-bold text-teal-700 dark:text-teal-400 border-r border-slate-200 dark:border-slate-800">{dept.DeptID}</td>
                            <td className="p-2.5 font-bold border-r border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">{dept.DeptName}</td>
                            <td className="p-2.5 text-slate-700 dark:text-slate-300 border-r border-slate-200 dark:border-slate-800">{dept.DeptHeadName}</td>
                            <td className="p-2.5 font-mono text-slate-600 dark:text-slate-400">{dept.DeptHeadEmail}</td>
                          </motion.tr>
                        ))}
                      </AnimatePresence>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Managers Master Directory Table */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold text-purple-700 dark:text-purple-400 font-mono uppercase flex items-center gap-1.5">
                    <Building2 className="w-4 h-4" /> Admin_Config Table 3: Managers Master Directory (Direct Requisitions)
                  </h4>
                  <button
                    onClick={() => handleOpenProcurementTab('departments')}
                    className="text-xs text-blue-700 dark:text-blue-400 font-semibold hover:underline flex items-center gap-1"
                  >
                    <Building2 className="w-3.5 h-3.5" /> Manage / Create Managers
                  </button>
                </div>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px] uppercase border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Manager ID</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Manager Full Name</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Email Address</th>
                        <th className="p-2.5">Requisition Mode</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                      <AnimatePresence mode="popLayout" initial={false}>
                        {safeManagers.map((mgr) => (
                          <motion.tr
                            key={mgr.ManagerID}
                            layout
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95 }}
                            transition={{ duration: 0.18 }}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/60"
                          >
                            <td className="p-2.5 font-mono font-bold text-blue-700 dark:text-blue-400 border-r border-slate-200 dark:border-slate-800">{mgr.ManagerID}</td>
                            <td className="p-2.5 font-bold border-r border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">{mgr.ManagerName}</td>
                            <td className="p-2.5 font-mono text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800">{mgr.Email}</td>
                            <td className="p-2.5">
                              <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 rounded font-mono text-[10px] font-bold border border-blue-200 dark:border-blue-800">
                                Direct Stock Requisition
                              </span>
                            </td>
                          </motion.tr>
                        ))}
                      </AnimatePresence>
                      {safeManagers.length === 0 && (
                        <tr>
                          <td colSpan={4} className="p-4 text-center text-slate-400 italic text-xs">
                            No managers registered. Click "Manage / Create Managers" to add one.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Table 4: Workbook Data Storage, Automated Backups & Disaster Recovery Registry */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold text-purple-700 dark:text-purple-400 font-mono uppercase flex items-center gap-1.5">
                    <Database className="w-4 h-4" /> Admin_Config Table 4: Workbook Data Storage & Disaster Recovery Registry
                  </h4>
                  <button
                    onClick={handleOpenBackupRecovery}
                    className="flex items-center space-x-1.5 px-3 py-1 bg-purple-600 hover:bg-purple-700 dark:bg-purple-600 dark:hover:bg-purple-500 text-white font-bold rounded-lg text-xs shadow-xs transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Launch Backup & Disaster Recovery Center</span>
                  </button>
                </div>

                {/* Storage & Frequency Status Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-3">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 rounded-xl shadow-xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase font-mono">Backup Frequency</div>
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-0.5">Every 60m + On Transaction</div>
                    <div className="text-[10px] text-emerald-600 font-semibold mt-1">RPO = 0 Min (Zero Loss)</div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 rounded-xl shadow-xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase font-mono">Recovery Target (RTO)</div>
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-0.5">&lt; 3 Minutes</div>
                    <div className="text-[10px] text-blue-600 font-semibold mt-1">1-Click Point-in-Time Restore</div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 rounded-xl shadow-xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase font-mono">Archive Retention</div>
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 mt-0.5">30-Day Rolling Vault</div>
                    <div className="text-[10px] text-purple-600 font-semibold mt-1">Auto Prune &gt; 30 Days</div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 rounded-xl shadow-xs">
                    <div className="text-[10px] font-bold text-slate-500 uppercase font-mono">Active Snapshots</div>
                    <div className="text-xs font-bold text-purple-700 dark:text-purple-400 font-mono mt-0.5">{safeBackups.length} Available</div>
                    <div className="text-[10px] text-slate-500 font-mono truncate mt-1">Dir: \Backups\</div>
                  </div>
                </div>

                {/* Table of Snapshots */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[11px] uppercase border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Snapshot ID</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Timestamp</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Type</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">File Name</th>
                        <th className="p-2.5 border-r border-slate-200 dark:border-slate-700">Payload Scope</th>
                        <th className="p-2.5">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                      {safeBackups.slice(0, 4).map((b) => (
                        <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                          <td className="p-2.5 font-mono font-bold text-purple-700 dark:text-purple-400 border-r border-slate-200 dark:border-slate-800">{b.id}</td>
                          <td className="p-2.5 font-mono text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800">{b.timestamp}</td>
                          <td className="p-2.5 border-r border-slate-200 dark:border-slate-800">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase font-mono bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              {b.type}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono text-[11px] text-slate-900 dark:text-slate-100 border-r border-slate-200 dark:border-slate-800">{b.fileName}</td>
                          <td className="p-2.5 text-[11px] text-slate-600 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800">
                            {b.itemCount} Items | {b.movementCount} Logs | {b.departmentCount} Depts
                          </td>
                          <td className="p-2.5">
                            <button
                              onClick={handleOpenBackupRecovery}
                              className="text-purple-600 hover:text-purple-700 font-bold hover:underline text-xs"
                            >
                              Restore / View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 4D. ADJUSTMENT_HUB / ADMIN DASHBOARD SHEET */}
          {activeSheet === 'Adjustment_Hub' && canApproveAdjustReq && (
            <div className="space-y-4">
              <AdminDashboardView
                currentUser={currentUser}
                adjustmentRequests={adjustmentRequests}
                activeTimedWindow={activeTimedWindow}
                onApproveAndExecuteRequest={onApproveAndExecuteRequest}
                onGrantTimedAccess={onGrantTimedAccess}
                onRevokeTimedAccess={onRevokeTimedAccess}
                onRejectRequest={onRejectRequest}
                onOpenModalHub={() => setActiveModal('superiorAdjustmentManager')}
              />
            </div>
          )}
        </div>

        {/* 5. EXCEL SHEET TABS (BOTTOM) - Master_Stock and Movement_Log removed to eliminate redundancy with sidebar navigation */}
        <div className="bg-slate-100 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-4 py-2 flex items-center justify-between text-xs select-none">
          <div className="flex items-center space-x-1">
            {canApproveAdjustReq && (
              <button
                key="Adjustment_Hub"
                onClick={() => handleSheetTabClick('Adjustment_Hub')}
                className={`px-4 py-1.5 rounded-t-lg font-mono text-xs font-semibold transition border-t-2 flex items-center gap-1.5 ${
                  activeSheet === 'Adjustment_Hub'
                    ? 'bg-white dark:bg-slate-950 text-teal-700 dark:text-teal-400 border-teal-600 dark:border-teal-400 shadow-xs'
                    : 'bg-slate-200/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border-transparent'
                }`}
                title="Adjustment_Hub"
              >
                <SlidersHorizontal className="w-3 h-3 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>Adjustment_Hub</span>
                {pendingRequestsCount > 0 && (
                  <span className="px-1.5 py-0.2 bg-amber-400 text-rose-950 rounded-full text-[9px] font-black animate-pulse font-mono">
                    {pendingRequestsCount}
                  </span>
                )}
              </button>
            )}
            {isSuperiorAdmin && (
              <button
                key="Admin_Config"
                onClick={() => handleSheetTabClick('Admin_Config')}
                className={`px-4 py-1.5 rounded-t-lg font-mono text-xs font-semibold transition border-t-2 flex items-center gap-1.5 ${
                  activeSheet === 'Admin_Config'
                    ? 'bg-white dark:bg-slate-950 text-teal-700 dark:text-teal-400 border-teal-600 dark:border-teal-400 shadow-xs'
                    : 'bg-slate-200/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border-transparent'
                }`}
                title="Admin_Config"
              >
                <Crown className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Admin_Config</span>
              </button>
            )}
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center gap-1.5 ml-1">
              <Layers className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Active View: <strong className="text-slate-800 dark:text-slate-200 font-semibold">{activeSheet}</strong></span>
            </span>
          </div>

          <div className="text-[11px] text-slate-500 font-mono hidden sm:block">
            Excel 32-bit Win32 VBA | Macro Enabled (.xlsm)
          </div>
        </div>
      </div>
      )}

      {/* RENDER MODAL DIALOGUES OVERLAY */}
      {activeModal === 'login' && (
        <LoginDialog
          admins={admins}
          onSuccess={handleLoginSuccess}
          onCancel={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'navigation' && currentUser && (
        <NavigationDialog
          issuerName={currentUser.IssuerName}
          issuerId={currentUser.IssuerID}
          onSelectOption={handleSelectNavOption}
          onOpenBackupRecovery={canManageBackups ? handleOpenBackupRecovery : undefined}
          onOpenReorderReport={() => setActiveModal('reorderReport')}
          belowThresholdCount={belowSafetyThresholdCount}
          onClose={() => {
            setActiveSheet('Master_Stock');
            setActiveModal('none');
          }}
          onLogout={() => {
            setCurrentUser(null);
            setActiveSheet('Master_Stock');
            setActiveModal('none');
          }}
        />
      )}

      {activeModal === 'procurement' && (
        <ProcurementOperationsDialog
          key={`${procurementInitialTab}-${procurementInitialItemId ?? ''}-${procurementInitialItemIds?.join(',') ?? ''}-${procurementInitialDeliveryMode ?? ''}`}
          initialTab={procurementInitialTab}
          initialItemId={procurementInitialItemId}
          initialItemIds={procurementInitialItemIds}
          initialDeliveryMode={procurementInitialDeliveryMode}
          stockItems={stockItems}
          departments={departments}
          issuerName={currentUser ? currentUser.IssuerName : 'Sarah Jenkins'}
          issuerId={currentUser ? currentUser.IssuerID : 'ADM001'}
          currentUser={currentUser}
          activeTimedWindow={activeTimedWindow}
          adjustmentRequests={adjustmentRequests}
          onOpenRequestsModal={() => setActiveModal('adjustmentRequests')}
          onOpenSuperiorManagerModal={() => setActiveModal('superiorAdjustmentManager')}
          pendingRequestsCount={pendingRequestsCount}
          onSaveDelivery={onSaveDelivery}
          onSaveBulkDeliveries={onSaveBulkDeliveries}
          onTriggerReceivedDocPreview={(doc) => {
            setActiveReceivedDocForPreview(doc);
            setActiveModal('receivedDocPreview');
          }}
          onSaveAdjustment={handleSaveAdjustmentWithAutoClose}
          onAddNewStockItem={onAddNewStockItem}
          onUpdateStockItemName={onUpdateStockItemName}
          onUpdateStockItem={onUpdateStockItem}
          onDeleteStockItem={onDeleteStockItem}
          onAddDepartment={onAddDepartment}
          onUpdateDepartment={onUpdateDepartment}
          onDeleteDepartment={onDeleteDepartment}
          managers={managers}
          onAddManager={onAddManager}
          onUpdateManager={onUpdateManager}
          onDeleteManager={onDeleteManager}
          onTriggerIssuePreview={handleTriggerIssuePreview}
          onClose={() => {
            setActiveModal('none');
            setProcurementInitialItemId(undefined);
            setProcurementInitialItemIds(undefined);
            setProcurementInitialDeliveryMode(undefined);
          }}
        />
      )}

      {/* Stock Adjustment Request Modal (Standard Staff & Non-Admins) */}
      {activeModal === 'adjustmentRequests' && (
        <StockAdjustmentRequestModal
          isOpen={true}
          currentUser={currentUser}
          stockItems={stockItems}
          userRequests={adjustmentRequests}
          activeTimedWindow={activeTimedWindow}
          initialSelectedItems={adjustmentInitialItems}
          onSubmitRequest={(req) => {
            return onCreateAdjustmentRequest(req);
          }}
          onOpenDirectAdjustmentTab={() => {
            setProcurementInitialTab('adjustment');
            setProcurementInitialItemId(undefined);
            setProcurementInitialItemIds(undefined);
            setProcurementInitialDeliveryMode(undefined);
            setActiveModal('procurement');
          }}
          onClose={() => {
            setActiveModal('none');
            setAdjustmentInitialItems([]);
          }}
        />
      )}

      {/* Superior Admin Stock Adjustment Requests Hub & Timed Access Manager Modal (ADM001 Only) */}
      {activeModal === 'superiorAdjustmentManager' && (
        <SuperiorAdminAdjustmentManagerModal
          isOpen={true}
          currentUser={currentUser}
          stockItems={stockItems}
          requests={adjustmentRequests}
          activeTimedWindow={activeTimedWindow}
          onApproveAndExecuteRequest={async (requestId, adminNotes) => {
            if (!onApproveAndExecuteRequest) return;
            const adjDoc = await onApproveAndExecuteRequest(requestId, adminNotes);
            if (adjDoc && typeof adjDoc === 'object') {
              await handleOpenMovementDocument({ type: 'ADJUSTMENT', data: adjDoc });
              showToast(
                'Adjustment Batch Authorized & PDF Ready',
                'success',
                `Voucher ${adjDoc.voucherNumber} committed to Master_Stock and opened in PDF Preview.`,
                5000
              );
            }
            return adjDoc;
          }}
          onGrantTimedAccess={onGrantTimedAccess}
          onRevokeTimedAccess={onRevokeTimedAccess}
          onRejectRequest={onRejectRequest}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'preview' && tempIssueDept && (
        <PreviewConfirmationModal
          dept={tempIssueDept}
          cart={tempIssueCart}
          issuerId={currentUser ? currentUser.IssuerID : 'ADM001'}
          issuerName={currentUser ? currentUser.IssuerName : 'Sarah Jenkins'}
          onConfirmExecute={handleConfirmExecuteIssue}
          onCancel={() => {
            setProcurementInitialTab('issue');
            setActiveModal('procurement');
          }}
        />
      )}

      {activeModal === 'docPreview' && activeDocForPreview && (
        <DocumentViewerModal
          document={{ type: 'ISSUE', data: activeDocForPreview }}
          pdfFile={activeDocPdfFile || undefined}
          currentUser={currentUser}
          zIndex="z-[1002]"
          onClose={() => {
            if (activeDocPdfFile) URL.revokeObjectURL(activeDocPdfFile.url);
            setActiveDocPdfFile(null);
            setActiveDocForPreview(null);
            setActiveModal('none');
          }}
        />
      )}

      {activeModal === 'issuedArchive' && (
        <IssuedDocumentsArchiveModal
          issuedDocs={issuedDocs}
          onOpenPreview={(doc) => {
            void handleOpenIssueDocument(doc);
          }}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'receivedDocPreview' && activeReceivedDocForPreview && (
        <ReceivedPdfPreviewModal
          doc={activeReceivedDocForPreview}
          currentUser={currentUser}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'userManagement' && (
        <UserManagementModal
          currentUser={currentUser}
          admins={admins}
          initialSelectedUserId={selectedUserIdForModal}
          onAddAdmin={onAddAdmin}
          onUpdateAdmin={onUpdateAdmin}
          onResetPassword={onResetAdminPassword}
          onDeleteAdmin={onDeleteAdmin}
          onClose={() => {
            setSelectedUserIdForModal(null);
            setActiveModal('none');
          }}
        />
      )}

      {/* Stock Reorder & Safety Threshold Report Modal */}
      {activeModal === 'reorderReport' && (
        <React.Suspense fallback={null}>
          <ReorderReportModal
            stockItems={stockItems}
            currentUser={currentUser}
            masterFolderPath={masterFolderPath}
            onClose={() => setActiveModal('none')}
            onBulkRestock={(items) => {
              handleTriggerBulkRestock(items, 'GRN');
            }}
          />
        </React.Suspense>
      )}

      {/* Automated Low Stock Warning UI Overlay (Visible on Master Stock Sheet) */}
      {activeSheet === 'Master_Stock' &&
        !isLoading &&
        reorderSummary.belowThresholdCount > 0 &&
        !isLowStockOverlayDismissed && (
          <LowStockWarningOverlay
            summary={reorderSummary}
            isMinimized={isLowStockOverlayMinimized}
            onToggleMinimize={() => setIsLowStockOverlayMinimized((prev) => !prev)}
            onDismiss={() => setIsLowStockOverlayDismissed(true)}
            onGenerateRequisition={(selectedAnalyses) => {
              setRequisitionPreviewItems(selectedAnalyses);
            }}
            onFilterLowStockSheet={() => {
              setStockStatusFilter('low_stock');
              showToast(
                'Master Stock Filtered',
                'info',
                `Showing ${reorderSummary.belowThresholdCount} items at or below safety threshold.`
              );
            }}
            onOpenReorderReport={() => setActiveModal('reorderReport')}
          />
        )}

      {/* Purchase Requisition Modal Triggered from Low Stock Warning Overlay */}
      {requisitionPreviewItems && requisitionPreviewItems.length > 0 && (
        <React.Suspense fallback={null}>
          <PurchaseRequisitionModal
            itemsAnalysis={requisitionPreviewItems}
            currentUser={currentUser}
            masterFolderPath={masterFolderPath}
            resolveSupplier={getLastSupplierForItem}
            onProceedToBulkRestock={(items) => {
              handleTriggerBulkRestock(items, 'GRN');
            }}
            onClose={() => setRequisitionPreviewItems(null)}
          />
        </React.Suspense>
      )}

      {/* Backup & Disaster Recovery Center Modal (Permitted Users Only) */}
      {activeModal === 'backupRecovery' && canManageBackups && (
        <BackupRecoveryModal
          isOpen={true}
          backups={backups}
          backupPolicy={backupPolicy}
          currentUser={currentUser}
          masterFolderPath={masterFolderPath}
          currentStock={stockItems}
          currentLogs={movementLogs}
          currentAdmins={admins}
          currentDepartments={departments}
          currentManagers={managers}
          currentIssuedDocs={issuedDocs}
          currentReceivedDocs={receivedDocs}
          currentAdjustmentDocs={adjustmentDocs}
          onCreateBackup={onCreateBackup}
          onRestoreBackup={onRestoreBackup}
          onImportBackup={onImportBackup}
          onClose={() => setActiveModal('none')}
        />
      )}

      {/* Master Folder Path Configuration Modal (Superior Admin only) */}
      {showFolderConfigModal && (
        <MasterFolderConfigModal
          currentPath={masterFolderPath}
          onSavePath={onUpdateMasterFolderPath}
          onClose={() => setShowFolderConfigModal(false)}
        />
      )}

      {showStockImportWizard && (
        <React.Suspense fallback={null}>
          <BulkStockImportWizard
            existingItems={safeStockItems}
            onImport={onAddBulkStockItems}
            onClose={() => setShowStockImportWizard(false)}
          />
        </React.Suspense>
      )}

      {/* Bulk Batch Property Update Modal */}
      {showBatchUpdateModal && (
        <BulkBatchUpdateModal
          isOpen={showBatchUpdateModal}
          selectedItems={selectedStockItems}
          onApplyBatchUpdate={handleApplyBatchUpdate}
          onApplyUpdates={handleApplyBatchUpdate}
          onClose={() => setShowBatchUpdateModal(false)}
        />
      )}

      {/* Bulk Delete Gated Confirmation Modal (Superior Admin Rachel Pickard only) */}
      {showBulkDeleteModal && (
        <BulkDeleteConfirmationModal
          isOpen={showBulkDeleteModal}
          selectedItems={selectedStockItems}
          issuerName={currentUser?.IssuerName || 'Rachel Pickard'}
          issuerId={currentUser?.IssuerID || 'ADM001'}
          onConfirm={handleConfirmBulkDelete}
          onClose={() => setShowBulkDeleteModal(false)}
        />
      )}

      {/* Bulk Restock / Interactive Bulk Receive Review & Confirmation Modal */}
      {showBulkDeliveryConfirmModal && (
        <BulkDeliveryConfirmationModal
          mode={bulkDeliveryModalMode}
          deliveries={bulkDeliveryReviewItems}
          items={bulkDeliveryReviewItems}
          departments={departments}
          allStockItems={stockItems}
          isSuperiorAdmin={isSuperiorAdmin}
          issuerId={currentUser ? currentUser.IssuerID : 'ADM001'}
          issuerName={currentUser ? currentUser.IssuerName : 'Rachel Pickard'}
          onConfirm={handleConfirmBulkDeliveryModal}
          onCancel={() => setShowBulkDeliveryConfirmModal(false)}
          onClose={() => setShowBulkDeliveryConfirmModal(false)}
        />
      )}

      {/* Bulk Issue — Single Combined Stock Issue Voucher (SIV) Modal */}
      {showBulkIssueVoucherModal && (
        <BulkIssueVoucherModal
          isOpen={showBulkIssueVoucherModal}
          selectedItems={bulkIssueModalItems}
          allStockItems={stockItems}
          departments={departments}
          managers={managers}
          issuerId={currentUser ? currentUser.IssuerID : 'ADM001'}
          issuerName={currentUser ? currentUser.IssuerName : 'Rachel Pickard'}
          onConfirmExecute={async (dept, cart, customSivRef) => {
            await handleConfirmExecuteIssue(cart, dept, {
              slipPrefix: 'SIV',
              customRef: customSivRef,
              voucherTitle: 'STOCK ISSUE VOUCHER (SIV)',
            });
            setShowBulkIssueVoucherModal(false);
            handleClearSelection();
            setIsMultiSelectMode(false);
          }}
          onClose={() => setShowBulkIssueVoucherModal(false)}
        />
      )}

      {/* Interactive Movement Log Document Viewer Modal (Reprint & PDF Voucher View) */}
      {selectedMovementDoc && (
        <DocumentViewerModal
          document={selectedMovementDoc}
          pdfFile={selectedMovementPdfFile || undefined}
          currentUser={currentUser}
          zIndex="z-[1002]"
          onClose={() => {
            if (selectedMovementPdfFile) URL.revokeObjectURL(selectedMovementPdfFile.url);
            setSelectedMovementPdfFile(null);
            setSelectedMovementDoc(null);
          }}
        />
      )}

      {/* Right-Click Stock Item Quick Actions Context Menu Modal */}
      <AnimatePresence>
        {isContextMenuOpen && (
          <StockItemContextMenuModal
            key={contextMenuItem?.ItemID || 'context-menu'}
            isOpen={isContextMenuOpen}
            item={contextMenuItem}
            selectedItems={selectedStockItems}
            position={contextMenuPos}
            onClose={() => {
              setIsContextMenuOpen(false);
              setContextMenuItem(null);
              setContextMenuPos(null);
            }}
            onQuickReceive={handleQuickReceiveFromContext}
            onQuickIssue={handleQuickIssueFromContext}
            onQuickEdit={handleQuickEditFromContext}
            onExportItem={handleExportItemFromContext}
            onQuickAdjust={handleQuickAdjustFromContext}
            onBulkAdjustment={handleBulkAdjustmentFromContext}
            onBulkStockEdit={handleBulkStockEditFromContext}
            existingReceivingList={activeReceivingList}
            existingIssueList={tempIssueCart}
            existingEditList={selectedStockItems}
            existingAdjustmentList={activeAdjustmentList}
            onAddToList={handleAddToListFromContext}
            adjustmentRequests={adjustmentRequests}
            currentUser={currentUser}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
