import React, { useState, useEffect } from 'react';
import {
  FileText,
  PackagePlus,
  SlidersHorizontal,
} from 'lucide-react';
import { AdminUser, IssuedDocument, ReceivedDocument, AdjustmentDocument } from '../../types';
import { getPexGreenLogoDataUrl, PEX_GREEN_LOGO_PUBLIC_PATH } from '../brand/brandLogoData';
import { generateVoucherPdfFile, openPdfInNewTab, printPdfFromUrl } from '../../utils/voucherPdfGenerator';
import type { VoucherPdfFile } from '../../utils/voucherPdfGenerator';
import {
  DEFAULT_PDF_PREVIEW_ZOOM,
  getViewerFolderDisplay,
  isSuperiorAdminUser,
} from '../../utils/pdfViewerHelpers';
import { AuthenticPdfViewerShell } from './AuthenticPdfViewerShell';
import { AuthenticPdfLivePreview } from './AuthenticPdfLivePreview';
import { ScaledA4DocumentFrame } from './ScaledA4DocumentFrame';

export type DisplayableDocument =
  | { type: 'ISSUE'; data: IssuedDocument }
  | { type: 'DELIVERY'; data: ReceivedDocument }
  | { type: 'ADJUSTMENT'; data: AdjustmentDocument };

