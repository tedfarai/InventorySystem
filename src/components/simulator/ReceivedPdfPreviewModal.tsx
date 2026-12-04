import React, { useState, useEffect } from 'react';
import { PackagePlus } from 'lucide-react';
import { AdminUser, ReceivedDocument, CurrencyCode } from '../../types';
import { getPexGreenLogoDataUrl, PEX_GREEN_LOGO_PUBLIC_PATH } from '../brand/brandLogoData';
import {
  generateVoucherPdfFile,
  openPdfInNewTab,
  printPdfFromUrl,
  type VoucherPdfFile,
} from '../../utils/voucherPdfGenerator';
import {
  DEFAULT_PDF_PREVIEW_ZOOM,
  getViewerFolderDisplay,
  isSuperiorAdminUser,
} from '../../utils/pdfViewerHelpers';
import { AuthenticPdfViewerShell } from './AuthenticPdfViewerShell';
import { AuthenticPdfLivePreview } from './AuthenticPdfLivePreview';
import { ScaledA4DocumentFrame } from './ScaledA4DocumentFrame';

interface ReceivedPdfPreviewModalProps {
  doc: ReceivedDocument;
  currentUser?: AdminUser | null;
  onClose: () => void;
  zIndex?: string;
}

export const ReceivedPdfPreviewModal: React.FC<ReceivedPdfPreviewModalProps> = ({
  doc,
  currentUser = null,
  onClose,
  zIndex = 'z-50',
}) => {
  const isSuperiorAdmin = isSuperiorAdminUser(currentUser);
  const [activeTab, setActiveTab] = useState<'visual' | 'livePdf'>('livePdf');
  const [isPrintFriendly, setIsPrintFriendly] = useState(false);
  const [hasAutoSaved, setHasAutoSaved] = useState(false);
  const [autoSaveToast, setAutoSaveToast] = useState<string | null>(null);
  const [generatedPdfFile, setGeneratedPdfFile] = useState<VoucherPdfFile | null>(null);
  const [isPdfGenerating, setIsPdfGenerating] = useState(true);
  const [pdfPrintError, setPdfPrintError] = useState<string | null>(null);
  const [zoomPercent, setZoomPercent] = useState<number>(DEFAULT_PDF_PREVIEW_ZOOM);
  const [pageCount, setPageCount] = useState<number>(1);
  const pdfBlobUrl = generatedPdfFile?.url || null;

  const isBrv =
    String(doc?.voucherNumber || '').toUpperCase().startsWith('BRV-') ||
    Boolean(doc?.deptID) ||
    Boolean(doc?.voucherTitle);
  const voucherNumber = String(
    doc?.voucherNumber ||
      (doc as unknown as { deliveryRef?: string })?.deliveryRef ||
      `${isBrv ? 'BRV' : 'GRN'}-${Date.now().toString().slice(-6)}`
  );
  const deliveryRef = String(
    doc?.deliveryRef || doc?.voucherNumber || (isBrv ? 'BRV-Bulk-Receive' : 'GRN-Delivery')
  );
  const timestamp = String(doc?.timestamp || new Date().toISOString().replace(/T/, ' ').substring(0, 19));
  const issuerId = String(doc?.issuerID || (doc as unknown as { IssuerID?: string })?.IssuerID || 'ADM001');
  const issuerName = String(
    doc?.issuerName || (doc as unknown as { IssuerName?: string })?.IssuerName || 'Rachel Pickard'
  );
  const issuerRole = String(doc?.issuerRole || 'Procurement Manager');
  const supplierName = String(doc?.SupplierName || doc?.supplier || 'Approved Vendor');
  const deptLabel = doc?.deptName
    ? `${doc.deptID ? `${doc.deptID} - ` : ''}${doc.deptName}${doc.deptHeadName ? ` (${doc.deptHeadName})` : ''}`
    : '';
  const fullSavedPath = String(
    doc?.fullSavedPath ||
      `C:\\Stationery & Cleaning\\Received_Items\\${isBrv ? 'BRV' : 'GRN'}_Voucher_${voucherNumber}.pdf`
  );
  const folderPath = String(doc?.folderPath || 'C:\\Stationery & Cleaning\\Received_Items\\');
  const safeDocItems = Array.isArray(doc?.items) ? doc.items : [];
  const totalUnits = safeDocItems.reduce((sum, item) => sum + Number(item?.Qty || 0), 0);

  useEffect(() => {
    let cancelled = false;
    let localFile: VoucherPdfFile | null = null;
    setIsPdfGenerating(true);
    setPdfPrintError(null);

    generateVoucherPdfFile(
      { type: 'DELIVERY', data: doc },
      { includeDirectoryLocations: isSuperiorAdmin }
    )
      .then((file) => {
        if (cancelled) {
          URL.revokeObjectURL(file.url);
          return;
        }
        localFile = file;
        setGeneratedPdfFile(file);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          console.error('[ReceivedPdfPreviewModal] Error generating PDF:', err);
          setPdfPrintError(err instanceof Error ? err.message : 'PDF generation failed.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsPdfGenerating(false);
      });

    return () => {
      cancelled = true;
      if (localFile?.url) URL.revokeObjectURL(localFile.url);
    };
  }, [doc, isSuperiorAdmin]);

  const handleDownloadPdf = () => {
    if (!generatedPdfFile) {
      setPdfPrintError('The PDF is not ready to download yet.');
      return;
    }
    const saveFileName = doc.pdfFileName || generatedPdfFile.fileName || `GRN_Voucher_${voucherNumber}.pdf`;
    const link = window.document.createElement('a');
    link.href = generatedPdfFile.url;
    link.download = saveFileName;
    link.click();

    setHasAutoSaved(true);
    setAutoSaveToast(
      isSuperiorAdmin
        ? `PDF Auto-Saved to Designated Directory: ${fullSavedPath}`
        : `PDF Downloaded: ${saveFileName}`
    );
    setTimeout(() => {
      setAutoSaveToast(null);
    }, 6000);
  };

  const handleOpenPdfNewTab = () => {
    if (!pdfBlobUrl) {
      handleDownloadPdf();
      return;
    }
    const saveFileName = doc.pdfFileName || `GRN_Voucher_${voucherNumber}.pdf`;
    const result = openPdfInNewTab(pdfBlobUrl, saveFileName);
    if (!result.opened && result.error) {
      setPdfPrintError(result.error);
    } else {
      setPdfPrintError(null);
    }
  };

  const handlePrintNow = () => {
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
      setPdfPrintError(null);
      printPdfFromUrl(pdfBlobUrl, {
        onPrintFallback: () => {
          setActiveTab('visual');
          setTimeout(() => window.print(), 120);
        },
      });
    } catch (error) {
      setPdfPrintError(error instanceof Error ? error.message : 'Unable to print the generated PDF.');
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

  const folderInfo = getViewerFolderDisplay('DELIVERY', folderPath, fullSavedPath, isSuperiorAdmin);
  const digitalSignatureStamp = `${timestamp}-${issuerId}`;

  return (
    <AuthenticPdfViewerShell
      modalId="received-pdf-preview-modal"
      onClose={onClose}
      zIndex={zIndex}
      accentTone="blue"
      folderInfo={folderInfo}
      windowTitle={
        isBrv
          ? 'PDF Bulk Receive Voucher (BRV) — Authentic PDF Viewer'
          : 'PDF Goods Received Note (GRN) — Authentic PDF Viewer'
      }
      headerIcon={<PackagePlus className="w-4 h-4 text-blue-400 shrink-0" />}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isPrintFriendly={isPrintFriendly}
      onTogglePrintFriendly={handleTogglePrintFriendly}
      onSaveAsPdf={handlePrintNow}
      onPrint={handlePrintNow}
      onOpenNewTab={handleOpenPdfNewTab}
      onDownloadPdf={handleDownloadPdf}
      hasAutoSaved={hasAutoSaved}
      downloadLabel="Download PDF"
      savedDownloadLabel="✓ PDF Saved"
      zoomPercent={zoomPercent}
      onZoomChange={setZoomPercent}
      pageCount={pageCount}
      itemCount={safeDocItems.length}
      voucherRef={voucherNumber}
      isSuperiorAdmin={isSuperiorAdmin}
      fullSavedPath={fullSavedPath}
      folderPath={folderPath}
      autoSaveToast={autoSaveToast}
      errorMessage={pdfPrintError}
      adminLocationVariant="compact"
      adminSuccessTitle={
        isBrv
          ? 'Bulk Receive Voucher (BRV) Recorded — Master Directory Location (ADM001)'
          : 'Goods Received Note (GRN) Recorded — Master Directory Location (ADM001)'
      }
      adminSuccessSubtitle={
        <>
          <span>
            Voucher: <strong className="font-mono">{voucherNumber}</strong>
          </span>
          {deptLabel && <span>| Department: {deptLabel}</span>}
          <span>| File:</span>
        </>
      }
    >
      {activeTab === 'livePdf' ? (
        <AuthenticPdfLivePreview
          pdfBytes={generatedPdfFile?.bytes || null}
          pdfBlobUrl={pdfBlobUrl}
          zoomPercent={zoomPercent}
          title={`PDF GRN - ${voucherNumber}`}
          accentTone="blue"
          isGenerating={isPdfGenerating}
          generationError={pdfPrintError}
          onPageCountChange={setPageCount}
          onSwitchToVisual={() => setActiveTab('visual')}
          onDownloadPdf={handleDownloadPdf}
        />
      ) : (
        <ScaledA4DocumentFrame zoomPercent={zoomPercent} isPrintFriendly={isPrintFriendly}>
          {/* Top Document Body */}
          <div className="space-y-4">
            {/* Header Box with Official Logo */}
            <div className="border-2 border-slate-900 flex items-stretch overflow-hidden">
              <div className="logo-container bg-[#22252A] p-2 flex items-center justify-center border-r-2 border-slate-900 shrink-0 min-w-[64px]">
                <img
                  src={PEX_GREEN_LOGO_PUBLIC_PATH}
                  onError={(e) => {
                    e.currentTarget.src = getPexGreenLogoDataUrl();
                  }}
                  alt="Paramount Official Logo"
                  className="h-16 w-auto object-contain block select-none"
                  referrerPolicy="no-referrer"
                  crossOrigin="anonymous"
                />
              </div>

              <div className="flex-1 p-3 flex flex-col items-center justify-center text-center bg-white">
                <h2 className="text-sm sm:text-base font-black tracking-tight text-slate-900 uppercase">
                  {isBrv ? doc?.voucherTitle || 'Bulk Receive Voucher (BRV)' : 'Goods / Items Received Voucher (GRN)'}
                </h2>
                <span className="text-[10px] font-mono text-slate-700 font-bold">
                  PARAMOUNT PROCUREMENT &amp; INVENTORY CONTROL
                </span>
                <span className="text-[9px] text-slate-500 font-mono mt-0.5">
                  Voucher Ref: {voucherNumber} | Received Date: {timestamp}
                </span>
              </div>
            </div>

            {/* Boxed Metadata Section */}
            <div className="border-2 border-slate-900 divide-y-2 divide-slate-300 text-xs font-sans">
              <div className="p-2 flex">
                <span className="font-bold w-48 text-slate-900">
                  {isBrv ? 'BRV Voucher Ref:' : 'GRN Voucher Ref:'}
                </span>
                <span className="font-mono font-bold text-blue-700">{voucherNumber}</span>
              </div>
              {deptLabel && (
                <div className="p-2 flex bg-blue-50/70">
                  <span className="font-bold w-48 text-slate-900">Target Department:</span>
                  <span className="font-bold text-slate-900">{deptLabel}</span>
                </div>
              )}
              <div className="p-2 flex">
                <span className="font-bold w-48 text-slate-900">Delivery Note Ref:</span>
                <span className="font-mono text-slate-900">{deliveryRef}</span>
              </div>
              <div className="p-2 flex">
                <span className="font-bold w-48 text-slate-900">Supplier / Vendor:</span>
                <span className="font-bold text-slate-900">{supplierName}</span>
              </div>
              <div className="p-2 flex">
                <span className="font-bold w-48 text-slate-900">Receiving Officer:</span>
                <span className="text-slate-900 font-medium">
                  {issuerName} ({issuerId}) - {issuerRole}
                </span>
              </div>
              {isSuperiorAdmin && (
                <div className="p-2 flex bg-slate-50">
                  <span className="font-bold w-48 text-slate-900">Designated Auto-Save Folder:</span>
                  <span className="font-mono text-blue-800 text-[11px] truncate">{fullSavedPath}</span>
                </div>
              )}
            </div>

            {/* Items Table */}
            <div className="border-2 border-slate-900">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-200 text-slate-900 font-extrabold border-b-2 border-slate-900">
                    <th className="p-2 border-r border-slate-400">Item ID</th>
                    <th className="p-2 border-r border-slate-400">Item Description</th>
                    <th className="p-2 border-r border-slate-400">Category</th>
                    <th className="p-2 border-r border-slate-400 text-right">Unit Price</th>
                    <th className="p-2 border-r border-slate-400 text-right">Qty Received</th>
                    <th className="p-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {safeDocItems.map((item, idx) => {
                    const price = Number(item?.UnitPrice || (item as unknown as { unitPrice?: number })?.unitPrice || 0);
                    const curr: CurrencyCode =
                      item?.Currency || (item as unknown as { currency?: CurrencyCode })?.currency || 'USD';
                    const qtyNum = Number(item?.Qty || 0);
                    const total = qtyNum * price;
                    const formattedPrice =
                      price > 0 ? (curr === 'USD' ? `$${price.toFixed(2)}` : `ZiG ${price.toFixed(2)}`) : '—';
                    const formattedTotal =
                      total > 0 ? (curr === 'USD' ? `$${total.toFixed(2)}` : `ZiG ${total.toFixed(2)}`) : '—';
                    return (
                      <tr key={item?.ItemID || idx}>
                        <td className="p-2 font-mono font-bold text-slate-900 border-r border-slate-300">
                          {item?.ItemID}
                        </td>
                        <td className="p-2 font-medium border-r border-slate-300">{item?.ItemName}</td>
                        <td className="p-2 text-slate-700 border-r border-slate-300">{item?.Category}</td>
                        <td className="p-2 text-right font-mono border-r border-slate-300">{formattedPrice}</td>
                        <td className="p-2 text-right font-mono font-bold text-slate-900 border-r border-slate-300">
                          {qtyNum} {item?.Unit || 'Units'}
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-blue-800">{formattedTotal}</td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-900">
                    <td colSpan={4} className="p-2 text-right border-r border-slate-300">
                      Total Delivered Units ({safeDocItems.length} Line Items):
                    </td>
                    <td colSpan={2} className="p-2 text-right font-mono font-extrabold text-blue-800">
                      {totalUnits} Units
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom-Pinned Signatures */}
          <div className="mt-auto pt-8 space-y-2">
            <div className="grid grid-cols-2 gap-4 text-xs font-sans">
              <div className="border-2 border-slate-900 p-3 bg-slate-50 space-y-2">
                <div className="font-bold text-slate-900 border-b border-slate-400 pb-1 uppercase text-[10px]">
                  Receiving Storekeeper Verification &amp; Stamp
                </div>
                <div className="p-2 bg-blue-50 border border-blue-400 rounded font-mono text-[11px] text-blue-900 space-y-0.5">
                  <div className="text-[10px] font-bold uppercase text-blue-700">
                    GRN Digital Signature Stamp
                  </div>
                  <div className="font-bold tracking-tight">{digitalSignatureStamp}</div>
                  <div className="text-[10px] text-slate-600">
                    Officer: {issuerName} ({issuerId})
                  </div>
                </div>
              </div>

              <div className="border-2 border-slate-900 p-3 space-y-3 bg-slate-50">
                <div className="font-bold text-slate-900 border-b border-slate-400 pb-1 uppercase text-[10px]">
                  Central Stores Master Verification Sign-off
                </div>
                <div className="border-b-2 border-dashed border-slate-400 pt-6" />
                <div className="text-[11px] text-slate-700 font-semibold flex justify-between">
                  <span>Verified By: {issuerName}</span>
                  <span>Date: ____________</span>
                </div>
              </div>
            </div>

            <div className="text-[9px] text-slate-500 text-center font-mono pt-1">
              *** Paramount Stationery &amp; Cleaning Official Goods Received Note — Verified &amp; Audited ***
            </div>
          </div>
        </ScaledA4DocumentFrame>
      )}
    </AuthenticPdfViewerShell>
  );
};
