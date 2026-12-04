import React, { useState, useEffect } from 'react';
import { FileText } from 'lucide-react';
import { AdminUser, IssuedDocument } from '../../types';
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

interface PdfPreviewModalProps {
  doc: IssuedDocument;
  currentUser?: AdminUser | null;
  onClose: () => void;
  zIndex?: string;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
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

  const deptId = String(doc?.deptID || (doc as unknown as { DeptID?: string })?.DeptID || 'DEPT-101');
  const deptName = String(doc?.deptName || (doc as unknown as { DeptName?: string })?.DeptName || 'Stores Requisition');
  const deptHeadName = String(
    doc?.deptHeadName ||
      (doc as unknown as { DeptHeadName?: string; ManagerName?: string })?.DeptHeadName ||
      (doc as unknown as { ManagerName?: string })?.ManagerName ||
      'Department Manager'
  );
  const deptHeadEmail = String(
    doc?.deptHeadEmail ||
      (doc as unknown as { DeptHeadEmail?: string; Email?: string })?.DeptHeadEmail ||
      (doc as unknown as { Email?: string })?.Email ||
      'stores@paramount.co.zw'
  );
  const issuerId = String(doc?.issuerID || (doc as unknown as { IssuerID?: string })?.IssuerID || 'ADM001');
  const issuerName = String(
    doc?.issuerName || (doc as unknown as { IssuerName?: string })?.IssuerName || 'Rachel Pickard'
  );
  const slipNumber = String(
    doc?.slipNumber || (doc as unknown as { SlipNumber?: string })?.SlipNumber || `SLIP-${Date.now().toString().slice(-6)}`
  );
  const timestamp = String(doc?.timestamp || new Date().toISOString().replace(/T/, ' ').substring(0, 19));
  const fullSavedPath = String(
    doc?.fullSavedPath ||
      `C:\\Stationery & Cleaning\\Issued_Items\\IssueSlip_${deptId.replace(/[^a-zA-Z0-9]/g, '')}_${slipNumber}.pdf`
  );
  const folderPath = String(doc?.folderPath || 'C:\\Stationery & Cleaning\\Issued_Items\\');
  const safeDocItems = Array.isArray(doc?.items) ? doc.items : [];
  const totalUnits = safeDocItems.reduce(
    (sum, item) => sum + Number(item?.Qty ?? (item as unknown as { RequestedQty?: number })?.RequestedQty ?? 0),
    0
  );
  const isManager = deptId.startsWith('MGR-');

