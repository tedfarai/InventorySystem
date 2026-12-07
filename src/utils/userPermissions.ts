import type { AdminUser, SystemPermissionKey, UserPermissions } from '../types.ts';

export interface PermissionDefinition {
  key: SystemPermissionKey;
  label: string;
  description: string;
  group: 'Stock Master' | 'Transactions & Audit' | 'Administration & Vault';
}

export const PERMISSION_KEYS: readonly SystemPermissionKey[] = [
  'createStockItems',
  'editStockItems',
  'deleteStockItems',
  'receiveStock',
  'issueStock',
  'directStockAdjustment',
  'submitAdjustmentRequests',
  'approveAdjustmentRequests',
  'manageOrganization',
  'manageBackups',
  'exportReports',
] as const;

export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = [
  {
    key: 'createStockItems',
    label: 'Create Stock Items',
    description: 'Add new SKUs and inventory items to the Master Stock sheet.',
    group: 'Stock Master',
  },
  {
    key: 'editStockItems',
    label: 'Edit Stock Items',
    description: 'Update item names, categories, reorder levels, and unit pricing.',
    group: 'Stock Master',
  },
  {
    key: 'deleteStockItems',
    label: 'Delete Stock Items',
    description: 'Permanently remove items or run bulk deletions on Master Stock.',
    group: 'Stock Master',
  },
  {
    key: 'receiveStock',
    label: 'Receive Deliveries (GRN / BRV)',
    description: 'Record single-item and bulk inbound stock deliveries.',
    group: 'Transactions & Audit',
  },
  {
    key: 'issueStock',
    label: 'Issue Out Stock (SLIP / SIV)',
    description: 'Dispatch stock to departments and generate issue vouchers.',
    group: 'Transactions & Audit',
  },
  {
    key: 'directStockAdjustment',
    label: 'Direct Stock Adjustments',
    description: 'Execute physical stock count variances directly without waiting.',
    group: 'Transactions & Audit',
  },
  {
    key: 'submitAdjustmentRequests',
    label: 'Submit Adjustment Requests',
    description: 'Submit stock discrepancy requests for authorization.',
    group: 'Transactions & Audit',
  },
  {
    key: 'approveAdjustmentRequests',
    label: 'Authorize Adjustment Requests',
    description: 'Approve, reject, or grant timed adjustment access to requests.',
    group: 'Administration & Vault',
  },
  {
    key: 'manageOrganization',
    label: 'Manage Departments & Managers',
    description: 'Create, edit, or delete organizational departments and managers.',
    group: 'Administration & Vault',
  },
  {
    key: 'manageBackups',
    label: 'Backup & Recovery Vault',
    description: 'Create, restore, and import database snapshots and backups.',
    group: 'Administration & Vault',
  },
  {
    key: 'exportReports',
    label: 'Export Reports & Reorder Tools',
    description: 'Export CSV/clipboard reports and open reorder purchase requisitions.',
    group: 'Administration & Vault',
  },
] as const;

export function createAllPermissions(value: boolean): UserPermissions {
  return {
    createStockItems: value,
    editStockItems: value,
    deleteStockItems: value,
    receiveStock: value,
    issueStock: value,
    directStockAdjustment: value,
    submitAdjustmentRequests: value,
    approveAdjustmentRequests: value,
    manageOrganization: value,
    manageBackups: value,
    exportReports: value,
  };
}

export function getDefaultPermissionsForRole(role?: string, issuerId?: string): UserPermissions {
  const normalizedId = (issuerId || '').trim().toUpperCase();
  if (normalizedId === 'ADM001') {
    return createAllPermissions(true);
  }

  const normalizedRole = (role || '').trim().toLowerCase();
  const isManagerRole = ['manager', 'supervisor', 'administrator', 'controller'].some((token) =>
    normalizedRole.includes(token)
  );

  if (isManagerRole) {
    return {
      createStockItems: true,
      editStockItems: true,
      deleteStockItems: false,
      receiveStock: true,
      issueStock: true,
      directStockAdjustment: false,
      submitAdjustmentRequests: true,
      approveAdjustmentRequests: false,
      manageOrganization: false,
      manageBackups: false,
      exportReports: true,
    };
  }

  return {
    createStockItems: false,
    editStockItems: false,
    deleteStockItems: false,
    receiveStock: false,
    issueStock: false,
    directStockAdjustment: false,
    submitAdjustmentRequests: true,
    approveAdjustmentRequests: false,
    manageOrganization: false,
    manageBackups: false,
    exportReports: true,
  };
}

export function sanitizePermissionsInput(
  raw: unknown,
  role?: string,
  issuerId?: string
): UserPermissions | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }

  const defaults = getDefaultPermissionsForRole(role, issuerId);
  const record = raw as Record<string, unknown>;
  const sanitized: UserPermissions = { ...defaults };
  let hasExplicitBoolean = false;

  for (const key of PERMISSION_KEYS) {
    if (typeof record[key] === 'boolean') {
      sanitized[key] = record[key] as boolean;
      hasExplicitBoolean = true;
    }
  }

  if ((issuerId || '').trim().toUpperCase() === 'ADM001') {
    return createAllPermissions(true);
  }

  return hasExplicitBoolean ? sanitized : undefined;
}

export function parsePermissionsJson(
  rawJson: unknown,
  role?: string,
  issuerId?: string
): UserPermissions {
  if ((issuerId || '').trim().toUpperCase() === 'ADM001') {
    return createAllPermissions(true);
  }
  if (typeof rawJson === 'string' && rawJson.trim()) {
    try {
      const parsed = JSON.parse(rawJson);
      const sanitized = sanitizePermissionsInput(parsed, role, issuerId);
      if (sanitized) return sanitized;
    } catch {
      // Fall back to role defaults if stored JSON is malformed
    }
  }
  return getDefaultPermissionsForRole(role, issuerId);
}

export function resolveUserPermissions(
  user?: Pick<AdminUser, 'IssuerID' | 'Role' | 'Permissions'> | null
): UserPermissions {
  if (!user) {
    return createAllPermissions(false);
  }
  if (user.IssuerID?.trim().toUpperCase() === 'ADM001') {
    return createAllPermissions(true);
  }
  const defaults = getDefaultPermissionsForRole(user.Role, user.IssuerID);
  if (!user.Permissions) {
    return defaults;
  }
  const resolved: UserPermissions = { ...defaults };
  for (const key of PERMISSION_KEYS) {
    if (typeof user.Permissions[key] === 'boolean') {
      resolved[key] = user.Permissions[key];
    }
  }
  return resolved;
}

export function hasPermission(
  user: Pick<AdminUser, 'IssuerID' | 'Role' | 'Active' | 'Permissions'> | null | undefined,
  permission: SystemPermissionKey
): boolean {
  if (!user || user.Active === false) return false;
  if (user.IssuerID?.trim().toUpperCase() === 'ADM001') return true;
  const resolved = resolveUserPermissions(user);
  return Boolean(resolved[permission]);
}

export function countAllowedPermissions(
  user?: Pick<AdminUser, 'IssuerID' | 'Role' | 'Permissions'> | null
): { allowed: number; total: number } {
  const resolved = resolveUserPermissions(user);
  const allowed = PERMISSION_KEYS.filter((key) => resolved[key]).length;
  return { allowed, total: PERMISSION_KEYS.length };
}
