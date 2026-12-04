import React, { useEffect, useRef, useState } from 'react';
import {
  FolderOpen,
  Minus,
  Square,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Eye,
  FileDown,
  Printer,
  ExternalLink,
  Download,
  Check,
  CheckCircle2,
  FolderCheck,
  Copy,
} from 'lucide-react';
import { DraggableResizableModal, useDraggableModal } from '../common/DraggableResizableModal';
import {
  DEFAULT_PDF_PREVIEW_ZOOM,
  MAX_PDF_PREVIEW_ZOOM,
  MIN_PDF_PREVIEW_ZOOM,
  PDF_ZOOM_STEP,
  clampPdfZoom,
  type FolderDisplayInfo,
} from '../../utils/pdfViewerHelpers';

export interface AuthenticPdfViewerShellProps {
  modalId: string;
  onClose: () => void;
  zIndex?: string;
  accentTone: 'emerald' | 'blue' | 'amber';
  folderInfo: FolderDisplayInfo;
  windowTitle: string;
  headerIcon: React.ReactNode;
  activeTab: 'livePdf' | 'visual';
  onTabChange: (tab: 'livePdf' | 'visual') => void;
  isPrintFriendly: boolean;
  onTogglePrintFriendly: () => void;
  onSaveAsPdf: () => void;
  onPrint: () => void;
  onOpenNewTab: () => void;
  onDownloadPdf: () => void;
  hasAutoSaved?: boolean;
  downloadLabel?: string;
  savedDownloadLabel?: string;
  zoomPercent: number;
  onZoomChange: (nextZoom: number) => void;
  pageCount: number;
  itemCount: number;
  voucherRef: string;
  isSuperiorAdmin: boolean;
  fullSavedPath?: string;
  folderPath?: string;
  autoSaveToast?: string | null;
  errorMessage?: string | null;
  adminLocationVariant?: 'banner' | 'compact';
  adminSuccessTitle?: string;
  adminSuccessSubtitle?: React.ReactNode;
  children: React.ReactNode;
}

