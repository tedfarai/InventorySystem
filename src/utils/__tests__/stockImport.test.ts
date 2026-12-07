import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { StockItem } from '../../types';
import { validateStockCsv } from '../stockImport';

const existingItems: StockItem[] = [
  {
    ItemID: 'ST-01',
    ItemName: 'Paper',
    Category: 'Stationery',
    Qty: 4,
    ReorderLevel: 2,
    Unit: 'reams',
  },
];

describe('validateStockCsv', () => {
  it('parses quoted values and validates the inventory schema', () => {
    const result = validateStockCsv(
      'ItemID,ItemName,Category,Qty,ReorderLevel,Unit,Description\r\n' +
        'ST-02,"Paper, A4",Stationery,12,4,reams,"Smooth ""premium"" paper"',
      existingItems
    );

    assert.deepEqual(result.errors, []);
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].ItemName, 'Paper, A4');
    assert.equal(result.items[0].Description, 'Smooth "premium" paper');
  });

  it('flags existing and in-file duplicates, invalid categories, and invalid quantities', () => {
    const result = validateStockCsv(
      'ItemID,ItemName,Category,Qty,ReorderLevel,Unit\n' +
        'ST-01,Paper,Stationery,1,1,reams\n' +
        'ST-03,Soap,Household,5,2,bottles\n' +
        'ST-03,Soap,Cleaning,-1,2,bottles',
      existingItems
    );

    assert.equal(result.rows.length, 3);
    assert.match(result.rows[0].errors.join(' '), /already exists/);
    assert.match(result.rows[1].errors.join(' '), /Category must be one of/);
    assert.match(result.rows[2].errors.join(' '), /duplicated in this CSV/);
    assert.match(result.rows[2].errors.join(' '), /Qty must be a non-negative number/);
    assert.equal(result.items.length, 0);
  });

  it('rejects missing required columns and malformed quoted values', () => {
    assert.match(
      validateStockCsv('ItemID,ItemName\nST-02,Paper').errors.join(' '),
      /Missing required columns/
    );
    assert.match(validateStockCsv('ItemID,ItemName\n"ST-02,Paper').errors.join(' '), /unclosed/);
  });

  it('supports reordered columns and rejects columns outside the stock schema', () => {
    const reordered = validateStockCsv(
      'Qty,Unit,Category,ItemName,ItemID,ReorderLevel\n4,box,General,Labels,ST-09,2'
    );
    assert.equal(reordered.items[0]?.ItemID, 'ST-09');
    assert.equal(reordered.items[0]?.Qty, 4);

    const unsupported = validateStockCsv(
      'ItemID,ItemName,Category,Qty,ReorderLevel,Unit,Location\n' +
        'ST-10,Labels,General,4,2,box,A1'
    );
    assert.match(unsupported.errors.join(' '), /Unsupported CSV column: location/);
    assert.equal(unsupported.items.length, 0);
  });
});