interface DocumentViewerModalProps {
  document: DisplayableDocument;
  pdfFile?: VoucherPdfFile;
  currentUser?: AdminUser | null;
  onClose: () => void;
  zIndex?: string;
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  document: docObj,
  pdfFile: preGeneratedPdfFile,
  currentUser = null,
  onClose,
  zIndex = 'z-50',
}) => {
  const isSuperiorAdmin = isSuperiorAdminUser(currentUser);
  const isDelivery = docObj.type === 'DELIVERY';
  const isAdjustment = docObj.type === 'ADJUSTMENT';
  const isIssue = docObj.type === 'ISSUE';
  const delDoc = isDelivery ? (docObj.data as ReceivedDocument) : null;
  const issueDoc = isIssue ? (docObj.data as IssuedDocument) : null;
  const isBrv =
    isDelivery &&
    (String(delDoc?.voucherNumber || '').toUpperCase().startsWith('BRV-') ||
      Boolean(delDoc?.deptID) ||
      Boolean(delDoc?.voucherTitle));
  const isSiv =
    isIssue &&
    (String(issueDoc?.slipNumber || '').toUpperCase().startsWith('SIV-') ||
      Boolean(issueDoc?.voucherTitle));
  const isIssueManager = isIssue && String(issueDoc?.deptID || '').startsWith('MGR-');

  const [hasAutoSaved, setHasAutoSaved] = useState(false);
  const [autoSaveToast, setAutoSaveToast] = useState<string | null>(null);
  const [logoSrc, setLogoSrc] = useState<string>(PEX_GREEN_LOGO_PUBLIC_PATH);
  const [activeTab, setActiveTab] = useState<'visual' | 'livePdf'>('livePdf');
  const [isPrintFriendly, setIsPrintFriendly] = useState(false);
  const [zoomPercent, setZoomPercent] = useState<number>(DEFAULT_PDF_PREVIEW_ZOOM);
  const [pageCount, setPageCount] = useState<number>(1);
  const [generatedPdfFile, setGeneratedPdfFile] = useState<VoucherPdfFile | null>(preGeneratedPdfFile || null);
  const [pdfGenerationError, setPdfGenerationError] = useState<string | null>(null);
  const [isPdfGenerating, setIsPdfGenerating] = useState(!preGeneratedPdfFile);
  const pdfBlobUrl = generatedPdfFile?.url || null;

  useEffect(() => {
    let cancelled = false;
    let generatedByModal: VoucherPdfFile | null = null;
    setPdfGenerationError(null);

    if (preGeneratedPdfFile?.bytes && preGeneratedPdfFile.bytes.byteLength > 0) {
      setGeneratedPdfFile(preGeneratedPdfFile);
      setIsPdfGenerating(false);
    } else {
      setGeneratedPdfFile(null);
      setIsPdfGenerating(true);
      generateVoucherPdfFile(docObj, { includeDirectoryLocations: isSuperiorAdmin })
        .then((file) => {
          if (cancelled) {
            URL.revokeObjectURL(file.url);
            return;
          }
          generatedByModal = file;
          setGeneratedPdfFile(file);
        })
        .catch((error: unknown) => {
          if (!cancelled) {
            const message = error instanceof Error ? error.message : 'Unknown PDF generation error.';
            console.error('[DocumentViewerModal] Error generating PDF:', error);
            setPdfGenerationError(message);
          }
        })
        .finally(() => {
          if (!cancelled) setIsPdfGenerating(false);
        });
    }

    return () => {
      cancelled = true;
      if (generatedByModal?.url) URL.revokeObjectURL(generatedByModal.url);
    };
  }, [docObj, preGeneratedPdfFile, isSuperiorAdmin]);

  const handleDownloadPdf = () => {
    if (!generatedPdfFile) {
      setPdfGenerationError('The PDF is not ready to download yet.');
      return;
    }
    const downloadLink = window.document.createElement('a');
    downloadLink.href = generatedPdfFile.url;
    downloadLink.download = generatedPdfFile.fileName;
    downloadLink.click();

    setHasAutoSaved(true);
    setAutoSaveToast(
      isSuperiorAdmin && docObj.data.fullSavedPath
        ? `PDF Auto-Saved to Designated Directory: ${docObj.data.fullSavedPath}`
        : `PDF Downloaded: ${generatedPdfFile.fileName}`
    );
    setTimeout(() => {
      setAutoSaveToast(null);
    }, 6000);
  };

  const handlePrintPdf = () => {
    if (activeTab === 'visual') {
      window.print();
      return;
    }
    if (!pdfBlobUrl) {
      setActiveTab('visual');
      setTimeout(() => window.print(), 120);
      return;
    }
    try {
      setPdfGenerationError(null);
      printPdfFromUrl(pdfBlobUrl, {
        onPrintFallback: () => {
          setActiveTab('visual');
          setTimeout(() => window.print(), 120);
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to print the generated PDF.';
      setPdfGenerationError(message);
    }
  };

  const handleTogglePrintFriendly = () => {
    setIsPrintFriendly((prev) => {
      const next = !prev;
      if (next) {
        setActiveTab('visual');
      }
      return next;
    });
  };

  const handleOpenPdfNewTab = () => {
    if (!pdfBlobUrl) {
      setPdfGenerationError('The PDF is not ready to open yet.');
      return;
    }
    const result = openPdfInNewTab(pdfBlobUrl, generatedPdfFile?.fileName);
    if (!result.opened && result.error) {
      setPdfGenerationError(result.error);
    } else {
      setPdfGenerationError(null);
    }
  };

  const accentTone: 'emerald' | 'blue' | 'amber' = isDelivery
    ? 'blue'
    : isAdjustment
    ? 'amber'
    : 'emerald';

  const voucherRef = isDelivery
    ? (docObj.data as ReceivedDocument).voucherNumber
    : isAdjustment
    ? (docObj.data as AdjustmentDocument).voucherNumber
    : (docObj.data as IssuedDocument).slipNumber;

  const itemCount = Array.isArray(docObj.data?.items) ? docObj.data.items.length : 0;

  const windowTitle = isDelivery
    ? isBrv
      ? 'Bulk Receive Voucher (BRV) — Authentic PDF Viewer'
      : 'Goods / Items Received Voucher (GRN) — Authentic PDF Viewer'
    : isAdjustment
    ? 'Stock Adjustment & Physical Count Voucher — Authentic PDF Viewer'
    : isSiv
    ? 'Stock Issue Voucher (SIV) — Authentic PDF Viewer'
    : 'Stationery & Cleaning Item Issue Slip — Authentic PDF Viewer';

  const folderInfo = getViewerFolderDisplay(
    docObj.type,
    docObj.data.folderPath,
    docObj.data.fullSavedPath,
    isSuperiorAdmin
  );

  const digitalSignatureStamp = `${docObj.data.timestamp}-${docObj.data.issuerID}`;

  return (
    <AuthenticPdfViewerShell
      modalId="document-viewer-modal"
      onClose={onClose}
      zIndex={zIndex}
      accentTone={accentTone}
      folderInfo={folderInfo}
      windowTitle={windowTitle}
      headerIcon={
        isDelivery ? (
          <PackagePlus className="w-4 h-4 text-blue-400 shrink-0" />
        ) : isAdjustment ? (
          <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
        ) : (
          <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
        )
      }
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isPrintFriendly={isPrintFriendly}
      onTogglePrintFriendly={handleTogglePrintFriendly}
      onSaveAsPdf={handlePrintPdf}
      onPrint={handlePrintPdf}
      onOpenNewTab={handleOpenPdfNewTab}
      onDownloadPdf={handleDownloadPdf}
      hasAutoSaved={hasAutoSaved}
      downloadLabel={isSuperiorAdmin ? 'Auto-Save PDF' : 'Download PDF'}
      savedDownloadLabel={isSuperiorAdmin ? '✓ PDF Auto-Saved' : '✓ Downloaded'}
      zoomPercent={zoomPercent}
      onZoomChange={setZoomPercent}
      pageCount={pageCount}
      itemCount={itemCount}
      voucherRef={voucherRef}
      isSuperiorAdmin={isSuperiorAdmin}
      fullSavedPath={docObj.data.fullSavedPath}
      folderPath={docObj.data.folderPath}
      autoSaveToast={autoSaveToast}
      errorMessage={pdfGenerationError && pdfBlobUrl ? pdfGenerationError : null}
    >
      {activeTab === 'livePdf' ? (
        <AuthenticPdfLivePreview
          pdfBytes={generatedPdfFile?.bytes || null}
          pdfBlobUrl={pdfBlobUrl}
          zoomPercent={zoomPercent}
          title={`PDF Voucher Preview - ${voucherRef}`}
          accentTone={accentTone}
          isGenerating={isPdfGenerating}
          generationError={pdfGenerationError}
          onPageCountChange={setPageCount}
          onSwitchToVisual={() => setActiveTab('visual')}
          onDownloadPdf={handleDownloadPdf}
        />
      ) : (
        <ScaledA4DocumentFrame zoomPercent={zoomPercent} isPrintFriendly={isPrintFriendly}>
          {/* Top Document Header + Metadata + Line Items */}
          <div className="space-y-4">
            {/* Header Box with Official Paramount Logo in Top-Left */}
            <div className="border-2 border-slate-900 flex items-stretch overflow-hidden">
              <div className="logo-container bg-[#22252A] p-2 flex items-center justify-center border-r-2 border-slate-900 shrink-0 min-w-[64px]">
                <img
                  src={logoSrc}
                  onError={() => {
                    const dataUrl = getPexGreenLogoDataUrl();
                    if (logoSrc !== dataUrl) {
                      setLogoSrc(dataUrl);
                    }
                  }}
                  alt="Paramount Exports official logo"
                  className="h-16 w-auto object-contain block select-none"
                  referrerPolicy="no-referrer"
                  crossOrigin="anonymous"
                />
              </div>

              <div className="flex-1 p-3 flex flex-col items-center justify-center text-center bg-white">
                <h2 className="text-sm sm:text-base font-black tracking-tight text-slate-900 uppercase">
                  {isDelivery
                    ? isBrv
                      ? delDoc?.voucherTitle || 'Bulk Receive Voucher (BRV)'
                      : 'Goods / Items Received Voucher (GRN)'
                    : isAdjustment
                    ? 'Stock Adjustment & Count Discrepancy Voucher'
                    : isSiv
                    ? issueDoc?.voucherTitle || 'Stock Issue Voucher (SIV)'
                    : 'Stationery & Cleaning Requisition Issue Form'}
                </h2>
                <span className="text-[10px] font-mono text-slate-700 font-bold">
                  PARAMOUNT PROCUREMENT &amp; INVENTORY CONTROL
                </span>
                <span className="text-[9px] text-slate-500 font-mono mt-0.5">
                  Voucher: {voucherRef} | Issued: {docObj.data.timestamp}
                </span>
              </div>
            </div>

            {/* Metadata Section */}
            <div className="border-2 border-slate-900 divide-y-2 divide-slate-300 text-xs font-sans">
              {isDelivery ? (
                <>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">
                      {isBrv ? 'Voucher BRV Ref:' : 'Voucher GRN Ref:'}
                    </span>
                    <span className="font-mono font-bold text-blue-700">
                      {(docObj.data as ReceivedDocument).voucherNumber}
                    </span>
                  </div>
                  {(docObj.data as ReceivedDocument).deptName && (
                    <div className="p-2 flex">
                      <span className="font-bold w-48 text-slate-900">Target Department:</span>
                      <span className="font-bold text-slate-900">
                        {(docObj.data as ReceivedDocument).deptID || 'DEPT'} - {(docObj.data as ReceivedDocument).deptName}
                        {(docObj.data as ReceivedDocument).deptHeadName
                          ? ` (${(docObj.data as ReceivedDocument).deptHeadName})`
                          : ''}
                      </span>
                    </div>
                  )}
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Delivery Note / Invoice Ref:</span>
                    <span className="font-mono text-slate-900">
                      {(docObj.data as ReceivedDocument).deliveryRef || 'N/A'}
                    </span>
                  </div>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Received Timestamp:</span>
                    <span className="font-mono text-slate-900">{docObj.data.timestamp}</span>
                  </div>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Receiver / User Details:</span>
                    <span className="font-bold text-slate-900">
                      {docObj.data.issuerName} ({docObj.data.issuerID}) - {docObj.data.issuerRole || 'Procurement'}
                    </span>
                  </div>
                </>
              ) : isAdjustment ? (
                <>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Adjustment Voucher Ref:</span>
                    <span className="font-mono font-bold text-amber-700">
                      {(docObj.data as AdjustmentDocument).voucherNumber}
                    </span>
                  </div>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Count Ref / Audit Tag:</span>
                    <span className="font-mono text-slate-900 font-bold">
                      {(docObj.data as AdjustmentDocument).countRef}
                    </span>
                  </div>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Discrepancy Reason:</span>
                    <span className="font-bold text-amber-800">
                      {(docObj.data as AdjustmentDocument).reasonLabel}
                    </span>
                  </div>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Auditor / Controller:</span>
                    <span className="font-bold text-slate-900">
                      {docObj.data.issuerName} ({docObj.data.issuerID})
                    </span>
                  </div>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Audit Remarks / Notes:</span>
                    <span className="text-slate-700 italic">
                      {(docObj.data as AdjustmentDocument).notes || 'Physical inventory discrepancy reconciled.'}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Slip Reference:</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {(docObj.data as IssuedDocument).slipNumber}
                    </span>
                  </div>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Issue Timestamp:</span>
                    <span className="font-mono text-slate-900">{docObj.data.timestamp}</span>
                  </div>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">
                      {isIssueManager ? 'Requesting Entity:' : 'Department ID & Name:'}
                    </span>
                    <span className="font-bold text-slate-900">
                      {(docObj.data as IssuedDocument).deptID || 'DEP'} -{' '}
                      {(docObj.data as IssuedDocument).deptName || 'Department'}
                    </span>
                  </div>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">
                      {isIssueManager ? 'Authorized Manager:' : 'Department Head:'}
                    </span>
                    <span className="text-slate-900 font-medium">
                      {(docObj.data as IssuedDocument).deptHeadName || 'Manager'} (
                      {(docObj.data as IssuedDocument).deptHeadEmail || 'stores@paramount.co.zw'})
                    </span>
                  </div>
                  <div className="p-2 flex">
                    <span className="font-bold w-48 text-slate-900">Authorized Issuer:</span>
                    <span className="text-slate-900 font-medium">
                      {docObj.data.issuerName} ({docObj.data.issuerID})
                    </span>
                  </div>
                </>
              )}
            </div>

            {/* Items Table */}
            <div className="border-2 border-slate-900">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-200 text-slate-900 font-extrabold border-b-2 border-slate-900">
                    <th className="p-2 border-r border-slate-400">Item Code</th>
                    <th className="p-2 border-r border-slate-400">Item Description</th>
                    {isAdjustment ? (
                      <>
                        <th className="p-2 border-r border-slate-400 text-right">System Qty</th>
                        <th className="p-2 border-r border-slate-400 text-right">Physical Count</th>
                        <th className="p-2 text-right">Variance Delta</th>
                      </>
                    ) : (
                      <>
                        <th className="p-2 border-r border-slate-400">Category</th>
                        <th className="p-2 text-right">
                          {isDelivery ? 'Qty Received' : 'Qty Issued'}
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {isAdjustment
                    ? (Array.isArray((docObj.data as AdjustmentDocument).items)
                        ? (docObj.data as AdjustmentDocument).items
                        : []
                      ).map((item, idx) => (
                        <tr key={item?.ItemID || idx}>
                          <td className="p-2 font-mono font-bold text-slate-900 border-r border-slate-300">
                            {item?.ItemID}
                          </td>
                          <td className="p-2 font-medium border-r border-slate-300">{item?.ItemName}</td>
                          <td className="p-2 text-right font-mono border-r border-slate-300">
                            {item?.SystemQty} {item?.Unit}
                          </td>
                          <td className="p-2 text-right font-mono font-bold border-r border-slate-300">
                            {item?.PhysicalQty} {item?.Unit}
                          </td>
                          <td className="p-2 text-right font-mono font-extrabold">
                            {(item?.VarianceQty || 0) > 0 ? (
                              <span className="text-emerald-700">+{item.VarianceQty} {item.Unit}</span>
                            ) : (item?.VarianceQty || 0) < 0 ? (
                              <span className="text-red-700">{item.VarianceQty} {item.Unit}</span>
                            ) : (
                              <span className="text-slate-700">0 {item?.Unit}</span>
                            )}
                          </td>
                        </tr>
                      ))
                    : (Array.isArray(docObj.data?.items) ? docObj.data.items : []).map((item, idx) => (
                        <tr key={item?.ItemID || idx}>
                          <td className="p-2 font-mono font-bold text-slate-900 border-r border-slate-300">
                            {item?.ItemID}
                          </td>
                          <td className="p-2 font-medium border-r border-slate-300">{item?.ItemName}</td>
                          <td className="p-2 text-slate-700 border-r border-slate-300">{item?.Category}</td>
                          <td className="p-2 text-right font-mono font-extrabold text-slate-900">
                            {isDelivery ? `+${item?.Qty || 0}` : item?.Qty || 0}
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom-Pinned Signatures & Footer (Always anchored at bottom regardless of item count) */}
          <div className="mt-auto pt-8 space-y-2">
            <div className="grid grid-cols-2 gap-4 text-xs font-sans">
              <div className="border-2 border-slate-900 p-3 bg-slate-50 space-y-2">
                <div className="font-bold text-slate-900 border-b border-slate-400 pb-1 uppercase text-[10px]">
                  {isDelivery
                    ? 'Receiver / Inspector Signature'
                    : isAdjustment
                    ? 'Physical Stock Counter / Auditor'
                    : 'Issuer Signature & Stamp'}
                </div>
                <div
                  className={`p-2 rounded font-mono text-[11px] space-y-0.5 border ${
                    isDelivery
                      ? 'bg-blue-50 border-blue-400 text-blue-900'
                      : isAdjustment
                      ? 'bg-amber-50 border-amber-400 text-amber-900'
                      : 'bg-emerald-50 border-emerald-400 text-emerald-900'
                  }`}
                >
                  <div
                    className={`text-[10px] font-bold uppercase ${
                      isDelivery ? 'text-blue-700' : isAdjustment ? 'text-amber-700' : 'text-emerald-700'
                    }`}
                  >
                    Digital Verification Stamp
                  </div>
                  <div className="font-bold tracking-tight">{digitalSignatureStamp}</div>
                  <div className="text-[10px] text-slate-600">
                    User: {docObj.data.issuerName} ({docObj.data.issuerID})
                  </div>
                </div>
              </div>

              <div className="border-2 border-slate-900 p-3 space-y-3 bg-slate-50">
                <div className="font-bold text-slate-900 border-b border-slate-400 pb-1 uppercase text-[10px]">
                  {isDelivery
                    ? 'Warehouse Master Verification'
                    : isAdjustment
                    ? 'Inventory Controller Approval'
                    : isIssueManager
                    ? 'Authorized Manager Signature'
                    : 'Department Head Signature'}
                </div>
                <div className="border-b-2 border-dashed border-slate-400 pt-6" />
                <div className="text-[11px] text-slate-700 font-semibold">
                  Confirmed By:{' '}
                  <span>
                    {isDelivery
                      ? docObj.data.issuerName
                      : isAdjustment
                      ? 'Rachel Pickard (Procurement Manager)'
                      : (docObj.data as IssuedDocument).deptHeadName}
                  </span>
                </div>
              </div>
            </div>

            <div className="text-[9px] text-slate-500 text-center font-mono pt-1">
              *** Paramount Stationery &amp; Cleaning Official Voucher — Formatted for Printing, Emailing and Archiving ***
            </div>
          </div>
        </ScaledA4DocumentFrame>
      )}
    </AuthenticPdfViewerShell>
  );
};
