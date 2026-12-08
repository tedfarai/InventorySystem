import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import initSqlJs from 'sql.js';
import type { Database, SqlJsStatic } from 'sql.js';
import {
  INITIAL_ADJUSTMENT_REQUESTS,
  INITIAL_DEPARTMENTS,
  INITIAL_LOGS,
  INITIAL_MANAGERS,
  INITIAL_STOCK,
} from '../src/data/initialData.ts';
import type {
  AdjustmentDocument,
  AdminUser,
  BackupSnapshot,
  Department,
  IssuedDocument,
  Manager,
  MovementLogEntry,
  ReceivedDocument,
  StockAdjustmentRequest,
  StockAdjustmentRequestItem,
  StockItem,
} from '../src/types.ts';
import {
  createAllPermissions,
  hasPermission,
  parsePermissionsJson,
  resolveUserPermissions,
  sanitizePermissionsInput,
} from '../src/utils/userPermissions.ts';

const scrypt = promisify(scryptCallback);
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PASSWORD_MIN_LENGTH = 12;
const SERVER_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));

export function resolveInventoryDatabasePath(
  configuredPath = process.env.INVENTORY_DB_PATH,
  serverDirectory = SERVER_DIRECTORY
): string {
  const configured = configuredPath?.trim();
  return configured
    ? path.resolve(configured)
    : path.resolve(serverDirectory, '..', 'data', 'inventory.sqlite');
}

export interface InventoryState {
  stockItems: StockItem[];
  movementLogs: MovementLogEntry[];
  admins: AdminUser[];
  departments: Department[];
  managers: Manager[];
  issuedDocs: IssuedDocument[];
  receivedDocs: ReceivedDocument[];
  adjustmentDocs: AdjustmentDocument[];
  adjustmentRequests: StockAdjustmentRequest[];
  backups: BackupSnapshot[];
}

export interface AuthenticatedUser extends AdminUser {}

type StateKey = Exclude<keyof InventoryState, 'admins'>;
type StateRow = { name: StateKey; key: string };

