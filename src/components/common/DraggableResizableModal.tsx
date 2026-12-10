import React, {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  createContext,
  useContext,
} from 'react';
import { Maximize2, Minimize2, RotateCcw, Move } from 'lucide-react';
import {
  computeCenteredWindowGeometry,
  computeSnappedGeometry,
  detectSnapZone,
  type WindowSnapZone,
} from '../../utils/windowSnapGeometry';

export type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

interface Position {
  x: number;
  y: number;
}

interface Size {
  width: number;
  height: number;
}

export interface DraggableModalContextValue {
  isMaximized: boolean;
  isMinimized: boolean;
  snapZone: WindowSnapZone | null;
  toggleMaximize: () => void;
  toggleMinimize: () => void;
  applySnapLayout: (layout: WindowSnapZone | 'center') => void;
  resetPositionAndSize: () => void;
  isDragging: boolean;
  isResizing: boolean;
  close: () => void;
}

export const DraggableModalContext = createContext<DraggableModalContextValue | null>(null);

export const useDraggableModal = () => {
  const ctx = useContext(DraggableModalContext);
  return ctx;
};

export interface DraggableResizableModalProps {
  children: React.ReactNode;
  isOpen?: boolean;
  onClose?: () => void;
  className?: string;
  backdropClassName?: string;
  initialWidth?: number;
  initialHeight?: number;
  defaultWidthRatio?: number;
  defaultHeightRatio?: number;
  initialPosition?: { x: number; y: number } | null;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  title?: React.ReactNode;
  minimizedLabel?: string;
  showControls?: boolean;
  closeOnBackdropClick?: boolean;
  closeOnEsc?: boolean;
  zIndex?: string;
  modalId?: string;
  'aria-label'?: string;
  'aria-modal'?: boolean;
  role?: string;
}

