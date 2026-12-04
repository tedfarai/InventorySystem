import type { AdminUser } from '../types';

export const DEFAULT_PDF_PREVIEW_ZOOM = 60;
export const MIN_PDF_PREVIEW_ZOOM = 30;
export const MAX_PDF_PREVIEW_ZOOM = 200;
export const PDF_ZOOM_STEP = 10;

export const PDF_A4_SIGNATURE_Y = 247;
export const PDF_A4_MAX_ITEM_Y = 234;

export function isSuperiorAdminUser(user?: AdminUser | null): boolean {
  return String(user?.IssuerID || '').trim().toUpperCase() === 'ADM001';
}

export function clampPdfZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return DEFAULT_PDF_PREVIEW_ZOOM;
  return Math.max(MIN_PDF_PREVIEW_ZOOM, Math.min(MAX_PDF_PREVIEW_ZOOM, Math.round(zoom)));
}

export function extractLeafFolderName(rawPath?: string): string {
  const cleaned = String(rawPath || '').replace(/[\\/]+$/, '');
  if (!cleaned) return '';
  const segments = cleaned.split(/[\\/]+/).filter(Boolean);
  return segments.length > 0 ? segments[segments.length - 1] : '';
}

export interface FolderDisplayInfo {
  folderLabel: string;
  fullPathTooltip?: string;
}

/**
 * Returns the folder label for the Authentic PDF Viewer title bar.
 * Full filesystem / Master Directory paths are strictly gated to ADM001.
 */
export function getViewerFolderDisplay(
  docType: 'ISSUE' | 'DELIVERY' | 'ADJUSTMENT',
  rawFolderPath: string | undefined,
  rawFullSavedPath: string | undefined,
  isSuperiorAdmin: boolean
): FolderDisplayInfo {
  const safeDefaultLabel =
    docType === 'DELIVERY'
      ? 'Received Vouchers'
      : docType === 'ADJUSTMENT'
      ? 'Stock Adjustments'
      : 'Issued Vouchers';

  if (!isSuperiorAdmin) {
    return {
      folderLabel: safeDefaultLabel,
    };
  }

  const leaf = extractLeafFolderName(rawFolderPath);
  return {
    folderLabel: leaf || rawFolderPath || safeDefaultLabel,
    fullPathTooltip: rawFullSavedPath || rawFolderPath,
  };
}