  useEffect(() => {
    let cancelled = false;
    let localFile: VoucherPdfFile | null = null;
    setIsPdfGenerating(true);
    setPdfPrintError(null);

    generateVoucherPdfFile(
      { type: 'ISSUE', data: doc },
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
          console.error('[PdfPreviewModal] Error generating PDF:', err);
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
    const saveFileName =
      doc.pdfFileName ||
      generatedPdfFile.fileName ||
      `IssueSlip_${deptId.replace(/[^a-zA-Z0-9]/g, '')}_${slipNumber}.pdf`;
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
    const saveFileName = doc.pdfFileName || `IssueSlip_${deptId.replace(/[^a-zA-Z0-9]/g, '')}_${slipNumber}.pdf`;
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

  const folderInfo = getViewerFolderDisplay('ISSUE', folderPath, fullSavedPath, isSuperiorAdmin);
  const digitalSignatureStamp = `${timestamp}-${issuerId}`;

  return (
    <AuthenticPdfViewerShell
      modalId="pdf-preview-modal"
      onClose={onClose}
      zIndex={zIndex}
      accentTone="emerald"
      folderInfo={folderInfo}
      windowTitle="Stationery Requisition Issue Form — Authentic PDF Viewer"
      headerIcon={<FileText className="w-4 h-4 text-emerald-400 shrink-0" />}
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
      voucherRef={slipNumber}
      isSuperiorAdmin={isSuperiorAdmin}
      fullSavedPath={fullSavedPath}
      folderPath={folderPath}
      autoSaveToast={autoSaveToast}
      errorMessage={pdfPrintError}
      adminLocationVariant="compact"
      adminSuccessTitle="Stationery Requisition Issue Form — Master Directory Location (ADM001)"
      adminSuccessSubtitle={
        <>
          <span>
            Voucher Ref: <strong className="font-mono">{slipNumber}</strong>
          </span>
          <span>| File:</span>
        </>
      }
    >
      {activeTab === 'livePdf' ? (
        <AuthenticPdfLivePreview
          pdfBytes={generatedPdfFile?.bytes || null}
          pdfBlobUrl={pdfBlobUrl}
          zoomPercent={zoomPercent}
          title={`PDF Issue Slip - ${slipNumber}`}
          accentTone="emerald"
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
            {/* Header Box with Official Paramount Logo in Top-Left */}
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
                  Stationery &amp; Cleaning Requisition Issue Form
                </h2>
                <span className="text-[10px] font-mono text-slate-700 font-bold">
                  PARAMOUNT PROCUREMENT &amp; STORES DEPARTMENT
                </span>
                <span className="text-[9px] text-slate-500 font-mono mt-0.5">
                  Form Ref: {slipNumber} | Issued: {timestamp}
                </span>
              </div>
            </div>

            {/* Boxed Metadata Section */}
            <div className="border-2 border-slate-900 divide-y-2 divide-slate-300 text-xs font-sans">
              <div className="p-2 flex">
                <span className="font-bold w-48 text-slate-900">Requisition Form Ref:</span>
                <span className="font-mono font-bold text-emerald-700">{slipNumber}</span>
              </div>
              <div className="p-2 flex">
                <span className="font-bold w-48 text-slate-900">Issue Timestamp:</span>
                <span className="font-mono text-slate-900">{timestamp}</span>
              </div>
              <div className="p-2 flex">
                <span className="font-bold w-48 text-slate-900">
                  {isManager ? 'Requesting Entity:' : 'Department ID & Name:'}
                </span>
                <span className="font-bold text-slate-900">
                  {deptId} - {deptName}
                </span>
              </div>
              <div className="p-2 flex">
                <span className="font-bold w-48 text-slate-900">
                  {isManager ? 'Authorized Manager:' : 'Department Head:'}
                </span>
                <span className="text-slate-900 font-medium">
                  {deptHeadName} ({deptHeadEmail})
                </span>
              </div>
              <div className="p-2 flex">
                <span className="font-bold w-48 text-slate-900">Authorized Storekeeper:</span>
                <span className="text-slate-900 font-medium">
                  {issuerName} ({issuerId})
                </span>
              </div>
              {isSuperiorAdmin && (
                <div className="p-2 flex bg-slate-50">
                  <span className="font-bold w-48 text-slate-900">Designated Auto-Save Folder:</span>
                  <span className="font-mono text-emerald-800 text-[11px] truncate">{fullSavedPath}</span>
                </div>
              )}
            </div>

            {/* Items Table */}
            <div className="border-2 border-slate-900">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-200 text-slate-900 font-extrabold border-b-2 border-slate-900">
                    <th className="p-2 border-r border-slate-400">Item Code</th>
                    <th className="p-2 border-r border-slate-400">Item Description</th>
                    <th className="p-2 border-r border-slate-400">Category</th>
                    <th className="p-2 text-right">Qty Issued</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {safeDocItems.map((item, idx) => {
                    const qVal = Number(item?.Qty ?? (item as unknown as { RequestedQty?: number })?.RequestedQty ?? 0);
                    return (
                      <tr key={item?.ItemID || idx}>
                        <td className="p-2 font-mono font-bold text-slate-900 border-r border-slate-300">
                          {item?.ItemID}
                        </td>
                        <td className="p-2 font-medium border-r border-slate-300">{item?.ItemName}</td>
                        <td className="p-2 text-slate-700 border-r border-slate-300">{item?.Category}</td>
                        <td className="p-2 text-right font-mono font-bold text-slate-900">{qVal}</td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-900">
                    <td colSpan={3} className="p-2 text-right border-r border-slate-300">
                      Total Units Issued ({safeDocItems.length} Lines):
                    </td>
                    <td className="p-2 text-right font-mono font-extrabold text-emerald-800">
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
                  Issuer Signature &amp; Stamp
                </div>
                <div className="p-2 bg-emerald-50 border border-emerald-400 rounded font-mono text-[11px] text-emerald-900 space-y-0.5">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">
                    Digital Signature Stamp
                  </div>
                  <div className="font-bold tracking-tight">{digitalSignatureStamp}</div>
                  <div className="text-[10px] text-slate-600">
                    User: {issuerName} ({issuerId})
                  </div>
                </div>
              </div>

              <div className="border-2 border-slate-900 p-3 space-y-3 bg-slate-50">
                <div className="font-bold text-slate-900 border-b border-slate-400 pb-1 uppercase text-[10px]">
                  {isManager ? 'Authorized Manager Signature' : 'Department Head Signature'}
                </div>
                <div className="border-b-2 border-dashed border-slate-400 pt-6" />
                <div className="text-[11px] text-slate-700 font-semibold flex justify-between">
                  <span>Confirmed By: {deptHeadName}</span>
                  <span>Date: ____________</span>
                </div>
              </div>
            </div>

            <div className="text-[9px] text-slate-500 text-center font-mono pt-1">
              *** Paramount Stationery &amp; Cleaning Official Issue Requisition Form — Formatted for Printing, Emailing and Archiving ***
            </div>
          </div>
        </ScaledA4DocumentFrame>
      )}
    </AuthenticPdfViewerShell>
  );
};
