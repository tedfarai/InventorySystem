import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MovementLogEntry } from '../../types';
import { groupMovementLogsByItem } from '../movementLogIndex';

function makeLog(id: string, itemId: string, type: MovementLogEntry['Type']): MovementLogEntry {
  return {
    id,
    Timestamp: '2026-11-15T10:00:00Z',
    Type: type,
    ItemID: itemId,
    ItemName: itemId,
    Qty: 1,
    DeptID: 'OPS',
    DeptName: 'Operations',
    DeptHead: 'Manager',
    DeptEmail: 'ops@example.com',
    IssuerID: 'ADM001',
    Status: 'Completed',
  };
}

describe('groupMovementLogsByItem', () => {
  it('groups logs by item, preserves input order, and supports a shared filter', () => {
    const logs = [
      makeLog('one', 'ST-01', 'ISSUE'),
      makeLog('two', 'ST-02', 'DELIVERY'),
      makeLog('three', 'ST-01', 'DELIVERY'),
    ];

    const grouped = groupMovementLogsByItem(logs, (log) => log.Type === 'ISSUE');

    assert.deepEqual(grouped.get('ST-01')?.map((log) => log.id), ['one']);
    assert.equal(grouped.has('ST-02'), false);
    assert.equal(logs.length, 3);
  });
});
