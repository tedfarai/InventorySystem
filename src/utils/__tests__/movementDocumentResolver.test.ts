import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countSlipItemsForMovementLog,
  getRelatedLogsForMovementSlip,
  resolveMovementDocumentFromLog,
} from '../movementDocumentResolver';
import type {
  AdjustmentDocument,
  IssuedDocument,
  MovementLogEntry,
  ReceivedDocument,
  StockItem,
} from '../../types';

const sampleStock: StockItem[] = [
  {
    ItemID: 'ST-001',
    ItemName: 'A4 Photocopy Paper (Ream)',
    Category: 'Stationery',
    Qty: 40,
    ReorderLevel: 10,
    Unit: 'Reams',
    UnitPrice: 5,
    Currency: 'USD',
  },
  {
    ItemID: 'ST-002',
    ItemName: 'Blue Ballpoint Pens (Box)',
    Category: 'Stationery',
    Qty: 25,
    ReorderLevel: 5,
    Unit: 'Boxes',
    UnitPrice: 3,
    Currency: 'USD',
  },
  {
    ItemID: 'CL-101',
    ItemName: 'Surface Disinfectant 5L',
    Category: 'Cleaning',
    Qty: 12,
    ReorderLevel: 4,
    Unit: 'Bottles',
    UnitPrice: 12,
    Currency: 'USD',
  },
];

test('reconstructs complete multi-item ISSUE slip when clicking a single SKU history entry without stored IssuedDocument', () => {
  const logs: MovementLogEntry[] = [
    {
      id: 'LOG-1',
      Timestamp: '2026-10-01 09:00:00',
      Type: 'ISSUE',
      ItemID: 'ST-001',
      ItemName: 'A4 Photocopy Paper (Ream)',
      Qty: 3,
      DeptID: 'DEPT-102',
      DeptName: 'Finance & Accounting',
      DeptHead: 'Robert Vance',
      DeptEmail: 'finance@paramount.co.zw',
      IssuerID: 'ADM001',
      IssuerName: 'Rachel Pickard',
      DocumentRef: 'SIV-500123',
      IssueSlipFileName: 'C:\\Paramount\\Issued_Items\\SIV_DEPT102.pdf',
      Status: 'Emailed',
    },
    {
      id: 'LOG-2',
      Timestamp: '2026-10-01 09:00:00',
      Type: 'ISSUE',
      ItemID: 'ST-002',
      ItemName: 'Blue Ballpoint Pens (Box)',
      Qty: 2,
      DeptID: 'DEPT-102',
      DeptName: 'Finance & Accounting',
      DeptHead: 'Robert Vance',
      DeptEmail: 'finance@paramount.co.zw',
      IssuerID: 'ADM001',
      IssuerName: 'Rachel Pickard',
      DocumentRef: 'SIV-500123',
      IssueSlipFileName: 'C:\\Paramount\\Issued_Items\\SIV_DEPT102.pdf',
      Status: 'Emailed',
    },
    {
      id: 'LOG-3',
      Timestamp: '2026-10-01 09:00:00',
      Type: 'ISSUE',
      ItemID: 'CL-101',
      ItemName: 'Surface Disinfectant 5L',
      Qty: 1,
      DeptID: 'DEPT-102',
      DeptName: 'Finance & Accounting',
      DeptHead: 'Robert Vance',
      DeptEmail: 'finance@paramount.co.zw',
      IssuerID: 'ADM001',
      IssuerName: 'Rachel Pickard',
      DocumentRef: 'SIV-999999',
      Status: 'Emailed',
    },
  ];

  const doc = resolveMovementDocumentFromLog({
    log: logs[0],
    movementLogs: logs,
    stockItems: sampleStock,
  });

  assert.equal(doc.type, 'ISSUE');
  const issueDoc = doc.data as IssuedDocument;
  assert.equal(issueDoc.slipNumber, 'SIV-500123');
  assert.equal(issueDoc.items.length, 2);
  assert.deepEqual(
    issueDoc.items.map((i) => i.ItemID),
    ['ST-001', 'ST-002']
  );
  assert.equal(
    countSlipItemsForMovementLog({ log: logs[0], movementLogs: logs }),
    2
  );
});

