import React, { useLayoutEffect, useRef, useState } from 'react';

interface ScaledA4DocumentFrameProps {
  zoomPercent: number;
  isPrintFriendly?: boolean;
  children: React.ReactNode;
}

const A4_WIDTH_PX = 794; // 210mm @ 96dpi
const A4_MIN_HEIGHT_PX = 1123; // 297mm @ 96dpi

/**
 * Renders the HTML Document Voucher View on an authentic A4 portrait sheet
 * centered on screen and scaled smoothly (default 60%), with bottom-pinned signatures
 * regardless of item row count.
 */
export const ScaledA4DocumentFrame: React.FC<ScaledA4DocumentFrameProps> = ({
  zoomPercent,
  isPrintFriendly = false,
  children,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [measuredHeight, setMeasuredHeight] = useState(A4_MIN_HEIGHT_PX);
  const scale = Math.max(0.3, Math.min(2, zoomPercent / 100));

  useLayoutEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const updateHeight = () => {
      setMeasuredHeight(Math.max(A4_MIN_HEIGHT_PX, Math.ceil(el.scrollHeight)));
    };
    updateHeight();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => updateHeight());
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [children]);

  return (
    <div className="py-2 flex justify-center w-full">
      <div
        className="stationery-sheet-scale-box relative shrink-0 transition-[width,height] duration-150"
        style={{
          width: `${Math.round(A4_WIDTH_PX * scale)}px`,
          height: `${Math.round(measuredHeight * scale)}px`,
        }}
      >
        <div
          ref={sheetRef}
          style={{
            width: `${A4_WIDTH_PX}px`,
            minHeight: `${A4_MIN_HEIGHT_PX}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
          className={`stationery-sheet bg-white text-slate-900 p-8 shadow-[0_8px_28px_-6px_rgba(15,23,42,0.28)] border-2 border-slate-900 flex flex-col justify-between font-sans ${
            isPrintFriendly ? 'ring-4 ring-amber-400/60 print:ring-0' : ''
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
