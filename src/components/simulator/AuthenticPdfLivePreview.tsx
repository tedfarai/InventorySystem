import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';

// Configure PDF.js worker using Vite's locally bundled asset URL (no external CDN needed)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface AuthenticPdfLivePreviewProps {
  pdfBytes: Uint8Array | null;
  pdfBlobUrl?: string | null;
  zoomPercent: number;
  title: string;
  accentTone?: 'emerald' | 'blue' | 'amber';
  isGenerating?: boolean;
  generationError?: string | null;
  onPageCountChange?: (pageCount: number) => void;
  onSwitchToVisual?: () => void;
  onDownloadPdf?: () => void;
}

interface RenderedPageSlot {
  pageNumber: number;
  widthCss: number;
  heightCss: number;
}

export const AuthenticPdfLivePreview: React.FC<AuthenticPdfLivePreviewProps> = ({
  pdfBytes,
  zoomPercent,
  title,
  accentTone = 'emerald',
  isGenerating = false,
  generationError = null,
  onPageCountChange,
  onSwitchToVisual,
  onDownloadPdf,
}) => {
  const [pageSlots, setPageSlots] = useState<RenderedPageSlot[]>([]);
  const [isRendering, setIsRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderRevision, setRenderRevision] = useState(0);
  const canvasMapRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const scaleFactor = (Math.max(30, Math.min(200, zoomPercent)) / 100) * (96 / 72);

  // Load PDF document from Uint8Array bytes whenever bytes change
  useEffect(() => {
    let cancelled = false;

    if (!pdfBytes || pdfBytes.byteLength === 0) {
      pdfDocRef.current = null;
      setPageSlots([]);
      onPageCountChange?.(1);
      return;
    }

    setIsRendering(true);
    setRenderError(null);

    const loadTask = pdfjsLib.getDocument({
      data: pdfBytes.slice(),
      useWorkerFetch: false,
    });

    loadTask.promise
      .then(async (pdfDoc) => {
        if (cancelled) {
          await loadTask.destroy();
          return;
        }
        pdfDocRef.current = pdfDoc;
        onPageCountChange?.(pdfDoc.numPages);

        const slots: RenderedPageSlot[] = [];
        for (let p = 1; p <= pdfDoc.numPages; p += 1) {
          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale: scaleFactor });
          slots.push({
            pageNumber: p,
            widthCss: Math.round(vp.width),
            heightCss: Math.round(vp.height),
          });
        }

        if (!cancelled) {
          setPageSlots(slots);
          setRenderRevision((prev) => prev + 1);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          console.error('[AuthenticPdfLivePreview] Failed to parse PDF bytes:', err);
          setRenderError(
            err instanceof Error ? err.message : 'Unable to render compiled PDF preview.'
          );
          setPageSlots([]);
          setIsRendering(false);
        }
      });

    return () => {
      cancelled = true;
      pdfDocRef.current = null;
      void loadTask.destroy();
    };
  }, [pdfBytes]);

  // Recompute CSS dimensions cleanly when zoom changes on already-loaded PDF
  useEffect(() => {
    const pdfDoc = pdfDocRef.current;
    if (!pdfDoc) return;
    let cancelled = false;

    (async () => {
      const slots: RenderedPageSlot[] = [];
      for (let p = 1; p <= pdfDoc.numPages; p += 1) {
        const page = await pdfDoc.getPage(p);
        const vp = page.getViewport({ scale: scaleFactor });
        slots.push({
          pageNumber: p,
          widthCss: Math.round(vp.width),
          heightCss: Math.round(vp.height),
        });
      }
      if (!cancelled) {
        setPageSlots(slots);
        setRenderRevision((prev) => prev + 1);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [scaleFactor]);

  // Paint every page canvas sharply at current zoom & HiDPI scale
  useEffect(() => {
    const pdfDoc = pdfDocRef.current;
    if (!pdfDoc || pageSlots.length === 0) return;

    let cancelled = false;
    const activeTasks: Array<{ cancel: () => void }> = [];
    setIsRendering(true);

    (async () => {
      try {
        const dpr = typeof window !== 'undefined' ? Math.max(1.5, window.devicePixelRatio || 1) : 2;
        for (const slot of pageSlots) {
          if (cancelled) break;
          const canvas = canvasMapRef.current.get(slot.pageNumber);
          if (!canvas) continue;

          const page = await pdfDoc.getPage(slot.pageNumber);
          if (cancelled) break;

          const cssViewport = page.getViewport({ scale: scaleFactor });
          const renderViewport = page.getViewport({ scale: scaleFactor * dpr });

          canvas.width = Math.max(1, Math.floor(renderViewport.width));
          canvas.height = Math.max(1, Math.floor(renderViewport.height));
          canvas.style.width = `${Math.round(cssViewport.width)}px`;
          canvas.style.height = `${Math.round(cssViewport.height)}px`;

          const ctx = canvas.getContext('2d');
          if (!ctx) continue;

          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          const task = page.render({
            canvasContext: ctx,
            canvas,
            viewport: renderViewport,
          });
          activeTasks.push(task);
          await task.promise;
        }
        if (!cancelled) {
          setIsRendering(false);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const name = err instanceof Error ? err.name : '';
          if (name !== 'RenderingCancelledException') {
            console.error('[AuthenticPdfLivePreview] Canvas render error:', err);
            setRenderError(err instanceof Error ? err.message : 'PDF page rendering failed.');
          }
          setIsRendering(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      activeTasks.forEach((task) => {
        try {
          task.cancel();
        } catch {
          // ignore
        }
      });
    };
  }, [pageSlots, renderRevision, scaleFactor]);

  const spinnerColor =
    accentTone === 'blue'
      ? 'text-blue-500'
      : accentTone === 'amber'
      ? 'text-amber-500'
      : 'text-emerald-500';

  if (isGenerating) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[420px] p-10 text-center space-y-3">
        <Loader2 className={`w-8 h-8 ${spinnerColor} animate-spin`} />
        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
          Compiling Authentic PDF Document...
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Attaching organization branding, itemized tables, and verification signatures.
        </p>
      </div>
    );
  }

  if (generationError || renderError || !pdfBytes) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[420px] p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-amber-500" />
        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
          Live PDF Preview could not be displayed
        </p>
        {(generationError || renderError) && (
          <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 max-w-md">
            {generationError || renderError}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {onSwitchToVisual && (
            <button
              type="button"
              onClick={onSwitchToVisual}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
            >
              Switch to Document Voucher View
            </button>
          )}
          {onDownloadPdf && (
            <button
              type="button"
              onClick={onDownloadPdf}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
            >
              Download PDF File
            </button>
          )}
          {renderError && (
            <button
              type="button"
              onClick={() => {
                setRenderError(null);
                setRenderRevision((prev) => prev + 1);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full flex flex-col items-center gap-4 py-4 px-4"
      aria-label={title}
    >
      {pageSlots.map((slot) => (
        <div
          key={slot.pageNumber}
          className="relative bg-white shadow-[0_8px_28px_-6px_rgba(15,23,42,0.28)] ring-1 ring-slate-300/90 dark:ring-slate-700/80 transition-all duration-150"
          style={{
            width: `${slot.widthCss}px`,
            minHeight: `${slot.heightCss}px`,
          }}
        >
          <canvas
            ref={(el) => {
              if (el) {
                canvasMapRef.current.set(slot.pageNumber, el);
              } else {
                canvasMapRef.current.delete(slot.pageNumber);
              }
            }}
            aria-label={`${title} — Page ${slot.pageNumber}`}
            className="block bg-white"
          />
          {pageSlots.length > 1 && (
            <span className="absolute -bottom-5 right-1 text-[10px] font-mono text-slate-500 dark:text-slate-400">
              Page {slot.pageNumber} / {pageSlots.length}
            </span>
          )}
        </div>
      ))}

      {isRendering && pageSlots.length === 0 && (
        <div className="flex items-center gap-2 py-8 text-xs text-slate-600 dark:text-slate-300">
          <Loader2 className={`w-4 h-4 ${spinnerColor} animate-spin`} />
          <span>Rendering pages at {zoomPercent}%...</span>
        </div>
      )}
    </div>
  );
};