test('reconstructs complete multi-item DELIVERY voucher and preserves stored BRV metadata', () => {
  const logs: MovementLogEntry[] = [
    {
      id: 'LOG-D1',
      Timestamp: '2026-10-02 10:15:00',
      Type: 'DELIVERY',
      ItemID: 'ST-001',
      ItemName: 'A4 Photocopy Paper (Ream)',
      Qty: 15,
      DeptID: 'DEPT-101',
      DeptName: 'Human Resources',
      DeptHead: 'Elena Rostova',
      DeptEmail: 'hr@paramount.co.zw',
      IssuerID: 'ADM001',
      IssuerName: 'Rachel Pickard',
      DocumentRef: 'BRV-777001',
      Status: 'Completed',
    },
    {
      id: 'LOG-D2',
      Timestamp: '2026-10-02 10:15:00',
      Type: 'DELIVERY',
      ItemID: 'CL-101',
      ItemName: 'Surface Disinfectant 5L',
      Qty: 6,
      DeptID: 'DEPT-101',
      DeptName: 'Human Resources',
      DeptHead: 'Elena Rostova',
      DeptEmail: 'hr@paramount.co.zw',
      IssuerID: 'ADM001',
      IssuerName: 'Rachel Pickard',
      DocumentRef: 'BRV-777001',
      Status: 'Completed',
    },
  ];

  const storedPartial: ReceivedDocument = {
    docType: 'DELIVERY',
    voucherTitle: 'BULK RECEIVE VOUCHER (BRV)',
    voucherNumber: 'BRV-777001',
    timestamp: '2026-10-02 10:15:00',
    deliveryRef: 'BRV-777001',
    deptID: 'DEPT-101',
    deptName: 'Human Resources',
    issuerID: 'ADM001',
    issuerName: 'Rachel Pickard',
    items: [
      {
        ItemID: 'ST-001',
        ItemName: 'A4 Photocopy Paper (Ream)',
        Category: 'Stationery',
        Qty: 15,
        Unit: 'Reams',
      },
    ],
    pdfFileName: 'BRV_777001.pdf',
    folderPath: 'C:\\Paramount\\Received_Items\\',
    fullSavedPath: 'C:\\Paramount\\Received_Items\\BRV_777001.pdf',
  };

  const doc = resolveMovementDocumentFromLog({
    log: logs[1],
    movementLogs: logs,
    stockItems: sampleStock,
    receivedDocs: [storedPartial],
  });

  assert.equal(doc.type, 'DELIVERY');
  const recDoc = doc.data as ReceivedDocument;
  assert.equal(recDoc.voucherTitle, 'BULK RECEIVE VOUCHER (BRV)');
  assert.equal(recDoc.items.length, 2);
  assert.deepEqual(
    recDoc.items.map((i) => i.ItemID),
    ['ST-001', 'CL-101']
  );
  assert.equal(
    countSlipItemsForMovementLog({
      log: logs[1],
      movementLogs: logs,
      receivedDocs: [storedPartial],
    }),
    2
  );
});

test('reconstructs multi-item ADJUSTMENT slip including all adjusted SKUs and recorded balances', () => {
  const logs: MovementLogEntry[] = [
    {
      id: 'LOG-A1',
      Timestamp: '2026-10-03 14:20:00',
      Type: 'ADJUSTMENT',
      ItemID: 'ST-001',
      ItemName: 'A4 Photocopy Paper (Ream)',
      Qty: -3,
      PreviousQty: 43,
      NewQty: 40,
      DeptID: 'N/A',
      DeptName: 'Batch Adjustment [REQ-1]',
      DeptHead: 'N/A',
      DeptEmail: 'N/A',
      IssuerID: 'ADM001',
      IssuerName: 'Rachel Pickard',
      DocumentRef: 'ADJ-AUTH-881100',
      DiscrepancyReason: 'DAMAGED_STOCK',
      DiscrepancyNotes: 'Water damage in storage bay',
      Status: 'Adjusted',
    },
    {
      id: 'LOG-A2',
      Timestamp: '2026-10-03 14:20:00',
      Type: 'ADJUSTMENT',
      ItemID: 'CL-101',
      ItemName: 'Surface Disinfectant 5L',
      Qty: 2,
      PreviousQty: 10,
      NewQty: 12,
      DeptID: 'N/A',
      DeptName: 'Batch Adjustment [REQ-1]',
      DeptHead: 'N/A',
      DeptEmail: 'N/A',
      IssuerID: 'ADM001',
      IssuerName: 'Rachel Pickard',
      DocumentRef: 'ADJ-AUTH-881100',
      DiscrepancyReason: 'FOUND_STOCK',
      DiscrepancyNotes: 'Unopened carton located',
      Status: 'Adjusted',
    },
  ];

  const doc = resolveMovementDocumentFromLog({
    log: logs[0],
    movementLogs: logs,
    stockItems: sampleStock,
  });

  assert.equal(doc.type, 'ADJUSTMENT');
  const adjDoc = doc.data as AdjustmentDocument;
  assert.equal(adjDoc.voucherNumber, 'ADJ-AUTH-881100');
  assert.equal(adjDoc.items.length, 2);
  assert.equal(adjDoc.items[0].SystemQty, 43);
  assert.equal(adjDoc.items[0].PhysicalQty, 40);
  assert.equal(adjDoc.items[0].VarianceQty, -3);
  assert.equal(adjDoc.items[1].SystemQty, 10);
  assert.equal(adjDoc.items[1].PhysicalQty, 12);
  assert.equal(adjDoc.items[1].VarianceQty, 2);
});

test('does not merge unrelated slips that share a timestamp when DocumentRef differs', () => {
  const logs: MovementLogEntry[] = [
    {
      id: 'LOG-X1',
      Timestamp: '2026-10-04 11:00:00',
      Type: 'ISSUE',
      ItemID: 'ST-001',
      ItemName: 'A4 Photocopy Paper (Ream)',
      Qty: 1,
      DeptID: 'DEPT-101',
      DeptName: 'HR',
      DeptHead: 'Elena',
      DeptEmail: 'hr@paramount.co.zw',
      IssuerID: 'ADM001',
      DocumentRef: 'SLIP-1001',
      Status: 'Emailed',
    },
    {
      id: 'LOG-X2',
      Timestamp: '2026-10-04 11:00:00',
      Type: 'ISSUE',
      ItemID: 'ST-002',
      ItemName: 'Blue Ballpoint Pens (Box)',
      Qty: 2,
      DeptID: 'DEPT-101',
      DeptName: 'HR',
      DeptHead: 'Elena',
      DeptEmail: 'hr@paramount.co.zw',
      IssuerID: 'ADM001',
      DocumentRef: 'SLIP-1002',
      Status: 'Emailed',
    },
  ];

  const related = getRelatedLogsForMovementSlip(logs[0], logs);
  assert.equal(related.length, 1);
  assert.equal(related[0].id, 'LOG-X1');
});
