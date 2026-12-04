import { getPexGreenLogoDataUrl } from '../components/brand/brandLogoData';
import type { DisplayableDocument } from '../components/simulator/DocumentViewerModal';
import {
  buildVoucherPdf as buildVoucherPdfCore,
  generateVoucherPdfFile as generateVoucherPdfFileCore,
  type BuildVoucherPdfOptions,
} from './voucherPdfCore';

export {
  openPdfInNewTab,
  printPdfFromUrl,
} from './voucherPdfCore';
export type {
  BuildVoucherPdfOptions,
  OpenPdfTabResult,
  PrintPdfOptions,
  VoucherPdfFile,
} from './voucherPdfCore';

export function buildVoucherPdf(
  document: DisplayableDocument,
  options?: Omit<BuildVoucherPdfOptions, 'logoData'>
) {
  return buildVoucherPdfCore(document, {
    logoData: getPexGreenLogoDataUrl(),
    includeDirectoryLocations: Boolean(options?.includeDirectoryLocations),
  });
}

export function generateVoucherPdfFile(
  document: DisplayableDocument,
  options?: Omit<BuildVoucherPdfOptions, 'logoData'>
) {
  return generateVoucherPdfFileCore(document, {
    logoData: getPexGreenLogoDataUrl(),
    includeDirectoryLocations: Boolean(options?.includeDirectoryLocations),
  });
}
