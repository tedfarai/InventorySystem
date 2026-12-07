import type {
  AdjustmentDocument,
  AdjustmentReasonCode,
  AdminUser,
  IssuedDocument,
  MovementLogEntry,
  MovementType,
  ReceivedDocument,
  StockItem,
} from '../types';
import type { DisplayableDocument } from '../components/simulator/DocumentViewerModal';

function normalizeMovementType(log: MovementLogEntry): MovementType {
  const docRef = String(log.DocumentRef || '').trim().toUpperCase();
  if (log.Type === 'DELIVERY' || docRef.startsWith('GRN-') || docRef.startsWith('BRV-')) {
    return 'DELIVERY';
  }
  if (log.Type === 'ADJUSTMENT' || docRef.startsWith('ADJ-')) {
    return 'ADJUSTMENT';
  }
  return 'ISSUE';
}

function inferAdjustmentReasonCode(reasonText?: string): AdjustmentReasonCode {
  const upper = String(reasonText || '').toUpperCase();
  if (upper.includes('DAMAGED')) return 'DAMAGED_STOCK';
  if (upper.includes('EXPIRED')) return 'EXPIRED_OBSOLETE';
  if (upper.includes('FOUND')) return 'FOUND_STOCK';
  if (upper.includes('AUDIT')) return 'AUDIT_CORRECTION';
  return 'COUNT_DISCREPANCY';
}

export function getRelatedLogsForMovementSlip(
  log: MovementLogEntry,
  movementLogs: MovementLogEntry[]
): MovementLogEntry[] {
  const safeLogs = Array.isArray(movementLogs) ? movementLogs : [];
  const targetType = normalizeMovementType(log);
  const docRef = String(log.DocumentRef || '').trim();
  const slipPath = String(log.IssueSlipFileName || '').trim();

  const matches = safeLogs.filter((candidate) => {
    if (!candidate) return false;
    if (normalizeMovementType(candidate) !== targetType) return false;

    const candidateDocRef = String(candidate.DocumentRef || '').trim();
    const candidateSlipPath = String(candidate.IssueSlipFileName || '').trim();

    if (docRef && candidateDocRef && docRef !== candidateDocRef) {
      return false;
    }

    if (docRef && candidateDocRef === docRef) {
      return true;
    }

    if (slipPath && candidateSlipPath === slipPath) {
      return true;
    }

    if (!docRef && !slipPath) {
      return (
        candidate.Timestamp === log.Timestamp &&
        candidate.IssuerID === log.IssuerID &&
        (candidate.DeptID || '') === (log.DeptID || '')
      );
    }

    return false;
  });

  if (!matches.some((m) => m.id === log.id)) {
    return [log, ...matches];
  }

  return matches;
}

export function countSlipItemsForMovementLog(params: {
  log: MovementLogEntry;
  movementLogs: MovementLogEntry[];
  issuedDocs?: IssuedDocument[];
  receivedDocs?: ReceivedDocument[];
  adjustmentDocs?: AdjustmentDocument[];
}): number {
  const { log, movementLogs, issuedDocs = [], receivedDocs = [], adjustmentDocs = [] } = params;
  const targetType = normalizeMovementType(log);
  const docRef = String(log.DocumentRef || '').trim();
  const slipPath = String(log.IssueSlipFileName || '').trim();
  const relatedLogs = getRelatedLogsForMovementSlip(log, movementLogs);
  const relatedItemIds = new Set(relatedLogs.map((rl) => rl.ItemID).filter(Boolean));

  if (targetType === 'DELIVERY') {
    const matched = receivedDocs.find(
      (d) =>
        d &&
        ((docRef && d.voucherNumber === docRef) ||
          (slipPath && d.fullSavedPath === slipPath) ||
          (slipPath && d.pdfFileName && slipPath.includes(d.pdfFileName)))
    );
    if (matched?.items?.length) {
      const mergedIds = new Set(matched.items.map((it) => it.ItemID));
      relatedItemIds.forEach((id) => mergedIds.add(id));
      return mergedIds.size;
    }
  } else if (targetType === 'ADJUSTMENT') {
    const matched = adjustmentDocs.find(
      (d) =>
        d &&
        ((docRef && d.voucherNumber === docRef) ||
          (slipPath && d.fullSavedPath === slipPath) ||
          (slipPath && d.pdfFileName && slipPath.includes(d.pdfFileName)))
    );
    if (matched?.items?.length) {
      const mergedIds = new Set(matched.items.map((it) => it.ItemID));
      relatedItemIds.forEach((id) => mergedIds.add(id));
      return mergedIds.size;
    }
  } else {
    const matched = issuedDocs.find(
      (d) =>
        d &&
        ((docRef && d.slipNumber === docRef) ||
          (slipPath && d.fullSavedPath === slipPath) ||
          (slipPath && d.pdfFileName && slipPath.includes(d.pdfFileName)))
    );
    if (matched?.items?.length) {
      const mergedIds = new Set(matched.items.map((it) => it.ItemID));
      relatedItemIds.forEach((id) => mergedIds.add(id));
      return mergedIds.size;
    }
  }

  return Math.max(1, relatedLogs.length);
}

