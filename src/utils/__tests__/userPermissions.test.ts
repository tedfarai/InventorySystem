import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PERMISSION_KEYS,
  countAllowedPermissions,
  createAllPermissions,
  getDefaultPermissionsForRole,
  hasPermission,
  parsePermissionsJson,
  resolveUserPermissions,
  sanitizePermissionsInput,
} from '../userPermissions.ts';
import type { AdminUser } from '../../types.ts';

test('ADM001 always resolves all permissions to true regardless of stored restrictions', () => {
  const restrictedMap = createAllPermissions(false);
  const superAdmin: AdminUser = {
    IssuerID: 'ADM001',
    IssuerName: 'Rachel Pickard',
    Role: 'Procurement Manager / Superior Admin',
    Active: true,
    Permissions: restrictedMap,
  };

  const resolved = resolveUserPermissions(superAdmin);
  for (const key of PERMISSION_KEYS) {
    assert.equal(resolved[key], true);
    assert.equal(hasPermission(superAdmin, key), true);
  }
  const summary = countAllowedPermissions(superAdmin);
  assert.equal(summary.allowed, PERMISSION_KEYS.length);
  assert.equal(summary.total, PERMISSION_KEYS.length);
});

test('role defaults grant operational access to managers and restrict staff appropriately', () => {
  const managerDefaults = getDefaultPermissionsForRole('Logistics Supervisor');
  assert.equal(managerDefaults.createStockItems, true);
  assert.equal(managerDefaults.receiveStock, true);
  assert.equal(managerDefaults.issueStock, true);
  assert.equal(managerDefaults.deleteStockItems, false);
  assert.equal(managerDefaults.manageBackups, false);

  const staffDefaults = getDefaultPermissionsForRole('Staff');
  assert.equal(staffDefaults.createStockItems, false);
  assert.equal(staffDefaults.editStockItems, false);
  assert.equal(staffDefaults.receiveStock, false);
  assert.equal(staffDefaults.issueStock, false);
  assert.equal(staffDefaults.submitAdjustmentRequests, true);
  assert.equal(staffDefaults.exportReports, true);
});

test('sanitizePermissionsInput enforces boolean allowlist and merges with role defaults cleanly', () => {
  const sanitized = sanitizePermissionsInput(
    {
      receiveStock: true,
      issueStock: 'yes' as unknown as boolean,
      unknownKey: true,
    },
    'Staff',
    'ADM002',
  );

  assert.ok(sanitized);
  assert.equal(sanitized.receiveStock, true);
  assert.equal(sanitized.issueStock, false);
  assert.equal('unknownKey' in sanitized, false);
  assert.equal(sanitized.exportReports, true);
});

test('parsePermissionsJson falls back to role defaults on malformed JSON and preserves valid boolean overrides', () => {
  const nullFallback = parsePermissionsJson(null, 'Staff', 'ADM004');
  assert.equal(nullFallback.receiveStock, false);
  assert.equal(nullFallback.exportReports, true);

  const badJsonFallback = parsePermissionsJson('{bad json', 'Logistics Supervisor', 'ADM002');
  assert.equal(badJsonFallback.receiveStock, true);
  assert.equal(badJsonFallback.deleteStockItems, false);

  const parsed = parsePermissionsJson(
    JSON.stringify({ receiveStock: true, issueStock: false }),
    'Staff',
    'ADM004',
  );
  assert.equal(parsed.receiveStock, true);
  assert.equal(parsed.issueStock, false);
  assert.equal(parsed.deleteStockItems, false);

  const staffWithOverride: AdminUser = {
    IssuerID: 'ADM004',
    IssuerName: 'Custom Staff',
    Role: 'Staff',
    Active: true,
    Permissions: parsed,
  };
  assert.equal(hasPermission(staffWithOverride, 'receiveStock'), true);
  assert.equal(hasPermission(staffWithOverride, 'issueStock'), false);
  assert.equal(hasPermission(null, 'receiveStock'), false);
});
