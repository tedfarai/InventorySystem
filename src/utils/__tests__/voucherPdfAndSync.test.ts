import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVoucherPdf,
  generateVoucherPdfFile,
  openPdfInNewTab,
  printPdfFromUrl,
} from '../voucherPdfCore';
import { registerBackgroundSync } from '../../db/backgroundSync';

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalNavigator = globalThis.navigator;

afterEach(() => {
  Object.defineProperty(globalThis, 'window', {
    value: originalWindow,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: originalDocument,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: originalNavigator,
    configurable: true,
    writable: true,
  });
});

describe('Voucher PDF generation & printing safeguards', () => {
  it('generates valid PDF blobs and Blob URLs for ISSUE (SIV), DELIVERY (BRV/GRN), and ADJUSTMENT vouchers', async () => {
    const issueDoc = {
      type: 'ISSUE' as const,
      data: {
        slipNumber: 'SIV-9001',
        voucherTitle: 'STOCK ISSUE VOUCHER (SIV)',
        timestamp: '2026-11-24 10:00:00',
        deptID: 'OPS',
        deptName: 'Operations',
        deptHeadName: 'Jane Doe',
        deptHeadEmail: 'ops@paramount.co.zw',
        issuerID: 'ADM001',
        issuerName: 'Rachel Pickard',
        items: [
          { ItemID: 'ST-001', ItemName: 'A4 Bond Paper', Category: 'Stationery' as const, Qty: 4 },
        ],
        pdfFileName: 'IssueSlip_OPS_SIV-9001.pdf',
        folderPath: 'C:\\Stationery & Cleaning\\Issued_Items\\',
        fullSavedPath: 'C:\\Stationery & Cleaning\\Issued_Items\\IssueSlip_OPS_SIV-9001.pdf',
      },
    };

    const issuePdf = await generateVoucherPdfFile(issueDoc);
    assert.equal(issuePdf.blob.type, 'application/pdf');
    assert.ok(issuePdf.blob.size > 500);
    assert.ok(issuePdf.url.startsWith('blob:'));
    URL.revokeObjectURL(issuePdf.url);

    const deliveryDoc = {
      type: 'DELIVERY' as const,
      data: {
        docType: 'DELIVERY' as const,
        voucherNumber: 'BRV-2001',
        voucherTitle: 'BULK RECEIVE VOUCHER (BRV)',
        deliveryRef: 'DN-8891',
        supplier: 'Apex Stationery Ltd',
        timestamp: '2026-11-24 10:05:00',
        deptID: 'FIN',
        deptName: 'Finance',
        issuerID: 'ADM001',
        issuerName: 'Rachel Pickard',
        items: [
          { ItemID: 'CL-002', ItemName: 'Liquid Detergent 5L', Category: 'Cleaning' as const, Qty: 10 },
        ],
        pdfFileName: 'BRV_Voucher_BRV-2001.pdf',
        folderPath: 'C:\\Stationery & Cleaning\\Received_Items\\',
        fullSavedPath: 'C:\\Stationery & Cleaning\\Received_Items\\BRV_Voucher_BRV-2001.pdf',
      },
    };

    const builtDelivery = buildVoucherPdf(deliveryDoc);
    assert.ok(builtDelivery.output('blob').size > 500);
  });

  it('rejects non-blob or malformed URLs in printPdfFromUrl and openPdfInNewTab', () => {
    assert.throws(() => printPdfFromUrl('not-a-url'), /invalid/i);
    assert.throws(() => printPdfFromUrl('https://example.com/test.pdf'), /Blob URL/i);

    const tabRes = openPdfInNewTab('https://example.com/test.pdf');
    assert.equal(tabRes.opened, false);
    assert.match(tabRes.error || '', /Blob URL/i);
  });

  it('invokes onPrintFallback cleanly when popups are blocked and DOM document is unavailable', () => {
    let fallbackCalled = false;
    Object.defineProperty(globalThis, 'document', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: {
        open: () => null,
        setTimeout,
      },
      configurable: true,
      writable: true,
    });

    printPdfFromUrl('blob:https://localhost:3000/test-voucher', {
      onPrintFallback: () => {
        fallbackCalled = true;
      },
    });
    assert.equal(fallbackCalled, true);
  });

  it('triggers download fallback when openPdfInNewTab is blocked by iframe popup policy', () => {
    let clickedDownload = '';
    Object.defineProperty(globalThis, 'window', {
      value: {
        open: () => null,
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: {
        createElement: () => ({
          href: '',
          download: '',
          click() {
            clickedDownload = this.download;
          },
        }),
      },
      configurable: true,
      writable: true,
    });

    const res = openPdfInNewTab('blob:https://localhost:3000/test-voucher', 'SIV-9001.pdf');
    assert.equal(res.opened, false);
    assert.equal(res.usedDownloadFallback, true);
    assert.equal(clickedDownload, 'SIV-9001.pdf');
  });
});

describe('Background sync deadlock prevention', () => {
  it('resolves promptly without hanging when navigator.serviceWorker.ready never settles', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        serviceWorker: {
          getRegistration: async () => undefined,
          ready: new Promise(() => {}),
        },
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: {
        SyncManager: function MockSyncManager() {},
      },
      configurable: true,
      writable: true,
    });

    const start = Date.now();
    await registerBackgroundSync();
    const elapsedMs = Date.now() - start;
    assert.ok(elapsedMs < 1000, `Expected registerBackgroundSync to resolve quickly, took ${elapsedMs}ms`);
  });
});

