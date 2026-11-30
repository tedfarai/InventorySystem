import pexLogoDataUrl from './pex-logo.png?inline';

export const PEX_GREEN_LOGO_PUBLIC_PATH = '/PEX%20Logo.png';
export const PEX_GREEN_LOGO_ASSETS_PATH = '/assets/PEX%20Logo.png';

/**
 * Returns the provided Paramount logo as a PNG data URL for PDF generation.
 */
export function getPexGreenLogoDataUrl(): string {
  return pexLogoDataUrl;
}