const STATE_ROWS: StateRow[] = [
  { name: 'stockItems', key: 'ItemID' },
  { name: 'movementLogs', key: 'id' },
  { name: 'departments', key: 'DeptID' },
  { name: 'managers', key: 'ManagerID' },
  { name: 'issuedDocs', key: 'slipNumber' },
  { name: 'receivedDocs', key: 'voucherNumber' },
  { name: 'adjustmentDocs', key: 'voucherNumber' },
  { name: 'adjustmentRequests', key: 'id' },
  { name: 'backups', key: 'id' },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function safeUser(row: Record<string, unknown>): AdminUser {
  const issuerId = String(row.issuer_id);
  const role = String(row.role);
  return {
    IssuerID: issuerId,
    IssuerName: String(row.issuer_name),
    Role: role,
    Active: Number(row.active) === 1,
    Permissions: parsePermissionsJson(row.permissions, role, issuerId),
  };
}

function keyed(items: unknown, key: string, label: string): Map<string, Record<string, unknown>> {
  if (!Array.isArray(items) || items.length > 100_000) {
    throw new Error(`${label} must be an array with no more than 100,000 entries.`);
  }
  const result = new Map<string, Record<string, unknown>>();
  for (const item of items) {
    if (!isRecord(item) || typeof item[key] !== 'string' || !item[key]) {
      throw new Error(`${label} contains an invalid entry.`);
    }
    const id = item[key] as string;
    if (result.has(id)) throw new Error(`${label} contains duplicate identifier ${id}.`);
    result.set(id, item);
  }
  return result;
}

function equalJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function hasChanges(oldItems: unknown[], newItems: unknown[], key: string): { added: Record<string, unknown>[]; changed: Record<string, unknown>[]; removed: string[] } {
  const oldMap = keyed(oldItems, key, key);
  const newMap = keyed(newItems, key, key);
  const added: Record<string, unknown>[] = [];
  const changed: Record<string, unknown>[] = [];
  const removed: string[] = [];

  for (const [id, item] of newMap) {
    const previous = oldMap.get(id);
    if (!previous) added.push(item);
    else if (!equalJson(previous, item)) changed.push(item);
  }
  for (const id of oldMap.keys()) {
    if (!newMap.has(id)) removed.push(id);
  }
  return { added, changed, removed };
}

export class InventoryBackend {
  private readonly databasePath: string;
  private db!: Database;
  private sql!: SqlJsStatic;
  private readonly loginAttempts = new Map<string, { count: number; resetAt: number }>();
  private writeQueue: Promise<void> = Promise.resolve();

  private constructor(databasePath: string) {
    this.databasePath = databasePath;
  }

  static async open(databasePath = resolveInventoryDatabasePath()): Promise<InventoryBackend> {
    const backend = new InventoryBackend(path.resolve(databasePath));
    await backend.initialize();
    return backend;
  }

  private async initialize(): Promise<void> {
    this.sql = await initSqlJs({
      locateFile: (file) => path.resolve('node_modules', 'sql.js', 'dist', file),
      useOldExtensionFunctions: false,
    });
    await mkdir(path.dirname(this.databasePath), { recursive: true });

    try {
      const bytes = await readFile(this.databasePath);
      this.db = new this.sql.Database(new Uint8Array(bytes));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      this.db = new this.sql.Database();
    }

    this.db.run(`
      CREATE TABLE IF NOT EXISTS accounts (
        issuer_id TEXT PRIMARY KEY,
        issuer_name TEXT NOT NULL,
        role TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        permissions TEXT
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        issuer_id TEXT NOT NULL REFERENCES accounts(issuer_id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS inventory_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        revision INTEGER NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS inventory_audit (
        revision INTEGER PRIMARY KEY,
        issuer_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        change_summary TEXT NOT NULL
      );
    `);

    try {
      this.db.run('SELECT permissions FROM accounts LIMIT 1');
    } catch {
      this.db.run('ALTER TABLE accounts ADD COLUMN permissions TEXT');
    }

    if (!this.queryOne('SELECT id FROM inventory_state WHERE id = 1')) {
      const initialState: InventoryState = {
        stockItems: INITIAL_STOCK,
        movementLogs: INITIAL_LOGS,
        admins: [],
        departments: INITIAL_DEPARTMENTS,
        managers: INITIAL_MANAGERS,
        issuedDocs: [],
        receivedDocs: [],
        adjustmentDocs: [],
        adjustmentRequests: INITIAL_ADJUSTMENT_REQUESTS,
        backups: [],
      };
      this.db.run('INSERT INTO inventory_state (id, revision, payload) VALUES (1, 1, ?)', [JSON.stringify(initialState)]);
    }

    if (!this.queryOne('SELECT issuer_id FROM accounts LIMIT 1')) {
      const password = process.env.INITIAL_ADMIN_PASSWORD || '';
      if (password.length >= PASSWORD_MIN_LENGTH && password.trim().length > 0) {
        const issuerId = (process.env.INITIAL_ADMIN_ID || 'ADM001').trim().toUpperCase();
        const issuerName = (process.env.INITIAL_ADMIN_NAME || 'Rachel Pickard').trim();
        const role = (process.env.INITIAL_ADMIN_ROLE || 'Procurement Manager').trim();
        const passwordHash = await this.hashPassword(password);
        this.insertAccount(
          {
            IssuerID: issuerId,
            IssuerName: issuerName,
            Role: role,
            Active: true,
            Permissions: createAllPermissions(true),
          },
          passwordHash
        );
      } else if (password.trim().length > 0) {
        console.warn(
          `[InventoryBackend] Ignoring INITIAL_ADMIN_PASSWORD because it is shorter than ${PASSWORD_MIN_LENGTH} characters. Starting in first-time administrator setup mode.`
        );
      } else {
        console.warn(
          '[InventoryBackend] No admin account exists yet and INITIAL_ADMIN_PASSWORD is not set. Starting in first-time administrator setup mode.'
        );
      }
    }

    await this.persist();
  }

  private queryOne(sql: string, params: unknown[] = []): Record<string, unknown> | null {
    const statement = this.db.prepare(sql);
    try {
      statement.bind(params as (string | number | null | Uint8Array)[]);
      return statement.step() ? statement.getAsObject() as Record<string, unknown> : null;
    } finally {
      statement.free();
    }
  }

  private queryAll(sql: string, params: unknown[] = []): Record<string, unknown>[] {
    const statement = this.db.prepare(sql);
    try {
      statement.bind(params as (string | number | null | Uint8Array)[]);
      const rows: Record<string, unknown>[] = [];
      while (statement.step()) rows.push(statement.getAsObject() as Record<string, unknown>);
      return rows;
    } finally {
      statement.free();
    }
  }

  private async persist(): Promise<void> {
    const temporaryPath = `${this.databasePath}.tmp`;
    await writeFile(temporaryPath, this.db.export());
    await rename(temporaryPath, this.databasePath);
  }

  private async write<T>(operation: () => Promise<T> | T): Promise<T> {
    const previous = this.writeQueue;
    let release!: () => void;
    this.writeQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      const before = this.db.export();
      this.db.run('BEGIN IMMEDIATE');
      try {
        const result = await operation();
        this.db.run('COMMIT');
        await this.persist();
        return result;
      } catch (error) {
        try {
          this.db.run('ROLLBACK');
        } catch {
          this.db.close();
          this.db = new this.sql.Database(before);
        }
        throw error;
      }
    } finally {
      release();
    }
  }

  private async hashPassword(password: string): Promise<{ salt: string; hash: string }> {
    if (password.length < PASSWORD_MIN_LENGTH) throw new Error(`Passwords must be at least ${PASSWORD_MIN_LENGTH} characters.`);
    const salt = randomBytes(16);
    const passwordHash = await scrypt(password, salt, 64) as Buffer;
    return { salt: salt.toString('hex'), hash: passwordHash.toString('hex') };
  }

  private insertAccount(user: AdminUser, passwordHash: { salt: string; hash: string }): void {
    const resolvedPermissions = resolveUserPermissions(user);
    this.db.run(
      'INSERT INTO accounts (issuer_id, issuer_name, role, password_salt, password_hash, active, permissions) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        user.IssuerID,
        user.IssuerName,
        user.Role,
        passwordHash.salt,
        passwordHash.hash,
        user.Active ? 1 : 0,
        JSON.stringify(resolvedPermissions),
      ]
    );
  }

  needsInitialSetup(): boolean {
    return !this.queryOne('SELECT issuer_id FROM accounts LIMIT 1');
  }

  async setupInitialAdmin(
    input: { issuerId?: string; issuerName: string; role?: string; password: string }
  ): Promise<{ user: AdminUser; token: string; expiresAt: number }> {
    const issuerId = (input.issuerId || 'ADM001').trim().toUpperCase();
    const issuerName = (input.issuerName || '').trim();
    const role = (input.role || 'Procurement Manager').trim();
    if (!issuerId || !/^[A-Z0-9_-]{3,20}$/.test(issuerId)) {
      throw new Error('Administrator ID must be 3-20 alphanumeric characters.');
    }
    if (!issuerName) {
      throw new Error('Administrator full name is required.');
    }
    if (!role) {
      throw new Error('Administrator role is required.');
    }

    const passwordHash = await this.hashPassword(input.password);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + SESSION_TTL_MS;
    const user: AdminUser = {
      IssuerID: issuerId,
      IssuerName: issuerName,
      Role: role,
      Active: true,
      Permissions: createAllPermissions(true),
    };

    await this.write(() => {
      if (this.queryOne('SELECT issuer_id FROM accounts LIMIT 1')) {
        throw new Error('Initial administrator account is already configured.');
      }
      this.insertAccount(user, passwordHash);
      this.db.run('INSERT INTO sessions (token_hash, issuer_id, expires_at) VALUES (?, ?, ?)', [
        hashToken(token),
        user.IssuerID,
        expiresAt,
      ]);
    });

    return { user, token, expiresAt };
  }

  listUsers(): AdminUser[] {
    return this.queryAll('SELECT issuer_id, issuer_name, role, active, permissions FROM accounts ORDER BY issuer_id').map(safeUser);
  }

  getUser(issuerId: string): AdminUser | null {
    const row = this.queryOne('SELECT issuer_id, issuer_name, role, active, permissions FROM accounts WHERE issuer_id = ?', [issuerId]);
    return row ? safeUser(row) : null;
  }

  async login(issuerId: string, password: string, address: string): Promise<{ user: AdminUser; token: string; expiresAt: number }> {
    const now = Date.now();
    const attempt = this.loginAttempts.get(address);
    if (attempt && attempt.resetAt > now && attempt.count >= 5) throw new Error('Too many sign-in attempts. Try again in 15 minutes.');
    if (!attempt || attempt.resetAt <= now) this.loginAttempts.set(address, { count: 0, resetAt: now + 15 * 60 * 1000 });

    const row = this.queryOne(
      'SELECT issuer_id, issuer_name, role, password_salt, password_hash, active, permissions FROM accounts WHERE issuer_id = ?',
      [issuerId.trim().toUpperCase()]
    );
    let valid = false;
    if (row && Number(row.active) === 1) {
      const derived = await scrypt(password, Buffer.from(String(row.password_salt), 'hex'), 64) as Buffer;
      const expected = Buffer.from(String(row.password_hash), 'hex');
      valid = expected.length === derived.length && timingSafeEqual(expected, derived);
    }
    if (!valid || !row) {
      const updated = this.loginAttempts.get(address)!;
      updated.count += 1;
      throw new Error('Invalid user ID or password.');
    }

    this.loginAttempts.delete(address);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = now + SESSION_TTL_MS;
    await this.write(() => {
      this.db.run('INSERT INTO sessions (token_hash, issuer_id, expires_at) VALUES (?, ?, ?)', [hashToken(token), String(row.issuer_id), expiresAt]);
    });
    return { user: safeUser(row), token, expiresAt };
  }

  getSession(token: string | null): AdminUser | null {
    if (!token) return null;
    const row = this.queryOne(
      'SELECT a.issuer_id, a.issuer_name, a.role, a.active, a.permissions FROM sessions s JOIN accounts a ON a.issuer_id = s.issuer_id WHERE s.token_hash = ? AND s.expires_at > ?',
      [hashToken(token), Date.now()]
    );
    return row && Number(row.active) === 1 ? safeUser(row) : null;
  }

  async logout(token: string | null): Promise<void> {
    if (!token) return;
    await this.write(() => this.db.run('DELETE FROM sessions WHERE token_hash = ?', [hashToken(token)]));
  }

  async changePassword(user: AdminUser, currentPassword: string, newPassword: string): Promise<void> {
    if (newPassword.length < PASSWORD_MIN_LENGTH) throw new Error(`Passwords must be at least ${PASSWORD_MIN_LENGTH} characters.`);
    const row = this.queryOne('SELECT password_salt, password_hash FROM accounts WHERE issuer_id = ?', [user.IssuerID]);
    if (!row) throw new Error('Account not found.');
    const actual = await scrypt(currentPassword, Buffer.from(String(row.password_salt), 'hex'), 64) as Buffer;
    const expected = Buffer.from(String(row.password_hash), 'hex');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error('Current password is incorrect.');
    await this.replacePassword(user.IssuerID, newPassword);
  }

  async replacePassword(issuerId: string, password: string): Promise<void> {
    if (password.length < PASSWORD_MIN_LENGTH) throw new Error(`Passwords must be at least ${PASSWORD_MIN_LENGTH} characters.`);
    const salt = randomBytes(16);
    const digest = await scrypt(password, salt, 64) as Buffer;
    await this.write(() => {
      this.db.run('UPDATE accounts SET password_salt = ?, password_hash = ? WHERE issuer_id = ?', [salt.toString('hex'), digest.toString('hex'), issuerId]);
      this.db.run('DELETE FROM sessions WHERE issuer_id = ?', [issuerId]);
    });
  }

  async addUser(user: AdminUser, password: string): Promise<void> {
    const passwordHash = await this.hashPassword(password);
    const sanitizedUser: AdminUser = {
      ...user,
      IssuerID: user.IssuerID.trim().toUpperCase(),
      Permissions:
        user.IssuerID.trim().toUpperCase() === 'ADM001'
          ? createAllPermissions(true)
          : sanitizePermissionsInput(user.Permissions, user.Role, user.IssuerID) ||
            resolveUserPermissions({ IssuerID: user.IssuerID, Role: user.Role }),
    };
    await this.write(() => this.insertAccount(sanitizedUser, passwordHash));
  }

  async updateUser(user: AdminUser): Promise<void> {
    const targetId = user.IssuerID.trim().toUpperCase();
    if (targetId === 'ADM001' && !user.Active) throw new Error('The superior administrator cannot be disabled.');
    const existing = this.getUser(targetId);
    if (!existing) throw new Error('User not found.');
    const resolvedPermissions =
      targetId === 'ADM001'
        ? createAllPermissions(true)
        : sanitizePermissionsInput(user.Permissions, user.Role, targetId) ||
          existing.Permissions ||
          resolveUserPermissions({ IssuerID: targetId, Role: user.Role });
    await this.write(() => {
      this.db.run('UPDATE accounts SET issuer_name = ?, role = ?, active = ?, permissions = ? WHERE issuer_id = ?', [
        user.IssuerName,
        user.Role,
        user.Active ? 1 : 0,
        JSON.stringify(resolvedPermissions),
        targetId,
      ]);
      if (!user.Active) this.db.run('DELETE FROM sessions WHERE issuer_id = ?', [targetId]);
    });
  }

  async updateUserPermissions(issuerId: string, permissionsInput: unknown): Promise<AdminUser> {
    const targetId = issuerId.trim().toUpperCase();
    if (targetId === 'ADM001') {
      throw new Error('The superior administrator retains full system permissions.');
    }
    const existing = this.getUser(targetId);
    if (!existing) {
      throw new Error('User not found.');
    }
    const sanitized = sanitizePermissionsInput(permissionsInput, existing.Role, targetId);
    if (!sanitized) {
      throw new Error('Valid system permissions flags are required.');
    }
    await this.write(() => {
      this.db.run('UPDATE accounts SET permissions = ? WHERE issuer_id = ?', [
        JSON.stringify(sanitized),
        targetId,
      ]);
    });
    return this.getUser(targetId)!;
  }

  async deleteUser(issuerId: string): Promise<void> {
    if (issuerId === 'ADM001') throw new Error('The superior administrator cannot be deleted.');
    await this.write(() => {
      this.db.run('DELETE FROM sessions WHERE issuer_id = ?', [issuerId]);
      this.db.run('DELETE FROM accounts WHERE issuer_id = ?', [issuerId]);
    });
  }

  getState(): { revision: number; state: InventoryState } {
    const row = this.queryOne('SELECT revision, payload FROM inventory_state WHERE id = 1');
    if (!row) throw new Error('Inventory state has not been initialized.');
    const state = JSON.parse(String(row.payload)) as InventoryState;
    state.admins = this.listUsers();
    return { revision: Number(row.revision), state };
  }

  async commitState(user: AdminUser, expectedRevision: number, incoming: unknown): Promise<{ revision: number; state: InventoryState }> {
    if (!Number.isInteger(expectedRevision) || !isRecord(incoming)) throw new Error('A valid expected revision and inventory state are required.');
    await this.write(() => {
      const revisionRow = this.queryOne('SELECT revision, payload FROM inventory_state WHERE id = 1');
      if (!revisionRow) throw new Error('Inventory state has not been initialized.');
      const revision = Number(revisionRow.revision);
      if (revision !== expectedRevision) {
        throw new Error(`Inventory changed on the server (revision ${revision}); refresh and retry.`);
      }

      const current = JSON.parse(String(revisionRow.payload)) as InventoryState;
      current.admins = this.listUsers();
      const next = { ...current, ...incoming, admins: current.admins } as InventoryState;
      const changed: string[] = [];
      const rowChanges = new Map<
        StateKey,
        { added: Record<string, unknown>[]; changed: Record<string, unknown>[]; removed: string[] }
      >();

      for (const row of STATE_ROWS) {
        const changes = hasChanges(current[row.name] as unknown[], next[row.name] as unknown[], row.key);
        rowChanges.set(row.name, changes);
        if (changes.added.length || changes.changed.length || changes.removed.length) {
          changed.push(row.name);
        }
      }

      const activeTimedItemIds = collectActiveTimedAdjustmentItemIds(current.adjustmentRequests, user.IssuerID);
      const receivedChanges = rowChanges.get('receivedDocs')!;
      const issuedChanges = rowChanges.get('issuedDocs')!;
      const adjustmentChanges = rowChanges.get('adjustmentDocs')!;
      const movementChanges = rowChanges.get('movementLogs')!;
      const requestChanges = rowChanges.get('adjustmentRequests')!;
      const stockChanges = rowChanges.get('stockItems')!;
      const deptChanges = rowChanges.get('departments')!;
      const managerChanges = rowChanges.get('managers')!;
      const backupChanges = rowChanges.get('backups')!;

      const txTouchedStockItemIds = new Set<string>();

      if (receivedChanges.added.length || receivedChanges.changed.length || receivedChanges.removed.length) {
        if (receivedChanges.changed.length || receivedChanges.removed.length) throw new Error('receivedDocs is append-only.');
        if (!hasPermission(user, 'receiveStock')) {
          throw new Error('Your account does not have permission to receive stock deliveries.');
        }
        assertActor(user, receivedChanges.added, ['IssuerID', 'issuerID']);
        for (const doc of receivedChanges.added) {
          for (const id of extractDocItemIds(doc)) txTouchedStockItemIds.add(id);
        }
      }

      if (issuedChanges.added.length || issuedChanges.changed.length || issuedChanges.removed.length) {
        if (issuedChanges.changed.length || issuedChanges.removed.length) throw new Error('issuedDocs is append-only.');
        if (!hasPermission(user, 'issueStock')) {
          throw new Error('Your account does not have permission to issue stock out.');
        }
        assertActor(user, issuedChanges.added, ['IssuerID', 'issuerID']);
        for (const doc of issuedChanges.added) {
          for (const id of extractDocItemIds(doc)) txTouchedStockItemIds.add(id);
        }
      }

      if (adjustmentChanges.added.length || adjustmentChanges.changed.length || adjustmentChanges.removed.length) {
        if (adjustmentChanges.changed.length || adjustmentChanges.removed.length) throw new Error('adjustmentDocs is append-only.');
        assertActor(user, adjustmentChanges.added, ['IssuerID', 'issuerID']);
        const adjItemIds = adjustmentChanges.added.flatMap(extractDocItemIds);
        const canDirectAdjust = hasPermission(user, 'directStockAdjustment');
        const allCoveredByTimedWindow = adjItemIds.length > 0 && adjItemIds.every((id) => activeTimedItemIds.has(id));
        if (!canDirectAdjust && !allCoveredByTimedWindow) {
          throw new Error('Your account does not have permission to perform direct stock adjustments.');
        }
        for (const id of adjItemIds) txTouchedStockItemIds.add(id);
      }

      if (movementChanges.added.length || movementChanges.changed.length || movementChanges.removed.length) {
        if (movementChanges.changed.length || movementChanges.removed.length) throw new Error('movementLogs is append-only.');
        assertActor(user, movementChanges.added, ['IssuerID', 'issuerID']);
        for (const entry of movementChanges.added) {
          const type = String(entry.Type || '').toUpperCase();
          const itemId = typeof entry.ItemID === 'string' ? entry.ItemID : '';
          if (type === 'DELIVERY') {
            if (!hasPermission(user, 'receiveStock')) {
              throw new Error('Your account does not have permission to receive stock deliveries.');
            }
          } else if (type === 'ISSUE') {
            if (!hasPermission(user, 'issueStock')) {
              throw new Error('Your account does not have permission to issue stock out.');
            }
          } else if (type === 'ADJUSTMENT') {
            const allowedTimed = itemId && activeTimedItemIds.has(itemId);
            if (!hasPermission(user, 'directStockAdjustment') && !allowedTimed) {
              throw new Error('Your account does not have permission to perform direct stock adjustments.');
            }
          } else if (!hasPermission(user, 'editStockItems')) {
            throw new Error('Your role cannot modify stock transactions.');
          }
          if (itemId) txTouchedStockItemIds.add(itemId);
        }
      }

      if (stockChanges.added.length || stockChanges.changed.length || stockChanges.removed.length) {
        if (stockChanges.added.length && !hasPermission(user, 'createStockItems')) {
          throw new Error('Your account cannot modify stock: create stock item permission is restricted.');
        }
        if (stockChanges.removed.length && !hasPermission(user, 'deleteStockItems')) {
          throw new Error('Your account does not have permission to delete stock items.');
        }
        if (stockChanges.changed.length && !hasPermission(user, 'editStockItems')) {
          const oldStockById = keyed(current.stockItems, 'ItemID', 'stockItems');
          for (const item of stockChanges.changed) {
            const itemId = String(item.ItemID || '');
            const prevItem = oldStockById.get(itemId);
            const isTxQuantityUpdate =
              Boolean(prevItem) &&
              txTouchedStockItemIds.has(itemId) &&
              prevItem?.ItemName === item.ItemName &&
              prevItem?.Category === item.Category &&
              prevItem?.ReorderLevel === item.ReorderLevel &&
              prevItem?.Unit === item.Unit;
            if (!isTxQuantityUpdate) {
              throw new Error('Your role cannot modify stock without edit permission.');
            }
          }
        }
        for (const item of [...stockChanges.added, ...stockChanges.changed]) {
          if (typeof item.Qty !== 'number' || !Number.isFinite(item.Qty) || item.Qty < 0) {
            throw new Error('Stock quantities must be finite and non-negative.');
          }
        }
      }

      if (requestChanges.added.length || requestChanges.changed.length || requestChanges.removed.length) {
        if (requestChanges.added.length) {
          if (!hasPermission(user, 'submitAdjustmentRequests')) {
            throw new Error('Your account does not have permission to submit stock adjustment requests.');
          }
          assertActor(user, requestChanges.added, ['requesterId', 'issuerId']);
          const sanitizedRequests = new Map(
            requestChanges.added.map((request) => [
              String(request.id),
              sanitizeAdjustmentRequestSubmission(request, user),
            ])
          );
          next.adjustmentRequests = next.adjustmentRequests.map(
            (request) => sanitizedRequests.get(request.id) ?? request
          );
        }
        if (requestChanges.changed.length || requestChanges.removed.length) {
          if (!hasPermission(user, 'approveAdjustmentRequests')) {
            const oldRequestsById = keyed(current.adjustmentRequests, 'id', 'adjustmentRequests');
            const isValidTimedExecutionUpdate =
              requestChanges.removed.length === 0 &&
              requestChanges.changed.every((nextReq) => {
                const prevReq = oldRequestsById.get(String(nextReq.id || ''));
                if (!prevReq) return false;
                const prevTimed = isRecord(prevReq.timedAccessWindow) ? prevReq.timedAccessWindow : null;
                const assignedToUser =
                  prevReq.requesterId === user.IssuerID ||
                  prevTimed?.grantedToIssuerId === user.IssuerID;
                const prevStatus = String(prevReq.status || '');
                const nextStatus = String(nextReq.status || '');
                const allowedStatus = nextStatus === 'TIMED_ACCESS_GRANTED' || nextStatus === 'COMPLETED' || nextStatus === 'EXPIRED';
                return (
                  prevStatus === 'TIMED_ACCESS_GRANTED' &&
                  assignedToUser &&
                  allowedStatus &&
                  prevReq.reviewedBy === nextReq.reviewedBy
                );
              });
            if (!isValidTimedExecutionUpdate) {
              throw new Error('Your account does not have permission to review adjustment requests.');
            }
          }
        }
      }

      if (
        (deptChanges.added.length || deptChanges.changed.length || deptChanges.removed.length ||
          managerChanges.added.length || managerChanges.changed.length || managerChanges.removed.length) &&
        !hasPermission(user, 'manageOrganization')
      ) {
        throw new Error('Your account does not have permission to manage departments and managers.');
      }

      if (
        (backupChanges.added.length || backupChanges.changed.length || backupChanges.removed.length) &&
        !hasPermission(user, 'manageBackups')
      ) {
        throw new Error('Your account does not have permission to manage backups.');
      }

      const nextRevision = revision + 1;
      this.db.run('UPDATE inventory_state SET revision = ?, payload = ? WHERE id = 1', [nextRevision, JSON.stringify(next)]);
      this.db.run('INSERT INTO inventory_audit (revision, issuer_id, created_at, change_summary) VALUES (?, ?, ?, ?)', [
        nextRevision, user.IssuerID, new Date().toISOString(), changed.join(','),
      ]);
    });
    return this.getState();
  }

  async importState(user: AdminUser, incoming: unknown): Promise<{ revision: number; state: InventoryState }> {
    if (user.IssuerID !== 'ADM001') throw new Error('Only the superior administrator may import inventory data.');
    if (!isRecord(incoming)) throw new Error('Import payload must be an object.');
    await this.write(() => {
      const row = this.queryOne('SELECT revision, payload FROM inventory_state WHERE id = 1');
      if (!row) throw new Error('Inventory state has not been initialized.');
      const revision = Number(row.revision);
      const current = JSON.parse(String(row.payload)) as InventoryState;
      current.admins = this.listUsers();
      const next = { ...current, ...incoming, admins: current.admins } as InventoryState;
      for (const stateRow of STATE_ROWS) keyed(next[stateRow.name], stateRow.key, stateRow.name);
      for (const item of next.stockItems) {
        if (typeof item.Qty !== 'number' || !Number.isFinite(item.Qty) || item.Qty < 0) {
          throw new Error('Imported stock quantities must be finite and non-negative.');
        }
      }
      const nextRevision = revision + 1;
      this.db.run('UPDATE inventory_state SET revision = ?, payload = ? WHERE id = 1', [nextRevision, JSON.stringify(next)]);
      this.db.run('INSERT INTO inventory_audit (revision, issuer_id, created_at, change_summary) VALUES (?, ?, ?, ?)', [
        nextRevision, user.IssuerID, new Date().toISOString(), 'admin import',
      ]);
    });
    return this.getState();
  }
}

