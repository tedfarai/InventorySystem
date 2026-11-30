import { getPexGreenLogoDataUrl } from '../components/brand/brandLogoData';
import type { DisplayableDocument } from '../components/simulator/DocumentViewerModal';
import {
  buildVoucherPdf as buildVoucherPdfCore,
  generateVoucherPdfFile as generateVoucherPdfFileCore,
} from './voucherPdfCore';

export {
  openPdfInNewTab,
  printPdfFromUrl,
} from './voucherPdfCore';
export type {
  OpenPdfTabResult,
  PrintPdfOptions,
  VoucherPdfFile,
} from './voucherPdfCore';

export function buildVoucherPdf(document: DisplayableDocument) {
  return buildVoucherPdfCore(document, getPexGreenLogoDataUrl());
}

export function generateVoucherPdfFile(document: DisplayableDocument) {
  return generateVoucherPdfFileCore(document, getPexGreenLogoDataUrl());
}
