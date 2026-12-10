import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, Minus, Square, X } from 'lucide-react';
import { useDraggableModal } from './DraggableResizableModal';

export interface DesktopWindowTitleBarProps {
  folderLabel: string;
  folderTooltip?: string;
  windowTitle: string;
  headerIcon?: React.ReactNode;
  accentTone?: 'emerald' | 'blue' | 'amber' | 'purple' | 'rose';
  onClose: () => void;
  closeAriaLabel?: string;
  closeTitle?: string;
}

export const DesktopWindowTitleBar: React.FC<DesktopWindowTitleBarProps> = ({
  folderLabel,
  folderTooltip,
  windowTitle,
  headerIcon,
  accentTone = 'emerald',
  onClose,
  closeAriaLabel = 'Close window',
  closeTitle = 'Close window',
}) => {
  const modalCtx = useDraggableModal();
  const [showSnapMenu, setShowSnapMenu] = useState(false);
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openSnapMenuDelayed = () => {
    if (snapTimerRef.current) clearTimeout(snapTimerRef.current);
    snapTimerRef.current = setTimeout(() => setShowSnapMenu(true), 280);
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

  const folderToneClass =
    accentTone === 'blue'
      ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
      : accentTone === 'amber'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : accentTone === 'purple'
      ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
      : accentTone === 'rose'
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';

  return (
    <div
      data-drag-handle="true"
      className="bg-slate-900 text-white h-10 pl-3 pr-0 flex items-center justify-between border-b border-slate-700/90 no-print cursor-grab active:cursor-grabbing select-none shrink-0"
    >
      {/* Left: Folder Icon + Folder Name & Window Title */}
      <div className="flex items-center gap-2.5 min-w-0 pr-3">
        <div
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${folderToneClass}`}
          title={folderTooltip || folderLabel}
        >
          <FolderOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate max-w-[180px]">{folderLabel}</span>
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
          className="w-11 h-full inline-flex items-center justify-center text-slate-300 hover:bg-sky-600/35 hover:text-sky-200 active:bg-sky-600/55 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400"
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
            className="w-11 h-full inline-flex items-center justify-center text-slate-300 hover:bg-emerald-600/35 hover:text-emerald-200 active:bg-emerald-600/55 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-400"
            title={
              modalCtx?.isMaximized
                ? 'Restore to centered 70% × 94% window'
                : 'Maximize to full screen'
            }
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
          className="w-11 h-full inline-flex items-center justify-center text-slate-300 hover:bg-rose-600 hover:text-white active:bg-rose-700 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-300"
          title={closeTitle}
          aria-label={closeAriaLabel}
        >
          <X className="w-4 h-4 stroke-[2.25]" />
        </button>
      </div>
    </div>
  );
};
