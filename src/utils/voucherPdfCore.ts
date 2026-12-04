import jsPDF from 'jspdf';
import { AdjustmentDocument, CurrencyCode, IssuedDocument, ReceivedDocument } from '../types';
import type { DisplayableDocument } from '../components/simulator/DocumentViewerModal';
import { PDF_A4_MAX_ITEM_Y, PDF_A4_SIGNATURE_Y } from './pdfViewerHelpers';

export interface VoucherPdfFile {
  blob: Blob;
  url: string;
  fileName: string;
  bytes: Uint8Array;
}

export interface BuildVoucherPdfOptions {
  logoData?: string;
  includeDirectoryLocations?: boolean;
}

function drawA4OuterFrame(pdf: jsPDF) {
  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(0.5);
  pdf.rect(10, 10, 190, 277);
}

function drawContinuationHeader(pdf: jsPDF, docTitle: string, refNum: string, pageNum: number) {
  drawA4OuterFrame(pdf);
  pdf.setFillColor(248, 250, 252);
  pdf.rect(12, 12, 186, 12, 'F');
  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(0.35);
  pdf.rect(12, 12, 186, 12, 'S');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text(`${docTitle} — Continuation`, 16, 19.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Ref: ${refNum}  |  Page ${pageNum}`, 194, 19.5, { align: 'right' });
}

function drawItemsTableHeader(pdf: jsPDF, y: number, isAdjustment: boolean, isDelivery: boolean, hasDeliveryPricing: boolean) {
  pdf.setFillColor(241, 245, 249);
  pdf.rect(12, y, 186, 9, 'F');
  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(0.3);
  pdf.rect(12, y, 186, 9, 'S');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(15, 23, 42);

  if (isAdjustment) {
    pdf.text('Item Code', 15, y + 6);
    pdf.text('Item Description', 42, y + 6);
    pdf.text('System Qty', 105, y + 6);
    pdf.text('Physical Count', 132, y + 6);
    pdf.text('Variance Delta', 165, y + 6);
  } else if (isDelivery && hasDeliveryPricing) {
    pdf.text('Item ID', 15, y + 6);
    pdf.text('Item Description', 44, y + 6);
    pdf.text('Category', 106, y + 6);
    pdf.text('Unit Price', 132, y + 6);
    pdf.text('Qty Rec', 156, y + 6);
    pdf.text('Line Total', 176, y + 6);
  } else {
    pdf.text('Item Code', 16, y + 6);
    pdf.text('Item Description', 50, y + 6);
    pdf.text('Category', 130, y + 6);
    pdf.text(isDelivery ? 'Qty Received' : 'Qty Issued', 170, y + 6);
  }
}

export function buildVoucherPdf(
  docObj: DisplayableDocument,
  logoOrOptions: string | BuildVoucherPdfOptions = ''
): jsPDF {
  const options: BuildVoucherPdfOptions =
    typeof logoOrOptions === 'string' ? { logoData: logoOrOptions } : logoOrOptions || {};
  const logoData = options.logoData || '';
  const includeDirectoryLocations = Boolean(options.includeDirectoryLocations);

  const isDelivery = docObj.type === 'DELIVERY';
  const isAdjustment = docObj.type === 'ADJUSTMENT';
  const isIssue = docObj.type === 'ISSUE';
  const delDocData = isDelivery ? (docObj.data as ReceivedDocument) : null;
  const issueDocData = isIssue ? (docObj.data as IssuedDocument) : null;
  const isBrv =
    isDelivery &&
    (String(delDocData?.voucherNumber || '').toUpperCase().startsWith('BRV-') ||
      Boolean(delDocData?.deptID) ||
      Boolean(delDocData?.voucherTitle));
  const isSiv =
    isIssue &&
    (String(issueDocData?.slipNumber || '').toUpperCase().startsWith('SIV-') ||
      Boolean(issueDocData?.voucherTitle));
  const isIssueManager = isIssue && String(issueDocData?.deptID || '').startsWith('MGR-');

  const JsPdfCtor = typeof jsPDF === 'function' ? jsPDF : (jsPDF as unknown as { jsPDF: typeof jsPDF }).jsPDF;
  const pdf = new JsPdfCtor({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  drawA4OuterFrame(pdf);

  // Top Header Container Cell (Height: 32mm)
  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(0.5);
  pdf.rect(12, 12, 186, 32);

  // Official Paramount logo attached as-is at the top-left corner
  try {
    pdf.addImage(logoData, 'PNG', 14.5, 14, 16, 28);
  } catch {
    pdf.setFillColor(36, 40, 45);
    pdf.rect(14.5, 14, 16, 28, 'F');
    pdf.setFillColor(198, 217, 44);
    pdf.setDrawColor(198, 217, 44);
    pdf.circle(20, 19, 2, 'F');
    pdf.setLineWidth(1.4);
    pdf.line(20, 21, 21, 29);
    pdf.line(20, 22, 16, 27);
    pdf.line(21, 29, 17, 37);
    pdf.line(21, 29, 25, 37);
    pdf.setTextColor(198, 217, 44);
    pdf.setFontSize(7.5);
    pdf.setFont('helvetica', 'bold');
    pdf.text('paramount', 28, 36, { angle: 90 });
  }

  // Top-Left Logo Column Vertical Separator Line
  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(0.5);
  pdf.line(33, 12, 33, 44);

  // Document Title and Organization Headings (Top-Left Aligned Next to Logo)
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(13);
  pdf.setFont('helvetica', 'bold');
  const docTitle = isDelivery
    ? isBrv
      ? (delDocData?.voucherTitle || 'BULK RECEIVE VOUCHER (BRV)')
      : 'GOODS / ITEMS RECEIVED VOUCHER (GRN)'
    : isAdjustment
    ? 'STOCK ADJUSTMENT & PHYSICAL COUNT VOUCHER'
    : isSiv
    ? (issueDocData?.voucherTitle || 'STOCK ISSUE VOUCHER (SIV)')
    : 'STATIONERY & CLEANING ITEM ISSUE SLIP';
  pdf.text(docTitle, 37, 21);

  pdf.setFontSize(8.5);
  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(71, 85, 105);
  pdf.text('PARAMOUNT PROCUREMENT & INVENTORY CONTROL', 37, 27);

  // Reference Notice & Admin-only Directory Line in Header
  pdf.setFontSize(8);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  const refNum = isDelivery
    ? (docObj.data as ReceivedDocument).voucherNumber
    : isAdjustment
    ? (docObj.data as AdjustmentDocument).voucherNumber
    : (docObj.data as IssuedDocument).slipNumber;
  pdf.text(`Voucher Ref: ${refNum}  |  Generated: ${docObj.data.timestamp}`, 37, 33);

  const headerSubline = includeDirectoryLocations
    ? `Save Location: ${docObj.data.fullSavedPath}`
    : 'Classification: Official Stores Control Voucher  |  A4 Portrait';
  pdf.text(headerSubline.substring(0, 82), 37, 39);

  // Metadata Table Box
  pdf.setDrawColor(148, 163, 184);
  pdf.setLineWidth(0.3);
  pdf.rect(12, 47, 186, 44);

  // Metadata Lines
  pdf.setFontSize(9);
  pdf.setTextColor(15, 23, 42);

  if (isDelivery) {
    const delDoc = docObj.data as ReceivedDocument;
    pdf.setFont('helvetica', 'bold');
    pdf.text(isBrv ? 'Voucher BRV Ref:' : 'Voucher GRN Ref:', 16, 54);
    pdf.setFont('helvetica', 'normal');
    pdf.text(delDoc.voucherNumber, 62, 54);

    pdf.setFont('helvetica', 'bold');
    pdf.text(delDoc.deptName ? 'Target Department:' : 'Delivery Note Ref:', 16, 60);
    pdf.setFont('helvetica', 'normal');
    pdf.text(
      delDoc.deptName
        ? `${delDoc.deptID || 'DEPT'} - ${delDoc.deptName}${delDoc.deptHeadName ? ` (${delDoc.deptHeadName})` : ''}`
        : delDoc.deliveryRef || 'N/A',
      62,
      60
    );

    pdf.setFont('helvetica', 'bold');
    pdf.text('Supplier / Timestamp:', 16, 66);
    pdf.setFont('helvetica', 'normal');
    pdf.text(
      `${delDoc.SupplierName || delDoc.supplier || 'Central Warehouse'}  |  ${delDoc.timestamp}`,
      62,
      66
    );

    pdf.setFont('helvetica', 'bold');
    pdf.text('Receiving User / Issuer:', 16, 72);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`${delDoc.issuerName} (${delDoc.issuerID}) - ${delDoc.issuerRole || 'Procurement Officer'}`, 62, 72);

    if (includeDirectoryLocations) {
      pdf.setFont('helvetica', 'bold');
      pdf.text('Storage Directory:', 16, 78);
      pdf.setFont('helvetica', 'normal');
      pdf.text(delDoc.folderPath, 62, 78);
    } else {
      pdf.setFont('helvetica', 'bold');
      pdf.text('Delivery Note Ref:', 16, 78);
      pdf.setFont('helvetica', 'normal');
      pdf.text(delDoc.deliveryRef || delDoc.voucherNumber, 62, 78);
    }

    pdf.setFont('helvetica', 'bold');
    pdf.text('Target Worksheet:', 16, 84);
    pdf.setFont('helvetica', 'normal');
    pdf.text('Master_Stock (Quantities Updated) & Movement_Log (Read-Only Audit Trail)', 62, 84);
  } else if (isAdjustment) {
    const adjDoc = docObj.data as AdjustmentDocument;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Adjustment Voucher Ref:', 16, 54);
    pdf.setFont('helvetica', 'normal');
    pdf.text(adjDoc.voucherNumber, 62, 54);

    pdf.setFont('helvetica', 'bold');
    pdf.text('Count Reference / Tag:', 16, 60);
    pdf.setFont('helvetica', 'normal');
    pdf.text(adjDoc.countRef, 62, 60);

    pdf.setFont('helvetica', 'bold');
    pdf.text('Discrepancy Reason:', 16, 66);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`${adjDoc.reasonLabel} [${adjDoc.reasonCode}]`, 62, 66);

    pdf.setFont('helvetica', 'bold');
    pdf.text('Auditor / Controller:', 16, 72);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`${adjDoc.issuerName} (${adjDoc.issuerID})`, 62, 72);

    pdf.setFont('helvetica', 'bold');
    pdf.text('Audit Remarks / Notes:', 16, 78);
    pdf.setFont('helvetica', 'normal');
    pdf.text(adjDoc.notes ? adjDoc.notes.substring(0, 60) : 'Physical inventory discrepancy reconciled.', 62, 78);

    if (includeDirectoryLocations) {
      pdf.setFont('helvetica', 'bold');
      pdf.text('Storage Directory:', 16, 84);
      pdf.setFont('helvetica', 'normal');
      pdf.text(adjDoc.folderPath, 62, 84);
    } else {
      pdf.setFont('helvetica', 'bold');
      pdf.text('Target Ledger:', 16, 84);
      pdf.setFont('helvetica', 'normal');
      pdf.text('Master_Stock & Adjustment_Hub (Verified Audit Record)', 62, 84);
    }
  } else {
    const issueDoc = docObj.data as IssuedDocument;
    pdf.setFont('helvetica', 'bold');
    pdf.text(isSiv ? 'SIV Voucher Ref:' : 'Slip Reference:', 16, 54);
    pdf.setFont('helvetica', 'normal');
    pdf.text(issueDoc.slipNumber, 62, 54);

    pdf.setFont('helvetica', 'bold');
    pdf.text('Issue Timestamp:', 16, 60);
    pdf.setFont('helvetica', 'normal');
    pdf.text(issueDoc.timestamp, 62, 60);

    const isManager = String(issueDoc.deptID || '').startsWith('MGR-');
    pdf.setFont('helvetica', 'bold');
    pdf.text(isManager ? 'Requesting Entity:' : 'Target Department:', 16, 66);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`${issueDoc.deptID || 'DEP'} - ${issueDoc.deptName || 'Department'}`, 62, 66);

    pdf.setFont('helvetica', 'bold');
    pdf.text(isManager ? 'Authorized Manager:' : 'Department Head:', 16, 72);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`${issueDoc.deptHeadName || 'Manager'} (${issueDoc.deptHeadEmail || 'stores@paramount.co.zw'})`, 62, 72);

    pdf.setFont('helvetica', 'bold');
    pdf.text('Authorized Issuer:', 16, 78);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`${issueDoc.issuerName} (${issueDoc.issuerID})`, 62, 78);

    if (includeDirectoryLocations) {
      pdf.setFont('helvetica', 'bold');
      pdf.text('Storage Directory:', 16, 84);
      pdf.setFont('helvetica', 'normal');
      pdf.text(issueDoc.folderPath, 62, 84);
    } else {
      pdf.setFont('helvetica', 'bold');
      pdf.text('Target Worksheet:', 16, 84);
      pdf.setFont('helvetica', 'normal');
      pdf.text('Master_Stock & Movement_Log (Issued Voucher Ledger)', 62, 84);
    }
  }

  const deliveryItems = isDelivery && Array.isArray(docObj.data?.items) ? docObj.data.items : [];
  const hasDeliveryPricing =
    isDelivery &&
    deliveryItems.some((it) => Number(it?.UnitPrice || (it as { unitPrice?: number })?.unitPrice || 0) > 0);

  // Items Table Header
  let y = 97;
  let pageNum = 1;
  drawItemsTableHeader(pdf, y, isAdjustment, isDelivery, hasDeliveryPricing);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  y += 9;

  const ensureRowFits = (rowHeight: number) => {
    if (y + rowHeight <= PDF_A4_MAX_ITEM_Y) return;
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`Continued on Page ${pageNum + 1}...`, 105, 283, { align: 'center' });

    pdf.addPage();
    pageNum += 1;
    drawContinuationHeader(pdf, docTitle, refNum, pageNum);
    y = 28;
    drawItemsTableHeader(pdf, y, isAdjustment, isDelivery, hasDeliveryPricing);
    y += 9;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(15, 23, 42);
  };

  if (isAdjustment) {
    const adjItems = Array.isArray((docObj.data as AdjustmentDocument).items)
      ? (docObj.data as AdjustmentDocument).items
      : [];
    adjItems.forEach((item) => {
      ensureRowFits(8.5);
      pdf.setDrawColor(148, 163, 184);
      pdf.rect(12, y, 186, 8.5, 'S');
      pdf.setTextColor(15, 23, 42);
      pdf.text(item?.ItemID || '', 15, y + 5.5);
      pdf.text((item?.ItemName || '').substring(0, 32), 42, y + 5.5);
      pdf.text(`${item?.SystemQty || 0} ${item?.Unit || ''}`, 105, y + 5.5);
      pdf.text(`${item?.PhysicalQty || 0} ${item?.Unit || ''}`, 132, y + 5.5);
      const varStr = (item?.VarianceQty || 0) > 0 ? `+${item.VarianceQty}` : `${item?.VarianceQty || 0}`;
      pdf.setFont('helvetica', 'bold');
      pdf.text(`${varStr} ${item?.Unit || ''}`, 165, y + 5.5);
      pdf.setFont('helvetica', 'normal');
      y += 8.5;
    });
  } else {
    const itemsList = Array.isArray(docObj.data?.items) ? docObj.data.items : [];
    let totalUnits = 0;
    let totalValuation = 0;

    itemsList.forEach((item) => {
      ensureRowFits(8);
      pdf.setDrawColor(148, 163, 184);
      pdf.rect(12, y, 186, 8, 'S');
      pdf.setTextColor(15, 23, 42);
      const qtyVal = Number(item?.Qty || 0);
      totalUnits += qtyVal;

      if (isDelivery && hasDeliveryPricing) {
        const delItem = item as ReceivedDocument['items'][number] & {
          unitPrice?: number;
          currency?: CurrencyCode;
        };
        const price = Number(delItem?.UnitPrice || delItem?.unitPrice || 0);
        const curr: CurrencyCode = delItem?.Currency || delItem?.currency || 'USD';
        const lineTotal = qtyVal * price;
        totalValuation += lineTotal;
        const formattedPrice =
          price > 0 ? (curr === 'USD' ? `$${price.toFixed(2)}` : `ZiG ${price.toFixed(2)}`) : '—';
        const formattedTotal =
          lineTotal > 0 ? (curr === 'USD' ? `$${lineTotal.toFixed(2)}` : `ZiG ${lineTotal.toFixed(2)}`) : '—';
        pdf.text(delItem?.ItemID || '', 15, y + 5.5);
        pdf.text((delItem?.ItemName || '').substring(0, 30), 44, y + 5.5);
        pdf.text(delItem?.Category || '', 106, y + 5.5);
        pdf.text(formattedPrice, 132, y + 5.5);
        pdf.text(`${qtyVal} ${delItem?.Unit || 'Units'}`, 156, y + 5.5);
        pdf.text(formattedTotal, 176, y + 5.5);
      } else {
        pdf.text(item?.ItemID || '', 16, y + 5.5);
        pdf.text((item?.ItemName || '').substring(0, 38), 50, y + 5.5);
        pdf.text(item?.Category || '', 130, y + 5.5);
        pdf.text(String(qtyVal), 175, y + 5.5);
      }
      y += 8;
    });

    // Summary row for Issue & Delivery vouchers
    ensureRowFits(8);
    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(30, 41, 59);
    pdf.rect(12, y, 186, 8, 'F');
    pdf.rect(12, y, 186, 8, 'S');
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    if (isDelivery && hasDeliveryPricing) {
      pdf.text(`Total Goods Received (${itemsList.length} Lines):`, 44, y + 5.5);
      pdf.text(`${totalUnits} Units`, 156, y + 5.5);
      if (totalValuation > 0) {
        pdf.text(`$${totalValuation.toFixed(2)}`, 176, y + 5.5);
      }
    } else {
      pdf.text(
        `${isDelivery ? 'Total Goods Received' : 'Total Requisition Units'} (${itemsList.length} Lines):`,
        50,
        y + 5.5
      );
      pdf.text(`${totalUnits}`, 175, y + 5.5);
    }
    pdf.setFont('helvetica', 'normal');
    y += 8;
  }

  // Bottom-Pinned Signatures & Digital Stamp Section (ALWAYS anchored at bottom of sheet)
  const signatureY = PDF_A4_SIGNATURE_Y;

  pdf.setDrawColor(100, 116, 139);
  pdf.setLineWidth(0.4);
  pdf.rect(12, signatureY, 88, 32);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(15, 23, 42);
  pdf.text(
    isDelivery
      ? 'Receiver / Inspector Signature'
      : isAdjustment
      ? 'Physical Stock Counter / Auditor'
      : 'Issuer Signature & Stamp',
    16,
    signatureY + 6
  );

  const timeData = docObj.data;
  const digitalSig = `${timeData.timestamp}-${timeData.issuerID}`;
  pdf.setFillColor(
    isDelivery ? 239 : isAdjustment ? 254 : 240,
    isDelivery ? 246 : isAdjustment ? 243 : 253,
    isDelivery ? 255 : isAdjustment ? 199 : 244
  );
  pdf.rect(16, signatureY + 10, 80, 14, 'F');
  pdf.setDrawColor(
    isDelivery ? 37 : isAdjustment ? 217 : 16,
    isDelivery ? 99 : isAdjustment ? 119 : 185,
    isDelivery ? 235 : isAdjustment ? 6 : 129
  );
  pdf.rect(16, signatureY + 10, 80, 14, 'S');

  pdf.setFont('courier', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(
    isDelivery ? 29 : isAdjustment ? 180 : 5,
    isDelivery ? 78 : isAdjustment ? 83 : 150,
    isDelivery ? 216 : isAdjustment ? 9 : 105
  );
  pdf.text('DIGITAL VERIFICATION STAMP:', 18, signatureY + 15);
  pdf.setFontSize(8);
  pdf.text(digitalSig, 18, signatureY + 20);

  // Right Box: Verification / Department Head Sign-off
  pdf.setDrawColor(100, 116, 139);
  pdf.rect(110, signatureY, 88, 32);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(15, 23, 42);
  pdf.text(
    isDelivery
      ? 'Warehouse Master Verification'
      : isAdjustment
      ? 'Procurement Manager Signoff (ADM001)'
      : isIssueManager
      ? 'Authorized Manager Signature'
      : 'Department Head Signature',
    114,
    signatureY + 6
  );

  pdf.setDrawColor(148, 163, 184);
  pdf.line(114, signatureY + 22, 192, signatureY + 22);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  const signName = isDelivery
    ? `Receiver: ${docObj.data.issuerName}`
    : isAdjustment
    ? 'Approved: Rachel Pickard (Procurement Manager)'
    : `Recipient: ${(docObj.data as IssuedDocument).deptHeadName || 'Department Head'}`;
  pdf.text(signName, 114, signatureY + 27);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 116, 139);
  pdf.text(
    '*** Paramount Stationery & Cleaning Official Voucher — Formatted for Printing and Archiving ***',
    105,
    284,
    { align: 'center' }
  );

  return pdf;
}

export async function generateVoucherPdfFile(
  document: DisplayableDocument,
  logoOrOptions: string | BuildVoucherPdfOptions = ''
): Promise<VoucherPdfFile> {
  await Promise.resolve();
  const pdf = buildVoucherPdf(document, logoOrOptions);
  const arrayBuffer = pdf.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  if (!(blob instanceof Blob) || blob.size === 0 || blob.type !== 'application/pdf') {
    throw new Error('Voucher PDF generation did not produce a valid application/pdf Blob.');
  }

  const url = URL.createObjectURL(blob);
  try {
    if (new URL(url).protocol !== 'blob:') {
      throw new Error('Voucher PDF preview URL is not a valid Blob URL.');
    }
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }

  const { type, data } = document;
  const isBrvFallback =
    type === 'DELIVERY' &&
    (String((data as ReceivedDocument).voucherNumber || '').toUpperCase().startsWith('BRV-') ||
      Boolean((data as ReceivedDocument).deptID));
  const isSivFallback =
    type === 'ISSUE' && String((data as IssuedDocument).slipNumber || '').toUpperCase().startsWith('SIV-');
  const fallbackName =
    type === 'DELIVERY'
      ? `Stationery_&_Cleaning_${isBrvFallback ? 'BRV' : 'GRN'}_Voucher_${(data as ReceivedDocument).voucherNumber}.pdf`
      : type === 'ADJUSTMENT'
      ? `Stationery_&_Cleaning_Stock_Adjustment_${(data as AdjustmentDocument).voucherNumber}.pdf`
      : `Stationery_&_Cleaning_${isSivFallback ? 'SIV' : 'IssueSlip'}_${(data as IssuedDocument).slipNumber}.pdf`;

  return { blob, url, fileName: data.pdfFileName || fallbackName, bytes };
}

export interface PrintPdfOptions {
  onPrintFallback?: () => void;
}

export function printPdfFromUrl(url: string, options?: PrintPdfOptions): void {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error('Cannot print: the generated PDF URL is invalid.');
  }
  if (parsedUrl.protocol !== 'blob:') {
    throw new Error('Cannot print: the generated PDF URL is not a Blob URL.');
  }

  if (typeof document !== 'undefined' && document.body) {
    try {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.opacity = '0';
      iframe.style.pointerEvents = 'none';

      let cleaned = false;
      let printed = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      };

      const triggerIframePrint = () => {
        if (printed) return;
        printed = true;
        try {
          const win = iframe.contentWindow;
          if (!win || typeof win.print !== 'function') {
            throw new Error('PDF print frame unavailable');
          }
          win.focus();
          win.print();
          window.setTimeout(cleanup, 60_000);
        } catch {
          cleanup();
          if (options?.onPrintFallback) {
            options.onPrintFallback();
          } else {
            const printWindow = window.open(url, '_blank');
            if (printWindow) {
              printWindow.focus();
              printWindow.print();
            } else {
              window.print();
            }
          }
        }
      };

      iframe.addEventListener(
        'load',
        () => {
          window.setTimeout(triggerIframePrint, 150);
        },
        { once: true }
      );

      iframe.src = url;
      document.body.appendChild(iframe);

      window.setTimeout(() => {
        if (!printed) {
          triggerIframePrint();
        }
      }, 900);
      return;
    } catch {
      // Fall through to window.open / fallback below
    }
  }

  const printWindow = window.open(url, '_blank');
  if (!printWindow) {
    if (options?.onPrintFallback) {
      options.onPrintFallback();
      return;
    }
    throw new Error('The PDF print window was blocked. Allow pop-ups or use Print-Friendly voucher view.');
  }

  let hasPrinted = false;
  const printWhenReady = () => {
    if (hasPrinted || printWindow.closed) return;
    hasPrinted = true;
    printWindow.focus();
    printWindow.print();
  };
  printWindow.addEventListener('load', printWhenReady, { once: true });
  window.setTimeout(printWhenReady, 800);
}

export interface OpenPdfTabResult {
  opened: boolean;
  usedDownloadFallback: boolean;
  error?: string;
}

export function openPdfInNewTab(url: string, fallbackFileName?: string): OpenPdfTabResult {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return { opened: false, usedDownloadFallback: false, error: 'Generated PDF URL is invalid.' };
  }
  if (parsedUrl.protocol !== 'blob:') {
    return { opened: false, usedDownloadFallback: false, error: 'Generated PDF URL is not a Blob URL.' };
  }

  const win = window.open(url, '_blank');
  if (win) {
    win.focus();
    return { opened: true, usedDownloadFallback: false };
  }

  if (fallbackFileName && typeof document !== 'undefined') {
    const link = document.createElement('a');
    link.href = url;
    link.download = fallbackFileName;
    link.click();
    return {
      opened: false,
      usedDownloadFallback: true,
      error: 'Pop-up tabs are blocked in this preview frame — downloaded the PDF file instead.',
    };
  }

  return {
    opened: false,
    usedDownloadFallback: false,
    error: 'Pop-up tabs are blocked. Use Download PDF or Print instead.',
  };
}