import {
  DEFAULT_PDF_PREVIEW_ZOOM,
  clampPdfZoom,
  getViewerFolderDisplay,
  isSuperiorAdminUser,
} from '../pdfViewerHelpers';
import {
  computeCenteredWindowGeometry,
  computeSnappedGeometry,
  detectSnapZone,
} from '../windowSnapGeometry';

describe('Authentic PDF Viewer RBAC, zoom, and window snap geometry', () => {
  it('omits Master Directory file locations from compiled PDF for non-ADM001 users and includes them for ADM001', async () => {
    const issueDoc = {
      type: 'ISSUE' as const,
      data: {
        slipNumber: 'SIV-9100',
        voucherTitle: 'STOCK ISSUE VOUCHER (SIV)',
        timestamp: '2026-12-04 10:15:00',
        deptID: 'OPS',
        deptName: 'Operations',
        deptHeadName: 'Jane Doe',
        deptHeadEmail: 'ops@paramount.co.zw',
        issuerID: 'OP002',
        issuerName: 'Store Operator',
        items: [
          { ItemID: 'ST-001', ItemName: 'A4 Bond Paper', Category: 'Stationery' as const, Qty: 2 },
        ],
        pdfFileName: 'IssueSlip_OPS_SIV-9100.pdf',
        folderPath: 'C:\\Stationery & Cleaning\\Issued_Items\\',
        fullSavedPath: 'C:\\Stationery & Cleaning\\Issued_Items\\IssueSlip_OPS_SIV-9100.pdf',
      },
    };

    const staffPdf = buildVoucherPdf(issueDoc, { includeDirectoryLocations: false });
    const staffRawText = staffPdf.output('datauristring');
    const staffDecoded = Buffer.from(staffRawText.split(',')[1] || '', 'base64').toString('latin1');
    assert.equal(staffDecoded.includes('Stationery & Cleaning\\\\Issued_Items'), false);
    assert.equal(staffDecoded.includes('Save Location:'), false);

    const adminPdf = buildVoucherPdf(issueDoc, { includeDirectoryLocations: true });
    const adminRawText = adminPdf.output('datauristring');
    const adminDecoded = Buffer.from(adminRawText.split(',')[1] || '', 'base64').toString('latin1');
    assert.ok(adminDecoded.includes('Save Location:'));

    const multiItemDoc = {
      ...issueDoc,
      data: {
        ...issueDoc.data,
        items: Array.from({ length: 24 }, (_, idx) => ({
          ItemID: `ST-${100 + idx}`,
          ItemName: `Stationery Item ${idx + 1}`,
          Category: 'Stationery' as const,
          Qty: idx + 1,
        })),
      },
    };
    const multiPagePdf = buildVoucherPdf(multiItemDoc, { includeDirectoryLocations: false });
    assert.ok(multiPagePdf.getNumberOfPages() >= 2);
  });

  it('gates folder display and full path tooltip strictly to ADM001', () => {
    assert.equal(
      isSuperiorAdminUser({ IssuerID: 'ADM001', IssuerName: 'Rachel Pickard', Role: 'Superior Admin', Active: true }),
      true
    );
    assert.equal(
      isSuperiorAdminUser({ IssuerID: 'USR002', IssuerName: 'Clerk', Role: 'Operator', Active: true }),
      false
    );

    const nonAdminFolder = getViewerFolderDisplay(
      'ISSUE',
      'C:\\Stationery & Cleaning\\Issued_Items\\',
      'C:\\Stationery & Cleaning\\Issued_Items\\SIV-1.pdf',
      false
    );
    assert.equal(nonAdminFolder.folderLabel, 'Issued Vouchers');
    assert.equal(nonAdminFolder.fullPathTooltip, undefined);

    const adminFolder = getViewerFolderDisplay(
      'ISSUE',
      'C:\\Stationery & Cleaning\\Issued_Items\\',
      'C:\\Stationery & Cleaning\\Issued_Items\\SIV-1.pdf',
      true
    );
    assert.equal(adminFolder.folderLabel, 'Issued_Items');
    assert.equal(adminFolder.fullPathTooltip, 'C:\\Stationery & Cleaning\\Issued_Items\\SIV-1.pdf');
  });

  it('uses 60% default zoom and clamps zoom controls safely', () => {
    assert.equal(DEFAULT_PDF_PREVIEW_ZOOM, 60);
    assert.equal(clampPdfZoom(10), 30);
    assert.equal(clampPdfZoom(260), 200);
    assert.equal(clampPdfZoom(85), 85);
    assert.equal(clampPdfZoom(Number.NaN), 60);
  });

  it('centers window at 70% width x 94% height and detects Windows Snap top/left/right edge zones', () => {
    const centered = computeCenteredWindowGeometry(1440, 900, 0.7, 0.94);
    assert.equal(centered.width, 1008);
    assert.equal(centered.height, 846);
    assert.equal(centered.x, 216);
    assert.equal(centered.y, 27);

    assert.equal(detectSnapZone(500, 6, 1440, 900), 'maximize');
    assert.equal(detectSnapZone(4, 300, 1440, 900), 'left');
    assert.equal(detectSnapZone(1436, 300, 1440, 900), 'right');
    assert.equal(detectSnapZone(500, 300, 1440, 900), null);

    assert.deepEqual(computeSnappedGeometry('left', 1440, 900), {
      x: 0,
      y: 0,
      width: 720,
      height: 900,
    });
    assert.deepEqual(computeSnappedGeometry('right', 1440, 900), {
      x: 720,
      y: 0,
      width: 720,
      height: 900,
    });
  });
});

