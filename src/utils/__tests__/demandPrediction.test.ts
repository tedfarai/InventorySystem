import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MovementLogEntry, StockItem } from '../../types';
import {
  calculateDemandChartData,
  calculateDemandReorderRecommendation,
  prioritizeStockItems,
} from '../demandPrediction';

function makeLog(overrides: Partial<MovementLogEntry> = {}): MovementLogEntry {
  return {
    id: 'LOG-1',
    Timestamp: '2026-07-01T10:00:00.000Z',
    Type: 'ISSUE',
    ItemID: 'ST-01',
    ItemName: 'Paper',
    Qty: 10,
    DeptID: 'OPS',
    DeptName: 'Operations',
    DeptHead: 'Manager',
    DeptEmail: 'ops@example.com',
    IssuerID: 'ADM001',
    Status: 'Completed',
    ...overrides,
  };
}

function makeStockItem(overrides: Partial<StockItem> = {}): StockItem {
  return {
    ItemID: 'ST-01',
    ItemName: 'Paper',
    Category: 'Stationery',
    Qty: 12,
    ReorderLevel: 5,
    Unit: 'reams',
    ...overrides,
  };
}

describe('demand prediction calculations', () => {
  it('calculates monthly actual usage and forecasts from outbound activity inside the 180-day window', () => {
    const referenceDate = new Date('2026-07-15T00:00:00.000Z');
    const result = calculateDemandChartData([
      makeLog({ id: 'in-window', Timestamp: '2026-07-01T10:00:00.000Z', Qty: 12 }),
      makeLog({ id: 'negative-adjustment', Timestamp: '2026-06-01T10:00:00.000Z', Type: 'ADJUSTMENT', Qty: -3 }),
      makeLog({ id: 'receipt', Timestamp: '2026-06-02T10:00:00.000Z', Type: 'DELIVERY', Qty: 100 }),
      makeLog({ id: 'too-old', Timestamp: '2026-01-15T00:00:00.000Z', Qty: 50 }),
      makeLog({ id: 'future', Timestamp: '2026-07-16T00:00:00.000Z', Qty: 20 }),
    ], referenceDate);

    assert.equal(result.totalUsage, 15);
    assert.equal(result.dailyDemand, 15 / 180);
    assert.equal(result.points.length, 9);
    assert.equal(result.points[5].actualUsage, 12);
    assert.equal(result.points[6].actualUsage, null);
    assert.equal(result.points[6].forecastUsage, Math.round((15 / 180) * 31 * 10) / 10);
  });

  it('ranks items by stock coverage without mutating the input list', () => {
    const items = [
      makeStockItem({ ItemID: 'ST-01', Qty: 10, ReorderLevel: 5 }),
      makeStockItem({ ItemID: 'ST-02', Qty: 2, ReorderLevel: 5 }),
      makeStockItem({ ItemID: 'ST-03', Qty: 5, ReorderLevel: 5 }),
    ];

    assert.deepEqual(
      prioritizeStockItems(items, 2).map((item) => item.ItemID),
      ['ST-02', 'ST-03']
    );
    assert.deepEqual(items.map((item) => item.ItemID), ['ST-01', 'ST-02', 'ST-03']);
  });

  it('calculates order timing and replenishment quantity, including no-usage cases', () => {
    const recommendation = calculateDemandReorderRecommendation(
      makeStockItem(),
      0.5,
      7,
      '2026-07-15'
    );
    assert.equal(recommendation.daysUntilOrder, 7);
    assert.equal(recommendation.orderDate, '2026-07-22');
    assert.equal(recommendation.suggestedQty, 12);
    assert.equal(recommendation.needsReorder, true);

    const noUsage = calculateDemandReorderRecommendation(
      makeStockItem({ Qty: 3 }),
      0,
      7,
      '2026-07-15'
    );
    assert.equal(noUsage.orderDate, '2026-07-15');
    assert.equal(noUsage.daysUntilOrder, null);
    assert.equal(noUsage.suggestedQty, 7);
  });
});
