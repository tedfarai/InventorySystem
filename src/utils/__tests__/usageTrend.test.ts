import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MovementLogEntry } from '../../types';
import { calculateUsageTrends } from '../usageTrend';

function makeLog(overrides: Partial<MovementLogEntry> = {}): MovementLogEntry {
  return {
    id: 'LOG-1',
    Timestamp: '2026-06-01T10:00:00.000Z',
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

describe('calculateUsageTrends lookback window', () => {
  it('limits consumption to the requested window and uses its full duration', () => {
    const logs = [
      makeLog({ id: 'old', Timestamp: '2025-12-31T10:00:00.000Z', Qty: 90 }),
      makeLog({ id: 'recent', Timestamp: '2026-06-01T10:00:00.000Z', Qty: 18 }),
      makeLog({ id: 'adjustment', Timestamp: '2026-06-15T10:00:00.000Z', Type: 'ADJUSTMENT', Qty: -2 }),
      makeLog({ id: 'delivery', Timestamp: '2026-06-20T10:00:00.000Z', Type: 'DELIVERY', Qty: 100 }),
    ];

    const trends = calculateUsageTrends(logs, {
      lookbackDays: 180,
      referenceDate: new Date('2026-06-30T00:00:00.000Z'),
    });

    assert.equal(trends.get('ST-01')?.historicalUsage, 20);
    assert.equal(trends.get('ST-01')?.historicalReceipts, 100);
    assert.equal(trends.get('ST-01')?.periodDays, 180);
    assert.equal(trends.get('ST-01')?.averageDailyUsage, 20 / 180);
  });
});