function extractDocItemIds(doc: Record<string, unknown>): string[] {
  if (!Array.isArray(doc.items)) return [];
  const ids: string[] = [];
  for (const item of doc.items) {
    if (isRecord(item) && typeof item.ItemID === 'string' && item.ItemID) {
      ids.push(item.ItemID);
    }
  }
  return ids;
}

function collectActiveTimedAdjustmentItemIds(requests: StockAdjustmentRequest[], issuerId: string): Set<string> {
  const ids = new Set<string>();
  const now = Date.now();
  for (const req of requests || []) {
    if (req?.status !== 'TIMED_ACCESS_GRANTED' || !req.timedAccessWindow?.isActive) continue;
    const assigned = req.requesterId === issuerId || req.timedAccessWindow.grantedToIssuerId === issuerId;
    if (!assigned) continue;
    const endMs = new Date(req.timedAccessWindow.endTime).getTime();
    if (!Number.isFinite(endMs) || endMs <= now) continue;
    for (const item of req.items || []) {
      if (item?.ItemID && !item.isAdjusted) ids.add(item.ItemID);
    }
  }
  return ids;
}

function sanitizeAdjustmentRequestSubmission(
  request: Record<string, unknown>,
  user: AdminUser
): StockAdjustmentRequest {
  if (request.status !== 'PENDING') {
    throw new Error('New adjustment requests must start in the PENDING state.');
  }
  if (
    typeof request.id !== 'string' ||
    !request.id.trim() ||
    typeof request.createdAt !== 'string' ||
    typeof request.requestTitle !== 'string' ||
    !Array.isArray(request.items) ||
    request.items.length === 0 ||
    !request.items.every(isStockAdjustmentRequestItem)
  ) {
    throw new Error('A valid adjustment request with at least one valid item is required.');
  }

  const items = request.items.map((item) => ({
    ItemID: item.ItemID,
    ItemName: item.ItemName,
    Category: item.Category,
    CurrentSystemQty: item.CurrentSystemQty,
    ProposedPhysicalQty: item.ProposedPhysicalQty,
    VarianceQty: item.VarianceQty,
    Unit: item.Unit,
    ...(item.UnitPrice !== undefined ? { UnitPrice: item.UnitPrice } : {}),
    ...(item.Currency !== undefined ? { Currency: item.Currency } : {}),
    ...(item.BaseCurrency !== undefined ? { BaseCurrency: item.BaseCurrency } : {}),
    ...(item.NormalizedUnitPrice !== undefined ? { NormalizedUnitPrice: item.NormalizedUnitPrice } : {}),
    ...(item.TotalVarianceCost !== undefined ? { TotalVarianceCost: item.TotalVarianceCost } : {}),
    ...(item.NormalizedVarianceCost !== undefined ? { NormalizedVarianceCost: item.NormalizedVarianceCost } : {}),
    ReasonCode: item.ReasonCode,
    ReasonLabel: item.ReasonLabel,
    CountRef: item.CountRef,
    Notes: item.Notes,
  }));

  return {
    id: request.id,
    createdAt: request.createdAt,
    requesterId: user.IssuerID,
    requesterName: user.IssuerName,
    requesterRole: user.Role,
    requestTitle: request.requestTitle,
    status: 'PENDING',
    items,
  };
}