const WindowChromeHeader: React.FC<{
  accentTone: 'emerald' | 'blue' | 'amber';
  folderInfo: FolderDisplayInfo;
  windowTitle: string;
  headerIcon: React.ReactNode;
  isSuperiorAdmin: boolean;
  onClose: () => void;
}> = ({ accentTone, folderInfo, windowTitle, headerIcon, isSuperiorAdmin, onClose }) => {
  const modalCtx = useDraggableModal();
  const [showSnapMenu, setShowSnapMenu] = useState(false);
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openSnapMenuDelayed = () => {
    if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
    snapTimerRef.current = setTimeout(() => setShowSnapMenu(true), 320);
  };

  const closeSnapMenu = () => {
    if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
    setShowSnapMenu(false);
  };

  useEffect(() => {
    return () => {
      if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
    };
  }, []);

  const folderPillTone =
    accentTone === 'blue'
      ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
      : accentTone === 'amber'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';

  return (
    <div
      data-drag-handle="true"
      className="bg-slate-900 text-white h-10 pl-3 pr-0 flex items-center justify-between border-b border-slate-700/90 no-print cursor-grab active:cursor-grabbing select-none shrink-0"
    >
      {/* Left: Folder Icon + Folder Name & Document Title */}
      <div className="flex items-center gap-2.5 min-w-0 pr-3">
        <div
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${folderPillTone}`}
          title={isSuperiorAdmin ? folderInfo.fullPathTooltip || folderInfo.folderLabel : folderInfo.folderLabel}
        >
          <FolderOpen className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate max-w-[180px]">{folderInfo.folderLabel}</span>
        </div>

        <span className="text-slate-600 text-xs select-none" aria-hidden="true">
          /
        </span>

        <div className="flex items-center gap-1.5 min-w-0">
          {headerIcon}
          <span className="font-mono text-xs font-bold text-slate-100 truncate">
            {windowTitle}
          </span>
        </div>
      </div>

      {/* Far Top-Right: Windows-Style Minimize (—), Maximize (□) + Snap Layouts, Close (×) */}
      <div className="flex items-stretch h-full shrink-0" data-no-drag="true">
        <button
          type="button"
          onClick={() => modalCtx?.toggleMinimize()}
          className="w-11 h-full inline-flex items-center justify-center text-slate-300 hover:bg-sky-600/30 hover:text-sky-200 active:bg-sky-600/50 transition-colors cursor-pointer"
          title="Minimize window"
          aria-label="Minimize window"
        >
          <Minus className="w-4 h-4 stroke-[2.25]" />
        </button>

        <div
          className="relative h-full flex items-stretch"
          onMouseEnter={openSnapMenuDelayed}
          onMouseLeave={closeSnapMenu}
        >
          <button
            type="button"
            onClick={() => {
              closeSnapMenu();
              modalCtx?.toggleMaximize();
            }}
            className="w-11 h-full inline-flex items-center justify-center text-slate-300 hover:bg-emerald-600/30 hover:text-emerald-200 active:bg-emerald-600/50 transition-colors cursor-pointer"
            title={modalCtx?.isMaximized ? 'Restore to centered 70% × 94% window' : 'Maximize to full screen'}
            aria-label={modalCtx?.isMaximized ? 'Restore window' : 'Maximize window'}
          >
            {modalCtx?.isMaximized ? (
              <svg
                width="13"
                height="13"
                viewBox="0 0 14 14"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <rect x="2" y="4.5" width="7.5" height="7.5" rx="0.8" />
                <path d="M4.5 4.5V2.5a.8.8 0 0 1 .8-.8H12a.8.8 0 0 1 .8.8V9.2a.8.8 0 0 1-.8.8H9.5" />
              </svg>
            ) : (
              <Square className="w-3.5 h-3.5 stroke-[2]" />
            )}
          </button>

          {/* Windows 11 Style Snap Layouts Popover */}
          {showSnapMenu && (
            <div
              data-no-drag="true"
              className="absolute right-0 top-full mt-1 z-50 w-52 rounded-lg border border-slate-700 bg-slate-900/95 p-2 shadow-2xl backdrop-blur-md"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-1 pb-1.5">
                Snap Layouts
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    closeSnapMenu();
                    modalCtx?.applySnapLayout('center');
                  }}
                  className="p-1.5 rounded border border-slate-700 hover:border-emerald-500 hover:bg-emerald-500/15 text-left transition-colors cursor-pointer"
                  title="Center window at 70% width × 94% height"
                >
                  <div className="h-5 w-full rounded bg-slate-800 flex items-center justify-center mb-1">
                    <div className="h-4 w-3/4 rounded-xs bg-emerald-400/70" />
                  </div>
                  <span className="text-[10px] font-medium text-slate-200 block">Center 70×94%</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeSnapMenu();
                    modalCtx?.applySnapLayout('maximize');
                  }}
                  className="p-1.5 rounded border border-slate-700 hover:border-emerald-500 hover:bg-emerald-500/15 text-left transition-colors cursor-pointer"
                  title="Expand to full screen"
                >
                  <div className="h-5 w-full rounded bg-emerald-400/70 mb-1" />
                  <span className="text-[10px] font-medium text-slate-200 block">Full Screen</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeSnapMenu();
                    modalCtx?.applySnapLayout('left');
                  }}
                  className="p-1.5 rounded border border-slate-700 hover:border-sky-500 hover:bg-sky-500/15 text-left transition-colors cursor-pointer"
                  title="Snap to left half of screen"
                >
                  <div className="h-5 w-full rounded bg-slate-800 flex overflow-hidden mb-1">
                    <div className="h-full w-1/2 bg-sky-400/70" />
                  </div>
                  <span className="text-[10px] font-medium text-slate-200 block">Snap Left</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeSnapMenu();
                    modalCtx?.applySnapLayout('right');
                  }}
                  className="p-1.5 rounded border border-slate-700 hover:border-sky-500 hover:bg-sky-500/15 text-left transition-colors cursor-pointer"
                  title="Snap to right half of screen"
                >
                  <div className="h-5 w-full rounded bg-slate-800 flex justify-end overflow-hidden mb-1">
                    <div className="h-full w-1/2 bg-sky-400/70" />
                  </div>
                  <span className="text-[10px] font-medium text-slate-200 block">Snap Right</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-11 h-full inline-flex items-center justify-center text-slate-300 hover:bg-rose-600 hover:text-white active:bg-rose-700 transition-colors cursor-pointer"
          title="Close PDF Viewer"
          aria-label="Close PDF Preview"
        >
          <X className="w-4 h-4 stroke-[2.25]" />
        </button>
      </div>
    </div>
  );
};

export const AuthenticPdfViewerShell: React.FC<AuthenticPdfViewerShellProps> = ({
  modalId,
  onClose,
  zIndex = 'z-50',
  accentTone,
  folderInfo,
  windowTitle,
  headerIcon,
  activeTab,
  onTabChange,
  isPrintFriendly,
  onTogglePrintFriendly,
  onSaveAsPdf,
  onPrint,
  onOpenNewTab,
  onDownloadPdf,
  hasAutoSaved = false,
  downloadLabel = 'Download PDF',
  savedDownloadLabel = '✓ PDF Saved',
  zoomPercent,
  onZoomChange,
  pageCount,
  itemCount,
  voucherRef,
  isSuperiorAdmin,
  fullSavedPath,
  folderPath,
  autoSaveToast,
  errorMessage,
  adminLocationVariant = 'banner',
  adminSuccessTitle,
  adminSuccessSubtitle,
  children,
}) => {
  const [copiedPath, setCopiedPath] = useState(false);

  const borderToneClass =
    accentTone === 'blue'
      ? 'border-blue-600/80'
      : accentTone === 'amber'
      ? 'border-amber-600/80'
      : 'border-emerald-600/80';

  const activeTabClass =
    accentTone === 'blue'
      ? 'bg-blue-600 text-white shadow'
      : accentTone === 'amber'
      ? 'bg-amber-500 text-slate-950 font-bold shadow'
      : 'bg-emerald-600 text-white shadow';

  const downloadBtnClass = hasAutoSaved
    ? 'bg-slate-700 hover:bg-slate-600 ring-2 ring-emerald-400 text-white'
    : accentTone === 'blue'
    ? 'bg-blue-600 hover:bg-blue-500 text-white'
    : accentTone === 'amber'
    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
    : 'bg-emerald-600 hover:bg-emerald-500 text-white';

  const handleCopyAdminPath = () => {
    if (!isSuperiorAdmin || !fullSavedPath) return;
    navigator.clipboard?.writeText(fullSavedPath).then(() => {
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 2000);
    }).catch(() => {});
  };

  return (
    <DraggableResizableModal
      onClose={onClose}
      modalId={modalId}
      zIndex={zIndex}
      defaultWidthRatio={0.7}
      defaultHeightRatio={0.94}
      minWidth={520}
      minHeight={420}
      showControls={false}
      minimizedLabel={`${folderInfo.folderLabel} — ${voucherRef}`}
      backdropClassName="printable-document-modal"
      className={`bg-slate-100 dark:bg-slate-900 rounded-xl shadow-2xl border-2 ${borderToneClass} overflow-hidden printable-document flex flex-col`}
    >
      {/* Top Window Title Bar */}
      <WindowChromeHeader
        accentTone={accentTone}
        folderInfo={folderInfo}
        windowTitle={windowTitle}
        headerIcon={headerIcon}
        isSuperiorAdmin={isSuperiorAdmin}
        onClose={onClose}
      />

      {/* Compact Action Command Bar */}
      <div className="bg-slate-800/95 text-white px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 no-print shrink-0">
        <div className="flex bg-slate-900 p-0.5 rounded-lg border border-slate-700 text-xs">
          <button
            type="button"
            onClick={() => onTabChange('livePdf')}
            className={`px-3 py-1 rounded-md font-semibold whitespace-nowrap transition cursor-pointer ${
              activeTab === 'livePdf' ? activeTabClass : 'text-slate-300 hover:text-white'
            }`}
          >
            Live PDF Preview
          </button>
          <button
            type="button"
            onClick={() => onTabChange('visual')}
            className={`px-3 py-1 rounded-md font-semibold whitespace-nowrap transition cursor-pointer ${
              activeTab === 'visual' ? activeTabClass : 'text-slate-300 hover:text-white'
            }`}
          >
            Document Voucher View
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePrintFriendly}
            className={`px-2.5 py-1 text-xs font-bold rounded flex items-center gap-1.5 border whitespace-nowrap transition cursor-pointer ${
              isPrintFriendly && activeTab === 'visual'
                ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                : 'bg-slate-900 text-slate-200 hover:text-white border-slate-600'
            }`}
            title="Switch to high-contrast Print-Friendly voucher view"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Print-Friendly</span>
          </button>

          <button
            type="button"
            onClick={onSaveAsPdf}
            className="px-2.5 py-1 text-xs font-bold rounded flex items-center gap-1.5 bg-teal-600 hover:bg-teal-500 text-white shadow whitespace-nowrap transition cursor-pointer"
            title="Open browser Print / Save as PDF dialog"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Save as PDF</span>
          </button>

          <button
            type="button"
            onClick={onPrint}
            className="px-2.5 py-1 text-xs font-bold rounded flex items-center gap-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 shadow whitespace-nowrap transition cursor-pointer"
            title="Print voucher document"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewTab}
            className="px-2.5 py-1 text-xs font-bold rounded flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white shadow whitespace-nowrap transition cursor-pointer"
            title="Open PDF in new browser tab"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open in Tab</span>
          </button>

          <button
            type="button"
            onClick={onDownloadPdf}
            className={`px-2.5 py-1 text-xs font-bold rounded flex items-center gap-1.5 shadow whitespace-nowrap transition cursor-pointer ${downloadBtnClass}`}
            title="Download authentic PDF file"
          >
            {hasAutoSaved ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
            <span>{hasAutoSaved ? savedDownloadLabel : downloadLabel}</span>
          </button>
        </div>
      </div>

      {/* Notices & Strictly ADM001-Only Master Directory Location */}
      {(autoSaveToast || errorMessage || (isSuperiorAdmin && fullSavedPath)) && (
        <div className="px-3.5 pt-2.5 pb-1 space-y-2 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 no-print shrink-0">
          {errorMessage && (
            <div
              role="alert"
              className="bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 px-3 py-1.5 rounded-lg text-xs"
            >
              {errorMessage}
            </div>
          )}

          {autoSaveToast && (
            <div className="bg-emerald-600 text-white px-3 py-2 rounded-lg shadow flex items-center justify-between text-xs font-mono">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
                <span className="truncate">{autoSaveToast}</span>
              </div>
              <span className="text-[10px] bg-emerald-700 px-2 py-0.5 rounded font-bold shrink-0">
                READY
              </span>
            </div>
          )}

          {isSuperiorAdmin && fullSavedPath && (
            adminLocationVariant === 'compact' ? (
              <div className="bg-blue-500/10 border border-blue-500/35 px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FolderCheck className="w-4 h-4 text-blue-500 shrink-0" />
                  <div className="min-w-0">
                    {adminSuccessTitle && (
                      <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                        {adminSuccessTitle}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2">
                      {adminSuccessSubtitle}
                      <code className="font-mono text-blue-700 dark:text-blue-300 font-semibold break-all">
                        {fullSavedPath}
                      </code>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAdminPath}
                  className="px-2 py-1 rounded border border-blue-500/40 bg-white/80 dark:bg-slate-800 text-[11px] font-mono text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  title="Copy Master Directory file path"
                >
                  {copiedPath ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedPath ? 'Copied' : 'Copy Path'}</span>
                </button>
              </div>
            ) : (
              <div
                className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-3 text-xs ${
                  accentTone === 'blue'
                    ? 'bg-blue-500/10 border-blue-500/30'
                    : accentTone === 'amber'
                    ? 'bg-amber-500/10 border-amber-500/30'
                    : 'bg-emerald-500/10 border-emerald-500/30'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FolderCheck
                    className={`w-4 h-4 shrink-0 ${
                      accentTone === 'blue'
                        ? 'text-blue-500'
                        : accentTone === 'amber'
                        ? 'text-amber-500'
                        : 'text-emerald-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <span>Master Directory File Location (Superior Admin)</span>
                      {folderPath && (
                        <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          [{folderPath}]
                        </span>
                      )}
                    </div>
                    <code className="font-mono font-semibold text-slate-800 dark:text-slate-200 text-[11px] break-all">
                      {fullSavedPath}
                    </code>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAdminPath}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  title="Copy Master Directory file path"
                >
                  {copiedPath ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedPath ? 'Copied' : 'Copy Path'}</span>
                </button>
              </div>
            )
          )}
        </div>
      )}

      {/* Centered Word-Inspired Document Workspace */}
      <div className="flex-1 min-h-0 overflow-auto bg-[#e6eaf0] dark:bg-slate-950 flex justify-center items-start p-3 sm:p-5">
        {children}
      </div>

      {/* MS Word Style Bottom Status & Zoom Bar (Starts at 60%) */}
      <div className="h-8 bg-[#1e3a8a] dark:bg-slate-900 text-white px-3 flex items-center justify-between gap-3 border-t border-blue-900 dark:border-slate-700 text-[11px] no-print shrink-0 select-none">
        <div className="flex items-center gap-3 min-w-0 truncate tabular-nums">
          <span className="font-semibold whitespace-nowrap">
            Page 1 of {Math.max(1, pageCount)}
          </span>
          <span className="text-blue-200/60 dark:text-slate-600">|</span>
          <span className="font-mono text-blue-100 dark:text-slate-300 truncate">{voucherRef}</span>
          <span className="hidden sm:inline text-blue-200/60 dark:text-slate-600">|</span>
          <span className="hidden sm:inline whitespace-nowrap text-blue-100 dark:text-slate-300">
            {itemCount} {itemCount === 1 ? 'line item' : 'line items'}
          </span>
        </div>

        {/* Zoom Controls: - | slider | + | 60% */}
        <div className="flex items-center gap-1.5 shrink-0" data-no-drag="true">
          <button
            type="button"
            onClick={() => onZoomChange(DEFAULT_PDF_PREVIEW_ZOOM)}
            className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-white/15 text-[10px] font-medium text-blue-100 dark:text-slate-300 cursor-pointer"
            title="Reset zoom to default 60%"
          >
            <RotateCcw className="w-3 h-3" />
            <span>60% Default</span>
          </button>

          <button
            type="button"
            onClick={() => onZoomChange(clampPdfZoom(zoomPercent - PDF_ZOOM_STEP))}
            disabled={zoomPercent <= MIN_PDF_PREVIEW_ZOOM}
            className="p-1 rounded hover:bg-white/15 disabled:opacity-40 transition cursor-pointer"
            title="Zoom Out"
            aria-label="Zoom out document preview"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          <input
            type="range"
            min={MIN_PDF_PREVIEW_ZOOM}
            max={MAX_PDF_PREVIEW_ZOOM}
            step={5}
            value={zoomPercent}
            onChange={(e) => onZoomChange(clampPdfZoom(Number(e.target.value)))}
            aria-label="Document zoom percentage"
            className="w-24 sm:w-28 h-1 accent-white cursor-pointer"
          />

          <button
            type="button"
            onClick={() => onZoomChange(clampPdfZoom(zoomPercent + PDF_ZOOM_STEP))}
            disabled={zoomPercent >= MAX_PDF_PREVIEW_ZOOM}
            className="p-1 rounded hover:bg-white/15 disabled:opacity-40 transition cursor-pointer"
            title="Zoom In"
            aria-label="Zoom in document preview"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onZoomChange(DEFAULT_PDF_PREVIEW_ZOOM)}
            className="min-w-[44px] text-right font-mono font-bold tabular-nums px-1 py-0.5 rounded hover:bg-white/15 cursor-pointer"
            title="Click to reset zoom to 60%"
            aria-label={`Current zoom ${zoomPercent}%`}
          >
            {zoomPercent}%
          </button>
        </div>
      </div>
    </DraggableResizableModal>
  );
};