export interface ResolveMovementDocumentParams {
  log: MovementLogEntry;
  movementLogs: MovementLogEntry[];
  stockItems: StockItem[];
  admins?: AdminUser[];
  receivedDocs?: ReceivedDocument[];
  issuedDocs?: IssuedDocument[];
  adjustmentDocs?: AdjustmentDocument[];
  masterFolderPath?: string;
}

export function resolveMovementDocumentFromLog({
  log,
  movementLogs,
  stockItems,
  admins = [],
  receivedDocs = [],
  issuedDocs = [],
  adjustmentDocs = [],
  masterFolderPath = 'C:\\Paramount_Inventory',
}: ResolveMovementDocumentParams): DisplayableDocument {
  const safeStock = Array.isArray(stockItems) ? stockItems : [];
  const safeAdmins = Array.isArray(admins) ? admins : [];
  const safeReceived = Array.isArray(receivedDocs) ? receivedDocs : [];
  const safeIssued = Array.isArray(issuedDocs) ? issuedDocs : [];
  const safeAdjusted = Array.isArray(adjustmentDocs) ? adjustmentDocs : [];

  const targetType = normalizeMovementType(log);
  const docRef = String(log.DocumentRef || '').trim();
  const slipPath = String(log.IssueSlipFileName || '').trim();
  const relatedLogs = getRelatedLogsForMovementSlip(log, movementLogs);

  const findStock = (itemId: string) => safeStock.find((s) => s.ItemID === itemId);
  const issuerAdmin = safeAdmins.find((a) => a.IssuerID === log.IssuerID);

  if (targetType === 'DELIVERY') {
    const matched = safeReceived.find(
      (d) =>
        d &&
        ((docRef && d.voucherNumber === docRef) ||
          (slipPath && d.fullSavedPath === slipPath) ||
          (slipPath && d.pdfFileName && slipPath.includes(d.pdfFileName)))
    );

    const buildItemFromLog = (rl: MovementLogEntry) => {
      const stockObj = findStock(rl.ItemID);
      return {
        ItemID: rl.ItemID,
        ItemName: rl.ItemName,
        Category: stockObj?.Category || 'Stationery',
        Qty: rl.Qty,
        Unit: stockObj?.Unit || 'Units',
        SupplierName: rl.SupplierName || stockObj?.LastSupplier,
        Supplier: rl.SupplierName || stockObj?.LastSupplier,
        UnitPrice: rl.UnitPrice ?? stockObj?.UnitPrice,
        Currency: rl.Currency ?? stockObj?.Currency,
      };
    };

    const existingItems = matched?.items ? [...matched.items] : [];
    const seenIds = new Set(existingItems.map((it) => it.ItemID));
    const missingFromMatched = relatedLogs
      .filter((rl) => !seenIds.has(rl.ItemID))
      .map(buildItemFromLog);

    const itemsList =
      existingItems.length > 0
        ? [...existingItems, ...missingFromMatched]
        : relatedLogs.map(buildItemFromLog);

    const isBrv =
      Boolean(matched?.voucherTitle?.includes('BRV')) ||
      docRef.toUpperCase().startsWith('BRV-') ||
      Boolean(log.DeptID && log.DeptID !== 'N/A');

    const voucherNumber = matched?.voucherNumber || docRef || `GRN-${log.id.substring(4, 12)}`;
    const fallbackPdfName = `${isBrv ? 'BRV' : 'GRN'}_Voucher_${voucherNumber}.pdf`;

    const docData: ReceivedDocument = matched
      ? {
          ...matched,
          items: itemsList,
        }
      : {
          docType: 'DELIVERY',
          voucherTitle: isBrv ? 'BULK RECEIVE VOUCHER (BRV)' : undefined,
          voucherNumber,
          timestamp: log.Timestamp,
          deliveryRef: docRef || 'GRN-Delivery-Voucher',
          SupplierName: log.SupplierName,
          supplier: log.SupplierName,
          deptID: log.DeptID && log.DeptID !== 'N/A' ? log.DeptID : undefined,
          deptName: log.DeptID && log.DeptID !== 'N/A' ? log.DeptName : undefined,
          deptHeadName: log.DeptHead && log.DeptHead !== 'N/A' ? log.DeptHead : undefined,
          deptHeadEmail: log.DeptEmail && log.DeptEmail !== 'N/A' ? log.DeptEmail : undefined,
          issuerID: log.IssuerID,
          issuerName: log.IssuerName || issuerAdmin?.IssuerName || 'Rachel Pickard',
          issuerRole: issuerAdmin?.Role || 'Procurement Manager',
          items: itemsList,
          pdfFileName: fallbackPdfName,
          folderPath: `${masterFolderPath}\\Received_Items\\`,
          fullSavedPath: slipPath || `${masterFolderPath}\\Received_Items\\${fallbackPdfName}`,
        };

    return { type: 'DELIVERY', data: docData };
  }

  if (targetType === 'ADJUSTMENT') {
    const matched = safeAdjusted.find(
      (d) =>
        d &&
        ((docRef && d.voucherNumber === docRef) ||
          (slipPath && d.fullSavedPath === slipPath) ||
          (slipPath && d.pdfFileName && slipPath.includes(d.pdfFileName)))
    );

    const buildAdjustmentItemFromLog = (rl: MovementLogEntry) => {
      const itemObj = findStock(rl.ItemID);
      const hasRecordedBalances =
        typeof rl.PreviousQty === 'number' && typeof rl.NewQty === 'number';
      const systemQty = hasRecordedBalances
        ? (rl.PreviousQty as number)
        : (itemObj?.Qty ?? 0) - rl.Qty;
      const physicalQty = hasRecordedBalances
        ? (rl.NewQty as number)
        : (itemObj?.Qty ?? 0);

      return {
        ItemID: rl.ItemID,
        ItemName: rl.ItemName,
        Category: itemObj?.Category || 'Stationery',
        SystemQty: systemQty,
        PhysicalQty: physicalQty,
        VarianceQty: rl.Qty,
        Unit: itemObj?.Unit || 'Units',
        UnitPrice: rl.UnitPrice ?? itemObj?.UnitPrice,
        Currency: rl.Currency ?? itemObj?.Currency,
        BaseCurrency: rl.BaseCurrency,
        NormalizedUnitPrice: rl.NormalizedUnitPrice,
        VarianceCost: rl.TotalValue,
        NormalizedVarianceCost: rl.NormalizedTotalValue,
      };
    };

    const existingItems = matched?.items ? [...matched.items] : [];
    const seenIds = new Set(existingItems.map((it) => it.ItemID));
    const missingFromMatched = relatedLogs
      .filter((rl) => !seenIds.has(rl.ItemID))
      .map(buildAdjustmentItemFromLog);

    const itemsList =
      existingItems.length > 0
        ? [...existingItems, ...missingFromMatched]
        : relatedLogs.map(buildAdjustmentItemFromLog);

    const voucherNumber = matched?.voucherNumber || docRef || `ADJ-${log.id.substring(4, 10)}`;
    const fallbackPdfName = `Stock_Adjustment_${voucherNumber}.pdf`;

    const docData: AdjustmentDocument = matched
      ? {
          ...matched,
          items: itemsList,
        }
      : {
          docType: 'ADJUSTMENT',
          voucherNumber,
          timestamp: log.Timestamp,
          countRef: log.CountRef || 'PHYSICAL-AUDIT',
          reasonCode: inferAdjustmentReasonCode(log.AdjustmentReason || log.DiscrepancyReason),
          reasonLabel: log.DiscrepancyReason || 'Physical Count Discrepancy',
          notes:
            log.DiscrepancyNotes ||
            'Reconciled physical stock count with Master_Stock records.',
          issuerID: log.IssuerID,
          issuerName: log.IssuerName || issuerAdmin?.IssuerName || 'Rachel Pickard',
          issuerRole: issuerAdmin?.Role || 'Procurement Manager',
          items: itemsList,
          pdfFileName: fallbackPdfName,
          folderPath: `${masterFolderPath}\\Adjustments\\`,
          fullSavedPath: slipPath || `${masterFolderPath}\\Adjustments\\${fallbackPdfName}`,
        };

    return { type: 'ADJUSTMENT', data: docData };
  }

  // ISSUE
  const matched = safeIssued.find(
    (d) =>
      d &&
      ((docRef && d.slipNumber === docRef) ||
        (slipPath && d.fullSavedPath === slipPath) ||
        (slipPath && d.pdfFileName && slipPath.includes(d.pdfFileName)))
  );

  const buildIssueItemFromLog = (rl: MovementLogEntry) => {
    const stockObj = findStock(rl.ItemID);
    return {
      ItemID: rl.ItemID,
      ItemName: rl.ItemName,
      Category: stockObj?.Category || 'Stationery',
      Qty: rl.Qty,
    };
  };

  const existingItems = matched?.items ? [...matched.items] : [];
  const seenIds = new Set(existingItems.map((it) => it.ItemID));
  const missingFromMatched = relatedLogs
    .filter((rl) => !seenIds.has(rl.ItemID))
    .map(buildIssueItemFromLog);

  const itemsList =
    existingItems.length > 0
      ? [...existingItems, ...missingFromMatched]
      : relatedLogs.map(buildIssueItemFromLog);

  const slipNumber = matched?.slipNumber || docRef || `SLIP-${log.id.substring(4, 8)}`;
  const isSiv =
    Boolean(matched?.voucherTitle?.includes('SIV')) ||
    slipNumber.toUpperCase().startsWith('SIV-') ||
    itemsList.length > 1;
  const safeDeptSegment = String(log.DeptID || 'GEN').replace(/[^a-zA-Z0-9]/g, '');
  const fallbackPdfName = `${isSiv ? 'SIV_Voucher' : 'IssueSlip'}_${safeDeptSegment}_${log.id}.pdf`;

  const docData: IssuedDocument = matched
    ? {
        ...matched,
        items: itemsList,
      }
    : {
        docType: 'ISSUE',
        voucherTitle: isSiv ? 'STOCK ISSUE VOUCHER (SIV)' : undefined,
        slipNumber,
        timestamp: log.Timestamp,
        deptID: log.DeptID,
        deptName: log.DeptName,
        deptHeadName: log.DeptHead,
        deptHeadEmail: log.DeptEmail,
        issuerID: log.IssuerID,
        issuerName: log.IssuerName || issuerAdmin?.IssuerName || 'Sarah Jenkins',
        items: itemsList,
        pdfFileName: fallbackPdfName,
        folderPath: `${masterFolderPath}\\Issued_Items\\`,
        fullSavedPath: slipPath || `${masterFolderPath}\\Issued_Items\\${fallbackPdfName}`,
      };

  return { type: 'ISSUE', data: docData };
}
