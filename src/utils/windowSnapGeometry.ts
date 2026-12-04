export type WindowSnapZone = 'maximize' | 'left' | 'right';

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes centered modal window coordinates and dimensions matching
 * fractional viewport width/height ratios (e.g. 70% width x 94% height).
 */
export function computeCenteredWindowGeometry(
  viewportW: number,
  viewportH: number,
  widthRatio = 0.7,
  heightRatio = 0.94,
  minWidth = 320,
  minHeight = 220,
  maxWidth?: number,
  maxHeight?: number
): WindowRect {
  const safeW = Math.max(320, Math.round(viewportW || 1024));
  const safeH = Math.max(240, Math.round(viewportH || 768));

  const marginX = safeW < 640 ? 8 : 12;
  const marginY = 4;

  const targetW = Math.round(safeW * widthRatio);
  const targetH = Math.round(safeH * heightRatio);

  const clampedMaxW = maxWidth ? Math.min(maxWidth, safeW - marginX) : safeW - marginX;
  const clampedMaxH = maxHeight ? Math.min(maxHeight, safeH - marginY) : safeH - marginY;

  const effMinW = Math.min(minWidth, clampedMaxW);
  const effMinH = Math.min(minHeight, clampedMaxH);

  const width = Math.max(effMinW, Math.min(clampedMaxW, targetW));
  const height = Math.max(effMinH, Math.min(clampedMaxH, targetH));

  const x = Math.max(4, Math.round((safeW - width) / 2));
  const y = Math.max(2, Math.round((safeH - height) / 2));

  return { x, y, width, height };
}

/**
 * Detects whether the pointer is inside a Windows Snap hot zone along the
 * top, left, or right edges of the viewport.
 */
export function detectSnapZone(
  clientX: number,
  clientY: number,
  viewportW: number,
  viewportH: number,
  edgeThreshold = 14
): WindowSnapZone | null {
  if (clientY <= edgeThreshold) {
    return 'maximize';
  }
  if (clientX <= edgeThreshold && clientY > edgeThreshold && clientY < viewportH - edgeThreshold) {
    return 'left';
  }
  if (clientX >= viewportW - edgeThreshold && clientY > edgeThreshold && clientY < viewportH - edgeThreshold) {
    return 'right';
  }
  return null;
}

/**
 * Computes exact snapped pixel bounds for Maximize, Left Half, and Right Half layouts.
 */
export function computeSnappedGeometry(
  zone: WindowSnapZone,
  viewportW: number,
  viewportH: number
): WindowRect {
  const safeW = Math.max(320, Math.round(viewportW || 1024));
  const safeH = Math.max(240, Math.round(viewportH || 768));

  if (zone === 'maximize') {
    return { x: 0, y: 0, width: safeW, height: safeH };
  }
  if (zone === 'left') {
    return { x: 0, y: 0, width: Math.floor(safeW / 2), height: safeH };
  }
  return {
    x: Math.floor(safeW / 2),
    y: 0,
    width: Math.ceil(safeW / 2),
    height: safeH,
  };
}