export const DraggableResizableModal: React.FC<DraggableResizableModalProps> = ({
  children,
  isOpen = true,
  onClose,
  className = '',
  backdropClassName = '',
  initialWidth,
  initialHeight,
  defaultWidthRatio = 0.7,
  defaultHeightRatio = 0.6,
  initialPosition,
  minWidth = 320,
  minHeight = 180,
  maxWidth,
  maxHeight,
  title,
  minimizedLabel,
  showControls = true,
  closeOnBackdropClick: _closeOnBackdropClick = true,
  closeOnEsc = true,
  zIndex = 'z-50',
  modalId,
  'aria-label': ariaLabel,
  'aria-modal': ariaModal = true,
  role = 'dialog',
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const viewportW = typeof window !== 'undefined' ? window.innerWidth || 1024 : 1024;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight || 768 : 768;

  const [position, setPosition] = useState<Position | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [snapZone, setSnapZone] = useState<WindowSnapZone | null>(null);
  const [previewSnapZone, setPreviewSnapZone] = useState<WindowSnapZone | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [activeDirection, setActiveDirection] = useState<ResizeDirection | null>(null);

  // Pre-maximize saved dimensions
  const savedStateRef = useRef<{ position: Position | null; size: Size | null }>({
    position: null,
    size: null,
  });

  const isInitializedRef = useRef(false);

  const getCenteredDefault = useCallback(() => {
    const curW = typeof window !== 'undefined' ? window.innerWidth || 1024 : 1024;
    const curH = typeof window !== 'undefined' ? window.innerHeight || 768 : 768;
    const base = computeCenteredWindowGeometry(
      curW,
      curH,
      defaultWidthRatio,
      defaultHeightRatio,
      minWidth,
      minHeight,
      maxWidth,
      maxHeight
    );

    const effW = initialWidth ? Math.min(initialWidth, curW - 12) : base.width;
    const effH = initialHeight ? Math.min(initialHeight, curH - 4) : base.height;
    let left = Math.max(4, Math.round((curW - effW) / 2));
    let top = Math.max(2, Math.round((curH - effH) / 2));

    if (initialPosition && typeof initialPosition.x === 'number' && typeof initialPosition.y === 'number') {
      left = Math.max(8, Math.min(initialPosition.x, curW - effW - 8));
      top = Math.max(8, Math.min(initialPosition.y, curH - effH - 8));
    }

    return {
      position: { x: left, y: top },
      size: { width: effW, height: effH },
    };
  }, [
    defaultWidthRatio,
    defaultHeightRatio,
    initialWidth,
    initialHeight,
    initialPosition,
    minWidth,
    minHeight,
    maxWidth,
    maxHeight,
  ]);

  // Reset initialization state whenever modal closes
  useEffect(() => {
    if (!isOpen) {
      isInitializedRef.current = false;
      setIsMaximized(false);
      setIsMinimized(false);
      setSnapZone(null);
      setPreviewSnapZone(null);
      setIsDragging(false);
      setIsResizing(false);
      setActiveDirection(null);
    }
  }, [isOpen]);

  // Measure initial natural geometry on mount or when opening
  useLayoutEffect(() => {
    if (!isOpen) return;
    if (!isInitializedRef.current && modalRef.current) {
      const centered = getCenteredDefault();
      setPosition(centered.position);
      setSize(centered.size);
      savedStateRef.current = centered;
      isInitializedRef.current = true;
    }
  }, [isOpen, getCenteredDefault]);

  // Keep window in bounds if browser window resizes
  useEffect(() => {
    const handleWindowResize = () => {
      if (!position || !size) return;
      const curW = window.innerWidth || 1024;
      const curH = window.innerHeight || 768;

      if (isMaximized) return;
      if (snapZone === 'left' || snapZone === 'right') {
        const snapped = computeSnappedGeometry(snapZone, curW, curH);
        setPosition({ x: snapped.x, y: snapped.y });
        setSize({ width: snapped.width, height: snapped.height });
        return;
      }

      let newX = position.x;
      let newY = position.y;
      let newW = size.width;
      let newH = size.height;

      if (newW > curW - 12) newW = Math.max(minWidth, curW - 12);
      if (newH > curH - 8) newH = Math.max(minHeight, curH - 8);

      if (newX + newW > curW - 4) newX = Math.max(4, curW - newW - 4);
      if (newY + newH > curH - 4) newY = Math.max(2, curH - newH - 4);

      setPosition({ x: newX, y: newY });
      setSize({ width: newW, height: newH });
    };

    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, [position, size, isMaximized, snapZone, minWidth, minHeight]);

  // ESC key listener
  useEffect(() => {
    if (!isOpen || !closeOnEsc || !onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeOnEsc, onClose]);

  // Reset to initial centered layout
  const resetPositionAndSize = useCallback(() => {
    setIsMaximized(false);
    setSnapZone(null);
    setPreviewSnapZone(null);
    const centered = getCenteredDefault();
    setPosition(centered.position);
    setSize(centered.size);
    savedStateRef.current = centered;
    isInitializedRef.current = true;
  }, [getCenteredDefault]);

  const applySnapLayout = useCallback(
    (layout: WindowSnapZone | 'center') => {
      const curW = typeof window !== 'undefined' ? window.innerWidth || 1024 : 1024;
      const curH = typeof window !== 'undefined' ? window.innerHeight || 768 : 768;

      if (layout === 'center') {
        resetPositionAndSize();
        return;
      }
      if (layout === 'maximize') {
        if (!isMaximized && !snapZone && position && size) {
          savedStateRef.current = { position, size };
        }
        setSnapZone('maximize');
        setIsMaximized(true);
        return;
      }

      if (!isMaximized && !snapZone && position && size) {
        savedStateRef.current = { position, size };
      }
      const snapped = computeSnappedGeometry(layout, curW, curH);
      setIsMaximized(false);
      setSnapZone(layout);
      setPosition({ x: snapped.x, y: snapped.y });
      setSize({ width: snapped.width, height: snapped.height });
    },
    [isMaximized, snapZone, position, size, resetPositionAndSize]
  );

  // Toggle Maximize / Restore
  const toggleMaximize = useCallback(() => {
    if (isMaximized) {
      setIsMaximized(false);
      setSnapZone(null);
      if (savedStateRef.current.position && savedStateRef.current.size) {
        setPosition(savedStateRef.current.position);
        setSize(savedStateRef.current.size);
      } else {
        resetPositionAndSize();
      }
    } else {
      if (!snapZone && position && size) {
        savedStateRef.current = { position, size };
      } else if (!savedStateRef.current.size) {
        savedStateRef.current = getCenteredDefault();
      }
      setSnapZone('maximize');
      setIsMaximized(true);
    }
  }, [isMaximized, snapZone, position, size, resetPositionAndSize, getCenteredDefault]);

  const toggleMinimize = useCallback(() => {
    setIsMinimized((minimized) => !minimized);
  }, []);

  // Drag handling refs
  const dragRef = useRef<{
    startX: number;
    startY: number;
    initialPosX: number;
    initialPosY: number;
    modalWidth: number;
    modalHeight: number;
    startedMaximizedOrSnapped: boolean;
    didBreakFree: boolean;
  }>({
    startX: 0,
    startY: 0,
    initialPosX: 0,
    initialPosY: 0,
    modalWidth: 0,
    modalHeight: 0,
    startedMaximizedOrSnapped: false,
    didBreakFree: false,
  });

  // Start Drag (supports dragging directly out of maximized / snapped states like Windows)
  const handlePointerDownHeader = (e: React.PointerEvent) => {
    if (e.button !== 0) return;

    // Check if target is interactive
    const target = e.target as HTMLElement;
    if (
      target.closest(
        'button, input, textarea, select, a, [role="button"], [role="tab"], [data-no-drag="true"]'
      )
    ) {
      return;
    }

    const wasMaxOrSnapped = isMaximized || snapZone === 'left' || snapZone === 'right';
    const curW = typeof window !== 'undefined' ? window.innerWidth || 1024 : 1024;
    const fallbackCentered = getCenteredDefault();
    const restoredSize = savedStateRef.current.size || fallbackCentered.size;

    if (wasMaxOrSnapped) {
      const pointerRatioX = Math.max(0.15, Math.min(0.85, e.clientX / Math.max(1, curW)));
      const anchorX = Math.round(e.clientX - restoredSize.width * pointerRatioX);
      const anchorY = Math.max(4, e.clientY - 18);
      dragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        initialPosX: anchorX,
        initialPosY: anchorY,
        modalWidth: restoredSize.width,
        modalHeight: restoredSize.height,
        startedMaximizedOrSnapped: true,
        didBreakFree: false,
      };
    } else if (!position || !size) {
      if (modalRef.current) {
        const rect = modalRef.current.getBoundingClientRect();
        setPosition({ x: rect.left, y: rect.top });
        setSize({ width: rect.width, height: rect.height });
        dragRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          initialPosX: rect.left,
          initialPosY: rect.top,
          modalWidth: rect.width,
          modalHeight: rect.height,
          startedMaximizedOrSnapped: false,
          didBreakFree: false,
        };
      }
    } else {
      dragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        initialPosX: position.x,
        initialPosY: position.y,
        modalWidth: size.width,
        modalHeight: size.height,
        startedMaximizedOrSnapped: false,
        didBreakFree: false,
      };
    }

    setIsDragging(true);

    let activePreviewZone: WindowSnapZone | null = null;

    const handlePointerMove = (moveEv: PointerEvent) => {
      const dx = moveEv.clientX - dragRef.current.startX;
      const dy = moveEv.clientY - dragRef.current.startY;

      if (dragRef.current.startedMaximizedOrSnapped && !dragRef.current.didBreakFree) {
        if (Math.hypot(dx, dy) < 8) {
          return;
        }
        dragRef.current.didBreakFree = true;
        setIsMaximized(false);
        setSnapZone(null);
        setSize({
          width: dragRef.current.modalWidth,
          height: dragRef.current.modalHeight,
        });
      }

      const curViewportW = window.innerWidth;
      const curViewportH = window.innerHeight;
      const w = dragRef.current.modalWidth;

      // Safe viewport boundary clamps: keep at least 80px visible horizontally, 44px vertically
      const minX = -(w - 80);
      const maxX = curViewportW - 80;
      const minY = 2;
      const maxY = curViewportH - 44;

      const newX = Math.max(minX, Math.min(maxX, dragRef.current.initialPosX + dx));
      const newY = Math.max(minY, Math.min(maxY, dragRef.current.initialPosY + dy));

      setPosition({ x: newX, y: newY });

      const zone = detectSnapZone(moveEv.clientX, moveEv.clientY, curViewportW, curViewportH, 14);
      activePreviewZone = zone;
      setPreviewSnapZone(zone);
    };

    const handlePointerUp = () => {
      setIsDragging(false);
      setPreviewSnapZone(null);

      const curViewportW = window.innerWidth;
      const curViewportH = window.innerHeight;

      if (activePreviewZone === 'maximize') {
        if (!dragRef.current.startedMaximizedOrSnapped) {
          savedStateRef.current = {
            position: {
              x: Math.max(8, dragRef.current.initialPosX),
              y: Math.max(8, dragRef.current.initialPosY),
            },
            size: { width: dragRef.current.modalWidth, height: dragRef.current.modalHeight },
          };
        }
        setSnapZone('maximize');
        setIsMaximized(true);
      } else if (activePreviewZone === 'left' || activePreviewZone === 'right') {
        if (!dragRef.current.startedMaximizedOrSnapped) {
          savedStateRef.current = {
            position: {
              x: Math.max(8, dragRef.current.initialPosX),
              y: Math.max(8, dragRef.current.initialPosY),
            },
            size: { width: dragRef.current.modalWidth, height: dragRef.current.modalHeight },
          };
        }
        const snapped = computeSnappedGeometry(activePreviewZone, curViewportW, curViewportH);
        setIsMaximized(false);
        setSnapZone(activePreviewZone);
        setPosition({ x: snapped.x, y: snapped.y });
        setSize({ width: snapped.width, height: snapped.height });
      }

      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  // Resize handling refs
  const resizeRef = useRef<{
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    startPosX: number;
    startPosY: number;
    direction: ResizeDirection;
  }>({
    startX: 0,
    startY: 0,
    startWidth: 0,
    startHeight: 0,
    startPosX: 0,
    startPosY: 0,
    direction: 'se',
  });

  // Helper to determine active cursor for resizing
  const getResizeCursor = (dir: ResizeDirection | null): string => {
    switch (dir) {
      case 'n':
      case 's':
        return 'cursor-ns-resize';
      case 'e':
      case 'w':
        return 'cursor-ew-resize';
      case 'nw':
      case 'se':
        return 'cursor-nwse-resize';
      case 'ne':
      case 'sw':
        return 'cursor-nesw-resize';
      default:
        return '';
    }
  };

  // Start Resize
  const startResize = (e: React.PointerEvent, direction: ResizeDirection) => {
    if (isMaximized) return;
    e.preventDefault();
    e.stopPropagation();

    let curPos = position;
    let curSize = size;
    if (!curPos || !curSize) {
      if (modalRef.current) {
        const rect = modalRef.current.getBoundingClientRect();
        curPos = { x: rect.left, y: rect.top };
        curSize = { width: rect.width, height: rect.height };
        setPosition(curPos);
        setSize(curSize);
      } else {
        return;
      }
    }

    // Break edge snap cleanly when user manually resizes
    if (snapZone) {
      setSnapZone(null);
    }

    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // safe fallback
    }

    resizeRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startWidth: curSize.width,
      startHeight: curSize.height,
      startPosX: curPos.x,
      startPosY: curPos.y,
      direction,
    };

    setIsResizing(true);
    setActiveDirection(direction);

    const handlePointerMove = (moveEv: PointerEvent) => {
      const dx = moveEv.clientX - resizeRef.current.startX;
      const dy = moveEv.clientY - resizeRef.current.startY;

      const curViewportW = typeof window !== 'undefined' ? window.innerWidth : viewportW;
      const curViewportH = typeof window !== 'undefined' ? window.innerHeight : viewportH;

      const effMinWidth = Math.max(160, Math.min(minWidth, curViewportW - 12));
      const effMinHeight = Math.max(120, Math.min(minHeight, curViewportH - 12));
      const effMaxWidth = maxWidth ? Math.min(maxWidth, curViewportW - 8) : curViewportW - 8;
      const effMaxHeight = maxHeight ? Math.min(maxHeight, curViewportH - 8) : curViewportH - 8;

      let newW = resizeRef.current.startWidth;
      let newH = resizeRef.current.startHeight;
      let newX = resizeRef.current.startPosX;
      let newY = resizeRef.current.startPosY;

      const startRight = resizeRef.current.startPosX + resizeRef.current.startWidth;
      const startBottom = resizeRef.current.startPosY + resizeRef.current.startHeight;

      const dir = resizeRef.current.direction;

      // Horizontal resizing: East ('e') or West ('w')
      if (dir.includes('e')) {
        let proposedW = resizeRef.current.startWidth + dx;
        proposedW = Math.max(effMinWidth, Math.min(effMaxWidth, proposedW));
        if (newX + proposedW > curViewportW - 4) {
          proposedW = Math.max(effMinWidth, curViewportW - 4 - newX);
        }
        newW = proposedW;
      } else if (dir.includes('w')) {
        let proposedW = resizeRef.current.startWidth - dx;
        proposedW = Math.max(effMinWidth, Math.min(effMaxWidth, proposedW));
        let proposedX = startRight - proposedW;
        if (proposedX < 4) {
          proposedX = 4;
          proposedW = Math.min(effMaxWidth, Math.max(effMinWidth, startRight - 4));
        }
        newX = proposedX;
        newW = proposedW;
      }

      // Vertical resizing: South ('s') or North ('n')
      if (dir.includes('s')) {
        let proposedH = resizeRef.current.startHeight + dy;
        proposedH = Math.max(effMinHeight, Math.min(effMaxHeight, proposedH));
        if (newY + proposedH > curViewportH - 4) {
          proposedH = Math.max(effMinHeight, curViewportH - 4 - newY);
        }
        newH = proposedH;
      } else if (dir.includes('n')) {
        let proposedH = resizeRef.current.startHeight - dy;
        proposedH = Math.max(effMinHeight, Math.min(effMaxHeight, proposedH));
        let proposedY = startBottom - proposedH;
        if (proposedY < 4) {
          proposedY = 4;
          proposedH = Math.min(effMaxHeight, Math.max(effMinHeight, startBottom - 4));
        }
        newY = proposedY;
        newH = proposedH;
      }

      setPosition({ x: Math.round(newX), y: Math.round(newY) });
      setSize({ width: Math.round(newW), height: Math.round(newH) });
    };

    const handlePointerUp = (upEv: PointerEvent) => {
      try {
        (e.target as HTMLElement).releasePointerCapture(upEv.pointerId);
      } catch {
        // safe fallback
      }
      setIsResizing(false);
      setActiveDirection(null);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  // Double click header to toggle maximize
  const handleHeaderDoubleClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (
      target.closest(
        'button, input, textarea, select, a, [role="button"], [role="tab"], [data-no-drag="true"], [data-resize-handle="true"]'
      )
    ) {
      return;
    }
    toggleMaximize();
  };

  // Inspect child header clicks for automatic dragging
  const handleWindowPointerDown = (e: React.PointerEvent) => {
    if (isResizing) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-resize-handle="true"], .resize-handle')) {
      return;
    }
    // If target has data-drag-handle or is inside the top header area
    const dragHandle = target.closest('[data-drag-handle="true"], .modal-drag-handle, header');
    const modalRect = modalRef.current?.getBoundingClientRect();
    const isTopBar = modalRect && e.clientY - modalRect.top <= 48;

    if (dragHandle || isTopBar) {
      handlePointerDownHeader(e);
    }
  };

  if (!isOpen) return null;

  const contextValue: DraggableModalContextValue = {
    isMaximized,
    isMinimized,
    snapZone,
    toggleMaximize,
    toggleMinimize,
    applySnapLayout,
    resetPositionAndSize,
    isDragging,
    isResizing,
    close: onClose || (() => {}),
  };

  // Window positioning styles
  const windowStyle: React.CSSProperties = isMaximized
    ? {
        position: 'fixed',
        left: 0,
        top: 0,
        width: '100vw',
        height: '100vh',
        maxWidth: '100vw',
        maxHeight: '100vh',
        margin: 0,
        zIndex: 60,
      }
    : position && size
    ? {
        position: 'fixed',
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${size.width}px`,
        height: `${size.height}px`,
        maxWidth: maxWidth ? `${maxWidth}px` : '100vw',
        maxHeight: maxHeight ? `${maxHeight}px` : '100vh',
        margin: 0,
      }
    : {};

  const snapGhostStyle: React.CSSProperties | null = previewSnapZone
    ? (() => {
        const curW = typeof window !== 'undefined' ? window.innerWidth : viewportW;
        const curH = typeof window !== 'undefined' ? window.innerHeight : viewportH;
        const rect = computeSnappedGeometry(previewSnapZone, curW, curH);
        return {
          position: 'fixed',
          left: `${rect.x + 6}px`,
          top: `${rect.y + 6}px`,
          width: `${Math.max(0, rect.width - 12)}px`,
          height: `${Math.max(0, rect.height - 12)}px`,
        };
      })()
    : null;

  return (
    <DraggableModalContext.Provider value={contextValue}>
      {isMinimized && (
        <button
          type="button"
          onClick={toggleMinimize}
          className={`fixed bottom-12 left-4 ${zIndex} pointer-events-auto inline-flex items-center gap-2 rounded-lg border border-slate-600 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-2xl hover:bg-slate-800 hover:border-emerald-500/60 transition-colors cursor-pointer`}
          aria-label={`Restore ${minimizedLabel || (typeof title === 'string' ? title : 'window')}`}
        >
          <Maximize2 className="h-3.5 w-3.5 text-emerald-400" />
          <span className="max-w-[260px] truncate">{minimizedLabel || title || 'Restore Document Viewer'}</span>
        </button>
      )}
      <div
        id={modalId ? `${modalId}-backdrop` : undefined}
        className={`${isMinimized ? 'hidden' : ''} fixed inset-0 bg-slate-950/35 flex items-center justify-center p-2 sm:p-4 ${zIndex} ${
          isResizing
            ? `${getResizeCursor(activeDirection)} pointer-events-auto select-none`
            : isDragging
            ? 'cursor-grabbing pointer-events-auto select-none'
            : 'pointer-events-none'
        } ${backdropClassName}`}
        role="presentation"
      >
        {/* Windows Snap Target Ghost Overlay */}
        {isDragging && snapGhostStyle && (
          <div
            aria-hidden="true"
            style={snapGhostStyle}
            className="pointer-events-none z-30 rounded-xl border-2 border-emerald-400/80 bg-emerald-500/15 shadow-2xl backdrop-blur-[1px] transition-all duration-100"
          />
        )}

        <div
          ref={modalRef}
          id={modalId}
          role={role}
          aria-modal={ariaModal}
          aria-label={typeof ariaLabel === 'string' ? ariaLabel : undefined}
          style={windowStyle}
          onPointerDown={handleWindowPointerDown}
          onDoubleClick={handleHeaderDoubleClick}
          className={`relative flex flex-col transition-shadow pointer-events-auto ${
            isDragging ? 'shadow-2xl ring-2 ring-emerald-500/40 cursor-grabbing' : ''
          } ${isResizing ? 'shadow-2xl ring-1 ring-emerald-500/30' : ''} ${
            isMaximized || snapZone === 'left' || snapZone === 'right' ? '!rounded-none' : ''
          } ${className}`}
        >
          {/* Subtle Top Window Control Pill (if enabled & not explicitly hidden) */}
          {showControls && (
            <div className="absolute top-2.5 right-11 z-30 flex items-center space-x-1 no-print bg-slate-950/40 backdrop-blur-md px-1.5 py-0.5 rounded-lg border border-white/10 text-slate-300">
              <span
                className="hidden sm:inline-flex items-center text-[10px] font-mono text-slate-400 px-1 select-none cursor-grab"
                title="Drag top header to move window"
              >
                <Move className="w-3 h-3 mr-0.5 text-slate-400" />
                Drag
              </span>
              <button
                type="button"
                onClick={resetPositionAndSize}
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title="Reset position and size to center"
                aria-label="Reset window size and position"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={toggleMaximize}
                className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title={isMaximized ? 'Restore window size' : 'Maximize window'}
                aria-label={isMaximized ? 'Restore window size' : 'Maximize window'}
              >
                {isMaximized ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
            </div>
          )}

          {/* Modal Content */}
          <div className="flex-1 flex flex-col min-h-0 w-full overflow-hidden">
            {children}
          </div>

          {/* 8-Directional Perimeter Mouse Resize Handles (Disabled when Maximized) */}
          {!isMaximized && (
            <>
              {/* North Edge (Top) */}
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize(e, 'n')}
                className="absolute top-0 left-3 right-3 h-2 cursor-ns-resize z-50 touch-none group flex items-start justify-center"
                title="Drag to resize vertically from top"
                aria-label="Resize window vertically from top"
              >
                <div className="w-16 h-0.5 rounded-full bg-slate-400/0 group-hover:bg-emerald-500/70 group-active:bg-emerald-500 transition-colors mt-0.5" />
              </div>

              {/* South Edge (Bottom) */}
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize(e, 's')}
                className="absolute bottom-0 left-3 right-3 h-2 cursor-ns-resize z-50 touch-none group flex items-end justify-center"
                title="Drag to resize vertically from bottom"
                aria-label="Resize window vertically from bottom"
              >
                <div className="w-16 h-0.5 rounded-full bg-slate-400/0 group-hover:bg-emerald-500/70 group-active:bg-emerald-500 transition-colors mb-0.5" />
              </div>

              {/* East Edge (Right) */}
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize(e, 'e')}
                className="absolute top-3 bottom-3 right-0 w-2 cursor-ew-resize z-50 touch-none group flex items-center justify-end"
                title="Drag to resize horizontally from right"
                aria-label="Resize window horizontally from right"
              >
                <div className="h-16 w-0.5 rounded-full bg-slate-400/0 group-hover:bg-emerald-500/70 group-active:bg-emerald-500 transition-colors mr-0.5" />
              </div>

              {/* West Edge (Left) */}
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize(e, 'w')}
                className="absolute top-3 bottom-3 left-0 w-2 cursor-ew-resize z-50 touch-none group flex items-center justify-start"
                title="Drag to resize horizontally from left"
                aria-label="Resize window horizontally from left"
              >
                <div className="h-16 w-0.5 rounded-full bg-slate-400/0 group-hover:bg-emerald-500/70 group-active:bg-emerald-500 transition-colors ml-0.5" />
              </div>

              {/* North-West Corner */}
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize(e, 'nw')}
                className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize z-50 touch-none rounded-tl-xl hover:bg-emerald-500/30 active:bg-emerald-500/50 transition-colors"
                title="Drag to resize diagonally"
                aria-label="Resize window diagonally from top left"
              />

              {/* North-East Corner */}
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize(e, 'ne')}
                className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize z-50 touch-none rounded-tr-xl hover:bg-emerald-500/30 active:bg-emerald-500/50 transition-colors"
                title="Drag to resize diagonally"
                aria-label="Resize window diagonally from top right"
              />

              {/* South-West Corner */}
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize(e, 'sw')}
                className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize z-50 touch-none rounded-bl-xl hover:bg-emerald-500/30 active:bg-emerald-500/50 transition-colors"
                title="Drag to resize diagonally"
                aria-label="Resize window diagonally from bottom left"
              />

              {/* South-East Corner (Tactile 6-Dot Resize Grip) */}
              <div
                data-resize-handle="true"
                onPointerDown={(e) => startResize(e, 'se')}
                className="absolute bottom-0 right-0 w-5 h-5 cursor-nwse-resize z-50 touch-none flex items-end justify-end p-1 select-none text-slate-400 dark:text-slate-500 hover:text-emerald-500 active:text-emerald-600 transition-colors group"
                title="Click and drag to resize window"
                aria-label="Resize window diagonally from bottom right"
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 11 11"
                  className="fill-current pointer-events-none drop-shadow-xs"
                >
                  <circle cx="9" cy="9" r="1.1" />
                  <circle cx="5.5" cy="9" r="1.1" />
                  <circle cx="9" cy="5.5" r="1.1" />
                  <circle cx="2" cy="9" r="1.1" />
                  <circle cx="5.5" cy="5.5" r="1.1" />
                  <circle cx="9" cy="2" r="1.1" />
                </svg>
              </div>
            </>
          )}
        </div>
      </div>
    </DraggableModalContext.Provider>
  );
};