function isStockAdjustmentRequestItem(value: unknown): value is StockAdjustmentRequestItem {
  if (!isRecord(value)) return false;
  const validCategories = ['Stationery', 'Cleaning', 'General'];
  const validReasons = ['COUNT_DISCREPANCY', 'DAMAGED_STOCK', 'EXPIRED_OBSOLETE', 'AUDIT_CORRECTION', 'FOUND_STOCK'];
  const requiredStrings = ['ItemID', 'ItemName', 'Unit', 'ReasonLabel', 'CountRef', 'Notes'];
  const requiredNumbers = ['CurrentSystemQty', 'ProposedPhysicalQty', 'VarianceQty'];
  if (
    requiredStrings.some((key) => typeof value[key] !== 'string') ||
    requiredNumbers.some((key) => typeof value[key] !== 'number' || !Number.isFinite(value[key])) ||
    !validCategories.includes(String(value.Category)) ||
    !validReasons.includes(String(value.ReasonCode))
  ) {
    return false;
  }
  const optionalNumbers = ['UnitPrice', 'NormalizedUnitPrice', 'TotalVarianceCost', 'NormalizedVarianceCost'];
  if (optionalNumbers.some((key) => value[key] !== undefined && (typeof value[key] !== 'number' || !Number.isFinite(value[key])))) {
    return false;
  }
  return (
    (value.Currency === undefined || value.Currency === 'USD' || value.Currency === 'ZWG') &&
    (value.BaseCurrency === undefined || value.BaseCurrency === 'USD' || value.BaseCurrency === 'ZWG') &&
    (value.isAdjusted === undefined || typeof value.isAdjusted === 'boolean') &&
    (value.adjustedAt === undefined || typeof value.adjustedAt === 'string') &&
    (value.voucherNumber === undefined || typeof value.voucherNumber === 'string')
  );
}

function assertActor(user: AdminUser, records: Record<string, unknown>[], actorKeys: string[]): void {
  for (const record of records) {
    const actor = actorKeys.map((key) => record[key]).find((value) => typeof value === 'string');
    if (actor !== user.IssuerID) throw new Error('Transaction issuer does not match the authenticated session.');
  }
}

export function verifyUser(user: AdminUser | null): user is AdminUser {
  return Boolean(user?.Active);
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
