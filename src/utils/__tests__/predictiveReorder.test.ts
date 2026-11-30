import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MovementLogEntry, StockItem } from '../../types';
import { buildPredictiveReorderReport } from '../predictiveReorder';

function makeStockItem(overrides: Partial<StockItem> = {}): StockItem {
  return {
    ItemID: 'ST-101',
    ItemName: 'A4 Bond Paper Ream',
    Category: 'Stationery',
    Qty: 100,
    ReorderLevel: 20,
    Unit: 'Reams',
    UnitPrice: 6,
    Currency: 'USD',
    ...overrides,
  };
}

function makeLog(overrides: Partial<MovementLogEntry> = {}): MovementLogEntry {
  return {
    id: `LOG-${Math.random().toString(36).slice(2, 8)}`,
    Timestamp: '2026-11-15 10:00:00',
    Type: 'ISSUE',
    ItemID: 'ST-101',
    ItemName: 'A4 Bond Paper Ream',
    Qty: 10,
    DeptID: 'OPS',
    DeptName: 'Operations',
    DeptHead: 'Head',
    DeptEmail: 'ops@example.com',
    IssuerID: 'ADM001',
    Status: 'Completed',
    ...overrides,
  };
}

describe('buildPredictiveReorderReport', () => {
  it('computes steady historical movement burn rate and exact days until stockout', () => {
    // Lookback = 30d ending 2026-11-30: recentHalf = 15d, priorHalf = 15d.
    // Prior half (Nov 1 - Nov 15): 30 units -> 2.0/day
    // Recent half (Nov 16 - Nov 30): 30 units -> 2.0/day
    // Trend-weighted daily burn = 0.65*2 + 0.35*2 = 2.0/day
    // Qty = 50 -> daysUntilStockout = 25 days, ReorderLevel = 20 -> daysUntilSafetyBreach = 15 days
    const stock = [makeStockItem({ ItemID: 'ST-101', Qty: 50, ReorderLevel: 20 })];
    const logs = [
      makeLog({ Timestamp: '2026-11-05 09:00:00', Qty: 30 }),
      makeLog({ Timestamp: '2026-11-20 09:00:00', Qty: 30 }),
    ];

    const report = buildPredictiveReorderReport(stock, logs, {
      lookbackDays: 30,
      leadTimeDays: 7,
      referenceDate: '2026-11-30',
    });

    assert.equal(report.items.length, 1);
    const item = report.items[0];
    assert.equal(item.baselineDailyBurn, 2);
    assert.equal(item.recentDailyBurn, 2);
    assert.equal(item.projectedDailyBurn, 2);
    assert.equal(item.trendDirection, 'STEADY');
    assert.equal(item.trendChangePct, 0);
    assert.equal(item.daysUntilStockout, 25);
    assert.equal(item.daysUntilSafetyBreach, 15);
    assert.equal(item.estimatedStockoutDateIso, '2026-12-25');
    assert.equal(item.orderByDateIso, '2026-12-18');
    assert.equal(item.urgency, 'HEALTHY');
  });

  it('weights accelerating recent consumption more heavily so days until stockout reflects surging demand', () => {
    // Lookback = 30d ending 2026-11-30: 15d prior, 15d recent.
    // Prior half: 15 units -> 1.0/day
    // Recent half: 45 units -> 3.0/day
    // Projected = 0.65*3.0 + 0.35*1.0 = 2.3/day
    // Qty = 23 -> daysUntilStockout = floor(23 / 2.3) = 10 days
    const stock = [makeStockItem({ ItemID: 'ST-ACC', Qty: 23, ReorderLevel: 10 })];
    const logs = [
      makeLog({ ItemID: 'ST-ACC', Timestamp: '2026-11-05 09:00:00', Qty: 15 }),
      makeLog({ ItemID: 'ST-ACC', Timestamp: '2026-11-25 09:00:00', Qty: 45 }),
    ];

    const report = buildPredictiveReorderReport(stock, logs, {
      lookbackDays: 30,
      leadTimeDays: 7,
      referenceDate: '2026-11-30',
    });

    const item = report.items[0];
    assert.equal(item.trendDirection, 'ACCELERATING');
    assert.equal(item.trendChangePct, 200);
    assert.equal(item.projectedDailyBurn, 2.3);
    assert.equal(item.daysUntilStockout, 10);
    assert.equal(item.urgency, 'WARNING');
    assert.equal(item.orderByDateIso, '2026-12-03');
    assert.ok(item.suggestedReorderQty > 0);
  });

  it('weights easing consumption downward so stockout runway extends cleanly', () => {
    // Lookback = 30d: prior 15d = 60 (4.0/day), recent 15d = 15 (1.0/day)
    // Projected = 0.65*1.0 + 0.35*4.0 = 2.05/day
    const stock = [makeStockItem({ ItemID: 'CL-EASE', Qty: 41, ReorderLevel: 10 })];
    const logs = [
      makeLog({ ItemID: 'CL-EASE', Timestamp: '2026-11-04 09:00:00', Qty: 60 }),
      makeLog({ ItemID: 'CL-EASE', Timestamp: '2026-11-24 09:00:00', Qty: 15 }),
    ];

    const report = buildPredictiveReorderReport(stock, logs, {
      lookbackDays: 30,
      leadTimeDays: 7,
      referenceDate: '2026-11-30',
    });

    const item = report.items[0];
    assert.equal(item.trendDirection, 'EASING');
    assert.equal(item.trendChangePct, -75);
    assert.equal(item.projectedDailyBurn, 2.05);
    assert.equal(item.daysUntilStockout, 20);
  });

  it('includes negative stock adjustments as outbound depletion and ignores deliveries for burn rate', () => {
    const stock = [makeStockItem({ ItemID: 'GN-01', Qty: 30, ReorderLevel: 10 })];
    const logs = [
      makeLog({ ItemID: 'GN-01', Type: 'DELIVERY', Timestamp: '2026-11-10 09:00:00', Qty: 100 }),
      makeLog({ ItemID: 'GN-01', Type: 'ADJUSTMENT', Timestamp: '2026-11-20 09:00:00', Qty: -30 }),
    ];

    const report = buildPredictiveReorderReport(stock, logs, {
      lookbackDays: 30,
      leadTimeDays: 7,
      referenceDate: '2026-11-30',
    });

    const item = report.items[0];
    assert.equal(item.inboundUnitsInWindow, 100);
    assert.equal(item.outboundUnitsInWindow, 30);
    assert.ok(item.projectedDailyBurn > 0);
    assert.notEqual(item.daysUntilStockout, null);
  });

  it('handles out-of-stock, zero outbound movement, and malformed timestamps safely without mutating inputs', () => {
    const stock: StockItem[] = [
      makeStockItem({ ItemID: 'ST-OOS', Qty: 0, ReorderLevel: 15 }),
      makeStockItem({ ItemID: 'ST-DORMANT', Qty: 80, ReorderLevel: 10 }),
      makeStockItem({ ItemID: 'ST-LOW-DORMANT', Qty: 5, ReorderLevel: 10 }),
    ];
    const logs: MovementLogEntry[] = [
      makeLog({ ItemID: 'ST-DORMANT', Timestamp: 'invalid-date', Qty: 20 }),
      makeLog({ ItemID: 'ST-DORMANT', Timestamp: '2026-01-01 08:00:00', Qty: 50 }), // outside 30d window
    ];

    const stockSnapshot = JSON.stringify(stock);
    const logsSnapshot = JSON.stringify(logs);

    const report = buildPredictiveReorderReport(stock, logs, {
      lookbackDays: 30,
      leadTimeDays: 7,
      referenceDate: '2026-11-30',
    });

    assert.equal(JSON.stringify(stock), stockSnapshot);
    assert.equal(JSON.stringify(logs), logsSnapshot);

    const oos = report.items.find((i) => i.itemID === 'ST-OOS')!;
    assert.equal(oos.urgency, 'OUT_OF_STOCK');
    assert.equal(oos.daysUntilStockout, 0);
    assert.equal(oos.orderByDateIso, '2026-11-30');
    assert.ok(oos.suggestedReorderQty >= 30);

    const dormant = report.items.find((i) => i.itemID === 'ST-DORMANT')!;
    assert.equal(dormant.urgency, 'NO_TREND');
    assert.equal(dormant.trendDirection, 'NO_MOVEMENT');
    assert.equal(dormant.daysUntilStockout, null);
    assert.equal(dormant.estimatedStockoutDateIso, null);
    assert.equal(dormant.suggestedReorderQty, 0);

    const lowDormant = report.items.find((i) => i.itemID === 'ST-LOW-DORMANT')!;
    assert.equal(lowDormant.urgency, 'CRITICAL');
    assert.equal(lowDormant.daysUntilStockout, null);
    assert.equal(lowDormant.daysUntilSafetyBreach, 0);
    assert.equal(lowDormant.orderByDateIso, '2026-11-30');
  });
});
