import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  withSecondaryAuth,
} from '../firebase';
import type {
  AdjustmentDocument,
  AdjustmentReasonCode,
  AdminUser,
  BackupSnapshot,
  CurrencyCode,
  Department,
  IssuedDocument,
  Manager,
  MovementLogEntry,
  MovementStatus,
  MovementType,
  ReceivedDocument,
  StockAdjustmentRequest,
  StockItem,
  UserPermissions,
} from '../types';
import {
  INITIAL_ADJUSTMENT_REQUESTS,
  INITIAL_DEPARTMENTS,
  INITIAL_LOGS,
  INITIAL_MANAGERS,
  INITIAL_STOCK,
} from '../data/initialData';
import {
  createAllPermissions,
  getDefaultPermissionsForRole,
  sanitizePermissionsInput,
} from '../utils/userPermissions';
import { withFirebaseAuthConfigurationHandling } from '../utils/firebaseAuthErrors';
import { getExchangeRate, normalizePriceAndValue } from '../utils/currencyUtils';

export function sanitizeDocId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-\.]/g, '-');
  return cleaned.slice(0, 120) || `DOC-${Date.now()}`;
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      if (Array.isArray(v)) {
        out[k] = v.map((item) =>
          item && typeof item === 'object' && !(item instanceof Timestamp)
            ? stripUndefined(item as Record<string, unknown>)
            : item
        );
      } else if (
        v !== null &&
        typeof v === 'object' &&
        !(v instanceof Timestamp) &&
        Object.getPrototypeOf(v) === Object.prototype
      ) {
        out[k] = stripUndefined(v as Record<string, unknown>);
      } else {
        out[k] = v;
      }
    }
  }
  return out;
}

function formatTimestampValue(val: unknown): string {
  if (!val) return new Date().toISOString().replace('T', ' ').slice(0, 19);
  if (val instanceof Timestamp) {
    return val.toDate().toISOString().replace('T', ' ').slice(0, 19);
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString().replace('T', ' ').slice(0, 19);
  }
  return String(val);
}

// ============================================================================
// Entity Mappers (Firestore Schema <-> App UI Models)
// ============================================================================

export function userDocToAdminUser(uid: string, data: Record<string, unknown>): AdminUser {
  const issuerId = String(data.issuerId || 'STF001');
  const role = String(data.role || 'Staff');
  return {
    Uid: uid,
    Email: typeof data.email === 'string' ? data.email : undefined,
    IssuerID: issuerId,
    IssuerName: String(data.displayName || 'Paramount User'),
    Role: role,
    Active: data.active !== false,
    Permissions: sanitizePermissionsInput(data.permissions, role, issuerId) || getDefaultPermissionsForRole(role, issuerId),
  };
}

export function productDocToStockItem(docId: string, data: Record<string, unknown>): StockItem {
  const categoryRaw = String(data.category || 'General');
  const category =
    categoryRaw === 'Stationery' || categoryRaw === 'Cleaning' || categoryRaw === 'General'
      ? categoryRaw
      : 'General';

  return {
    ItemID: String(data.sku || docId),
    ItemName: String(data.name || ''),
    Category: category,
    Qty: Number(data.quantity ?? 0),
    ReorderLevel: Number(data.minStockLevel ?? 10),
    Unit: String(data.unit || 'Units'),
    UnitPrice: data.unitPrice !== undefined && data.unitPrice !== null ? Number(data.unitPrice) : undefined,
    Currency: (data.currency === 'ZWG' ? 'ZWG' : data.currency === 'USD' ? 'USD' : undefined) as CurrencyCode | undefined,
    BaseCurrency: (data.baseCurrency === 'ZWG' ? 'ZWG' : data.baseCurrency === 'USD' ? 'USD' : undefined) as CurrencyCode | undefined,
    NormalizedUnitPrice:
      data.normalizedUnitPrice !== undefined && data.normalizedUnitPrice !== null
        ? Number(data.normalizedUnitPrice)
        : undefined,
    TotalValue: data.totalValue !== undefined && data.totalValue !== null ? Number(data.totalValue) : undefined,
    NormalizedTotalValue:
      data.normalizedTotalValue !== undefined && data.normalizedTotalValue !== null
        ? Number(data.normalizedTotalValue)
        : undefined,
    Location: typeof data.location === 'string' ? data.location : undefined,
    UpdatedAt: data.updatedAt ? formatTimestampValue(data.updatedAt) : undefined,
    Version: data.version !== undefined ? Number(data.version) : undefined,
    LastUpdatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
    SupplierName: typeof data.supplierName === 'string' ? data.supplierName : undefined,
    LastSupplier: typeof data.lastSupplier === 'string' ? data.lastSupplier : undefined,
    LastReceivedDate: typeof data.lastReceivedDate === 'string' ? data.lastReceivedDate : undefined,
    Description: typeof data.description === 'string' ? data.description : undefined,
  };
}

export function stockItemToProductDoc(
  item: StockItem,
  uid: string,
  existingCreatedBy?: string
): Record<string, unknown> {
  const sku = sanitizeDocId(item.ItemID);
  return stripUndefined({
    sku,
    name: item.ItemName.trim().slice(0, 200),
    category: item.Category,
    quantity: Math.max(0, Number(item.Qty) || 0),
    unit: (item.Unit || 'Units').trim().slice(0, 40),
    minStockLevel: Math.max(0, Number(item.ReorderLevel) || 0),
    unitPrice: item.UnitPrice !== undefined ? Math.max(0, Number(item.UnitPrice) || 0) : undefined,
    currency: item.Currency,
    baseCurrency: item.BaseCurrency,
    normalizedUnitPrice: item.NormalizedUnitPrice,
    totalValue: item.TotalValue,
    normalizedTotalValue: item.NormalizedTotalValue,
    location: item.Location?.slice(0, 120),
    version: (item.Version ?? 0) + 1,
    supplierName: item.SupplierName?.slice(0, 160),
    lastSupplier: item.LastSupplier?.slice(0, 160),
    lastReceivedDate: item.LastReceivedDate?.slice(0, 64),
    description: item.Description?.slice(0, 500),
    createdBy: existingCreatedBy || uid,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });
}

function mapMovementTypeFromDb(type: unknown): MovementType {
  if (type === 'IN' || type === 'DELIVERY') return 'DELIVERY';
  if (type === 'OUT' || type === 'ISSUE') return 'ISSUE';
  return 'ADJUSTMENT';
}

function mapMovementTypeToDb(type: MovementType): 'IN' | 'OUT' | 'ADJUSTMENT' {
  if (type === 'DELIVERY') return 'IN';
  if (type === 'ISSUE') return 'OUT';
  return 'ADJUSTMENT';
}

export function movementDocToEntry(docId: string, data: Record<string, unknown>): MovementLogEntry {
  const uiType = mapMovementTypeFromDb(data.type);
  const qtyChange = Number(data.quantityChange ?? 0);
  return {
    id: String(data.id || docId),
    Timestamp: typeof data.clientTimestamp === 'string' && data.clientTimestamp
      ? data.clientTimestamp
      : formatTimestampValue(data.timestamp),
    Type: uiType,
    ItemID: String(data.productId || ''),
    ItemName: String(data.itemName || ''),
    Qty: uiType === 'ADJUSTMENT' ? qtyChange : Math.abs(qtyChange),
    DeptID: String(data.deptId || 'N/A'),
    DeptName: String(data.deptName || data.reason || 'General'),
    DeptHead: String(data.deptHead || 'N/A'),
    DeptEmail: String(data.deptEmail || 'N/A'),
    IssuerID: String(data.issuerId || 'SYSTEM'),
    IssuerName: typeof data.issuerName === 'string' ? data.issuerName : undefined,
    SupplierName: typeof data.supplierName === 'string' ? data.supplierName : undefined,
    IssueSlipFileName: typeof data.issueSlipFileName === 'string' ? data.issueSlipFileName : undefined,
    DocumentRef: typeof data.documentRef === 'string' ? data.documentRef : undefined,
    Status: (data.status as MovementStatus) || 'Completed',
    AdjustmentReason: typeof data.adjustmentReason === 'string' ? data.adjustmentReason : undefined,
    DiscrepancyReason: typeof data.discrepancyReason === 'string' ? data.discrepancyReason : undefined,
    DiscrepancyNotes: typeof data.discrepancyNotes === 'string' ? data.discrepancyNotes : undefined,
    CountRef: typeof data.countRef === 'string' ? data.countRef : undefined,
    PreviousQty: data.previousQty !== undefined ? Number(data.previousQty) : undefined,
    NewQty: data.newQty !== undefined ? Number(data.newQty) : undefined,
    UnitPrice: data.unitPrice !== undefined ? Number(data.unitPrice) : undefined,
    Currency: data.currency as CurrencyCode | undefined,
    BaseCurrency: data.baseCurrency as CurrencyCode | undefined,
    NormalizedUnitPrice: data.normalizedUnitPrice !== undefined ? Number(data.normalizedUnitPrice) : undefined,
    TotalValue: data.totalValue !== undefined ? Number(data.totalValue) : undefined,
    NormalizedTotalValue: data.normalizedTotalValue !== undefined ? Number(data.normalizedTotalValue) : undefined,
  };
}

export function buildMovementDocPayload(params: {
  id: string;
  productId: string;
  itemName: string;
  type: MovementType;
  quantityChange: number;
  previousQty: number;
  newQty: number;
  reason: string;
  uid: string;
  clientTimestamp?: string;
  deptId?: string;
  deptName?: string;
  deptHead?: string;
  deptEmail?: string;
  issuerId?: string;
  issuerName?: string;
  supplierName?: string;
  issueSlipFileName?: string;
  documentRef?: string;
  status?: MovementStatus;
  adjustmentReason?: string;
  discrepancyReason?: string;
  discrepancyNotes?: string;
  countRef?: string;
  unitPrice?: number;
  currency?: CurrencyCode;
  baseCurrency?: CurrencyCode;
  normalizedUnitPrice?: number;
  totalValue?: number;
  normalizedTotalValue?: number;
}): Record<string, unknown> {
  return stripUndefined({
    id: sanitizeDocId(params.id),
    productId: sanitizeDocId(params.productId),
    itemName: params.itemName.slice(0, 200),
    type: mapMovementTypeToDb(params.type),
    quantityChange: Number(params.quantityChange),
    previousQty: Math.max(0, Number(params.previousQty)),
    newQty: Math.max(0, Number(params.newQty)),
    reason: params.reason.slice(0, 300),
    performedBy: params.uid,
    timestamp: serverTimestamp(),
    clientTimestamp: params.clientTimestamp?.slice(0, 64),
    deptId: params.deptId?.slice(0, 64),
    deptName: params.deptName?.slice(0, 120),
    deptHead: params.deptHead?.slice(0, 120),
    deptEmail: params.deptEmail?.slice(0, 254),
    issuerId: params.issuerId?.slice(0, 64),
    issuerName: params.issuerName?.slice(0, 120),
    supplierName: params.supplierName?.slice(0, 160),
    issueSlipFileName: params.issueSlipFileName?.slice(0, 200),
    documentRef: params.documentRef?.slice(0, 120),
    status: params.status || 'Completed',
    adjustmentReason: params.adjustmentReason?.slice(0, 120),
    discrepancyReason: params.discrepancyReason?.slice(0, 120),
    discrepancyNotes: params.discrepancyNotes?.slice(0, 500),
    countRef: params.countRef?.slice(0, 120),
    unitPrice: params.unitPrice,
    currency: params.currency,
    baseCurrency: params.baseCurrency,
    normalizedUnitPrice: params.normalizedUnitPrice,
    totalValue: params.totalValue,
    normalizedTotalValue: params.normalizedTotalValue,
  });
}

// ============================================================================
// Authentication & User Profile Management
// ============================================================================

export function resolveEmailFromIdentifier(identifier: string): string {
  const clean = identifier.trim();
  if (clean.includes('@')) return clean.toLowerCase();
  return `${clean.toLowerCase()}@paramountexports.local`;
}

export async function fetchUserProfile(fbUser: FirebaseUser): Promise<AdminUser> {
  const userRef = doc(db, 'users', fbUser.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return userDocToAdminUser(fbUser.uid, snap.data() as Record<string, unknown>);
    }

    // Profile not yet created (e.g. brand new Firebase Auth account) -> check bootstrap lock
    const bootstrapRef = doc(db, 'settings', 'bootstrap');
    const bootstrapSnap = await getDoc(bootstrapRef);
    const shouldBootstrapAdmin = !bootstrapSnap.exists();
    const role = shouldBootstrapAdmin ? 'Superior Admin' : 'Staff';
    const issuerId = shouldBootstrapAdmin
      ? 'ADM001'
      : `STF${fbUser.uid.slice(0, 4).toUpperCase()}`;
    const displayName = fbUser.displayName || fbUser.email?.split('@')[0] || 'Paramount User';
    const permissions = shouldBootstrapAdmin
      ? createAllPermissions(true)
      : getDefaultPermissionsForRole(role, issuerId);

    const batch = writeBatch(db);
    if (shouldBootstrapAdmin) {
      batch.set(bootstrapRef, {
        ownerUid: fbUser.uid,
        initializedAt: serverTimestamp(),
      });
    }
    batch.set(userRef, {
      uid: fbUser.uid,
      email: fbUser.email || resolveEmailFromIdentifier(issuerId),
      displayName,
      role,
      issuerId,
      active: true,
      permissions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      Uid: fbUser.uid,
      Email: fbUser.email || undefined,
      IssuerID: issuerId,
      IssuerName: displayName,
      Role: role,
      Active: true,
      Permissions: permissions,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
  }
}

export async function signInFirebaseUser(identifier: string, password: string): Promise<AdminUser> {
  const email = resolveEmailFromIdentifier(identifier);
  const credential = await withFirebaseAuthConfigurationHandling(() =>
    signInWithEmailAndPassword(auth, email, password)
  );
  const profile = await fetchUserProfile(credential.user);
  if (!profile.Active) {
    await signOut(auth);
    throw new Error('This account has been deactivated by the Superior Administrator.');
  }
  return profile;
}

export async function registerFirebaseAccount(params: {
  email: string;
  displayName: string;
  password: string;
  roleTitle?: string;
}): Promise<AdminUser> {
  const email = params.email.trim().toLowerCase();
  const displayName = params.displayName.trim();
  const cred = await withFirebaseAuthConfigurationHandling(() =>
    createUserWithEmailAndPassword(auth, email, params.password)
  );
  await updateProfile(cred.user, { displayName }).catch(() => {});

  const bootstrapRef = doc(db, 'settings', 'bootstrap');
  const bootstrapSnap = await getDoc(bootstrapRef);
  const isFirstAdmin = !bootstrapSnap.exists();
  const role = isFirstAdmin ? 'Superior Admin' : 'Staff';
  const issuerId = isFirstAdmin ? 'ADM001' : `STF${cred.user.uid.slice(0, 4).toUpperCase()}`;
  const permissions = isFirstAdmin
    ? createAllPermissions(true)
    : getDefaultPermissionsForRole('Staff', issuerId);

  const batch = writeBatch(db);
  if (isFirstAdmin) {
    batch.set(bootstrapRef, {
      ownerUid: cred.user.uid,
      initializedAt: serverTimestamp(),
    });
  }
  batch.set(doc(db, 'users', cred.user.uid), {
    uid: cred.user.uid,
    email,
    displayName,
    role,
    issuerId,
    active: true,
    permissions,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  return {
    Uid: cred.user.uid,
    Email: email,
    IssuerID: issuerId,
    IssuerName: displayName,
    Role: role,
    Active: true,
    Permissions: permissions,
  };
}

export async function signOutFirebaseUser(): Promise<void> {
  await signOut(auth);
}

export async function changeOwnFirebasePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No active authenticated Email/Password session found.');
  }
  const cred = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, cred);
  await updatePassword(user, newPassword);
}

export async function provisionStaffAccount(
  adminData: AdminUser,
  password: string
): Promise<AdminUser> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid) throw new Error('Superior Admin authentication required.');
  const email = (adminData.Email || resolveEmailFromIdentifier(adminData.IssuerID)).toLowerCase();
  const permissions =
    sanitizePermissionsInput(adminData.Permissions, adminData.Role, adminData.IssuerID) ||
    getDefaultPermissionsForRole(adminData.Role, adminData.IssuerID);

  const newUid = await withSecondaryAuth(async (secondaryAuth) => {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, password);
    await updateProfile(cred.user, { displayName: adminData.IssuerName }).catch(() => {});
    return cred.user.uid;
  });

  try {
    await setDoc(doc(db, 'users', newUid), {
      uid: newUid,
      email,
      displayName: adminData.IssuerName.trim().slice(0, 120),
      role: adminData.Role,
      issuerId: adminData.IssuerID.trim().toUpperCase(),
      active: adminData.Active !== false,
      permissions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${newUid}`);
  }

  return {
    ...adminData,
    Uid: newUid,
    Email: email,
    Permissions: permissions,
  };
}

export async function updateFirestoreUserProfile(adminData: AdminUser): Promise<AdminUser> {
  const targetUid = adminData.Uid || sanitizeDocId(adminData.IssuerID);
  const permissions =
    sanitizePermissionsInput(adminData.Permissions, adminData.Role, adminData.IssuerID) ||
    getDefaultPermissionsForRole(adminData.Role, adminData.IssuerID);

  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'users', targetUid);
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('User profile document does not exist in Firestore.');
      }
      const existingData = snap.data();
      tx.update(ref, {
        uid: existingData.uid,
        email: adminData.Email || existingData.email,
        displayName: adminData.IssuerName.trim().slice(0, 120),
        role: adminData.IssuerID === 'ADM001' ? 'Superior Admin' : adminData.Role,
        issuerId: adminData.IssuerID.trim().toUpperCase(),
        active: adminData.IssuerID === 'ADM001' ? true : adminData.Active,
        permissions: adminData.IssuerID === 'ADM001' ? createAllPermissions(true) : permissions,
        createdAt: existingData.createdAt,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }

  return {
    ...adminData,
    Uid: targetUid,
    Permissions: adminData.IssuerID === 'ADM001' ? createAllPermissions(true) : permissions,
  };
}

export async function deactivateFirestoreUser(adminData: AdminUser): Promise<void> {
  if (adminData.IssuerID === 'ADM001') {
    throw new Error('Superior Admin (ADM001) cannot be deactivated.');
  }
  await updateFirestoreUserProfile({ ...adminData, Active: false });
}

export async function sendStaffPasswordReset(email: string): Promise<void> {
  if (!email || !email.includes('@')) {
    throw new Error('A valid user email address is required to send a password reset email.');
  }
  await sendPasswordResetEmail(auth, email);
}

// ============================================================================
// Initial Catalog Seeding (Idempotent, Runs Once for First Superior Admin)
// ============================================================================

export async function seedInitialCatalogIfEmpty(uid: string): Promise<void> {
  const seedSentinelRef = doc(db, 'settings', 'catalog_seeded_v1');
  try {
    const sentinelSnap = await getDoc(seedSentinelRef);
    const existingProductsSnap = await getDocs(query(collection(db, 'products'), limit(500)));
    if (sentinelSnap.exists() && !existingProductsSnap.empty) return;
    const existingProductIds = new Set(existingProductsSnap.docs.map((productDoc) => productDoc.id));

    const batch = writeBatch(db);
    for (const item of INITIAL_STOCK) {
      const id = sanitizeDocId(item.ItemID);
      if (existingProductIds.has(id)) continue;
      batch.set(doc(db, 'products', id), stockItemToProductDoc(item, uid, uid));
    }
    for (const dept of INITIAL_DEPARTMENTS) {
      const id = sanitizeDocId(dept.DeptID);
      batch.set(
        doc(db, 'departments', id),
        stripUndefined({
          deptId: dept.DeptID,
          deptName: dept.DeptName,
          deptHeadName: dept.DeptHeadName,
          deptHeadEmail: dept.DeptHeadEmail,
          monthlyBudgetUnits: dept.monthlyBudgetUnits,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        })
      );
    }
    for (const mgr of INITIAL_MANAGERS) {
      const id = sanitizeDocId(mgr.ManagerID);
      batch.set(
        doc(db, 'managers', id),
        stripUndefined({
          managerId: mgr.ManagerID,
          managerName: mgr.ManagerName,
          email: mgr.Email,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        })
      );
    }
    for (const log of INITIAL_LOGS) {
      const id = sanitizeDocId(log.id);
      const quantityChange = log.Type === 'ISSUE' ? -Math.abs(log.Qty) : log.Qty;
      const previousQty =
        log.PreviousQty ??
        (log.Type === 'ISSUE'
          ? Math.abs(log.Qty)
          : log.Type === 'ADJUSTMENT' && log.Qty < 0
            ? Math.abs(log.Qty)
            : 0);
      batch.set(
        doc(db, 'stock_movements', id),
        buildMovementDocPayload({
          id,
          productId: log.ItemID,
          itemName: log.ItemName,
          type: log.Type,
          quantityChange,
          previousQty,
          newQty: log.NewQty ?? Math.max(0, previousQty + quantityChange),
          reason: log.DeptName || 'Initial Inventory Seed',
          uid,
          clientTimestamp: log.Timestamp,
          deptId: log.DeptID,
          deptName: log.DeptName,
          deptHead: log.DeptHead,
          deptEmail: log.DeptEmail,
          issuerId: log.IssuerID,
          issuerName: log.IssuerName,
          supplierName: log.SupplierName,
          documentRef: log.DocumentRef,
          status: log.Status,
        })
      );
    }
    for (const req of INITIAL_ADJUSTMENT_REQUESTS) {
      const id = sanitizeDocId(req.id);
      batch.set(
        doc(db, 'adjustment_requests', id),
        stripUndefined({
          id,
          createdAt: req.createdAt,
          requesterId: req.requesterId,
          requesterName: req.requesterName,
          requesterRole: req.requesterRole,
          requesterUid: uid,
          requestTitle: req.requestTitle,
          status: req.status,
          items: req.items,
          updatedAt: serverTimestamp(),
        })
      );
    }
    batch.set(seedSentinelRef, {
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    console.warn('[FirestoreInventory] Seed skipped or permission constrained:', err);
  }
}

// ============================================================================
// Real-Time onSnapshot Subscriptions (Auth-Gated & Bounded)
// ============================================================================

export interface FirestoreInventoryCallbacks {
  onStockItems: (items: StockItem[]) => void;
  onMovementLogs: (logs: MovementLogEntry[]) => void;
  onDepartments: (depts: Department[]) => void;
  onManagers: (mgrs: Manager[]) => void;
  onIssuedDocs: (docs: IssuedDocument[]) => void;
  onReceivedDocs: (docs: ReceivedDocument[]) => void;
  onAdjustmentDocs: (docs: AdjustmentDocument[]) => void;
  onAdjustmentRequests: (reqs: StockAdjustmentRequest[]) => void;
  onUsers: (users: AdminUser[]) => void;
  onBackups: (backups: BackupSnapshot[]) => void;
  onError?: (err: unknown) => void;
}

export function subscribeToInventoryCollections(
  isSuperiorAdmin: boolean,
  callbacks: FirestoreInventoryCallbacks
): () => void {
  if (!auth.currentUser) {
    return () => {};
  }

  const unsubscribers: Unsubscribe[] = [];

  const listen = (
    q: ReturnType<typeof query>,
    pathLabel: string,
    handler: (docs: Array<{ id: string; data: Record<string, unknown> }>) => void
  ) => {
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({
          id: d.id,
          data: d.data() as Record<string, unknown>,
        }));
        handler(rows);
      },
      (err) => {
        callbacks.onError?.(err);
        try {
          handleFirestoreError(err, OperationType.LIST, pathLabel);
        } catch {
          // Error already logged cleanly via handleFirestoreError
        }
      }
    );
    unsubscribers.push(unsub);
  };

  listen(query(collection(db, 'products'), limit(500)), 'products', (rows) => {
    callbacks.onStockItems(rows.map((r) => productDocToStockItem(r.id, r.data)));
  });

  listen(
    query(collection(db, 'stock_movements'), orderBy('timestamp', 'desc'), limit(500)),
    'stock_movements',
    (rows) => {
      callbacks.onMovementLogs(rows.map((r) => movementDocToEntry(r.id, r.data)));
    }
  );

  listen(query(collection(db, 'departments'), limit(200)), 'departments', (rows) => {
    callbacks.onDepartments(
      rows.map((r) => ({
        DeptID: String(r.data.deptId || r.id),
        DeptName: String(r.data.deptName || ''),
        DeptHeadName: String(r.data.deptHeadName || ''),
        DeptHeadEmail: String(r.data.deptHeadEmail || ''),
        monthlyBudgetUnits:
          r.data.monthlyBudgetUnits !== undefined ? Number(r.data.monthlyBudgetUnits) : undefined,
      }))
    );
  });

  listen(query(collection(db, 'managers'), limit(200)), 'managers', (rows) => {
    callbacks.onManagers(
      rows.map((r) => ({
        ManagerID: String(r.data.managerId || r.id),
        ManagerName: String(r.data.managerName || ''),
        Email: String(r.data.email || ''),
      }))
    );
  });

  listen(
    query(collection(db, 'issued_documents'), orderBy('createdAt', 'desc'), limit(200)),
    'issued_documents',
    (rows) => {
      callbacks.onIssuedDocs(
        rows.map((r) => ({
          ...(r.data as unknown as IssuedDocument),
          slipNumber: String(r.data.slipNumber || r.data.documentNumber || r.id),
          createdAt: undefined,
        }))
      );
    }
  );

  listen(
    query(collection(db, 'received_documents'), orderBy('createdAt', 'desc'), limit(200)),
    'received_documents',
    (rows) => {
      callbacks.onReceivedDocs(
        rows.map((r) => ({
          ...(r.data as unknown as ReceivedDocument),
          voucherNumber: String(r.data.voucherNumber || r.data.documentNumber || r.id),
          createdAt: undefined,
        }))
      );
    }
  );

  listen(
    query(collection(db, 'adjustment_documents'), orderBy('createdAt', 'desc'), limit(200)),
    'adjustment_documents',
    (rows) => {
      callbacks.onAdjustmentDocs(
        rows.map((r) => ({
          ...(r.data as unknown as AdjustmentDocument),
          voucherNumber: String(r.data.voucherNumber || r.data.documentNumber || r.id),
          createdAt: undefined,
        }))
      );
    }
  );

  const requesterUid = auth.currentUser?.uid;
  const adjustmentRequestsQuery = isSuperiorAdmin
    ? query(collection(db, 'adjustment_requests'), orderBy('updatedAt', 'desc'), limit(200))
    : requesterUid
      ? query(
          collection(db, 'adjustment_requests'),
          where('requesterUid', '==', requesterUid),
          limit(200)
        )
      : null;

  if (adjustmentRequestsQuery) {
    listen(adjustmentRequestsQuery, 'adjustment_requests', (rows) => {
      callbacks.onAdjustmentRequests(
        rows.map((r) => ({
          ...(r.data as unknown as StockAdjustmentRequest),
          id: String(r.data.id || r.id),
        }))
      );
    });
  }

  if (isSuperiorAdmin) {
    listen(query(collection(db, 'users'), limit(200)), 'users', (rows) => {
      callbacks.onUsers(rows.map((r) => userDocToAdminUser(r.id, r.data)));
    });

    listen(
      query(collection(db, 'backups'), orderBy('createdAt', 'desc'), limit(100)),
      'backups',
      (rows) => {
        callbacks.onBackups(
          rows.map((r) => ({
            ...(r.data as unknown as BackupSnapshot),
            id: String(r.data.id || r.id),
          }))
        );
      }
    );
  }

  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}

// ============================================================================
// Atomic Firestore Transactions & CRUD Mutations
// ============================================================================

export async function saveProductDoc(item: StockItem): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required to modify products.');
  const docId = sanitizeDocId(item.ItemID);
  const productRef = doc(db, 'products', docId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(productRef);
      const existingCreatedBy = snap.exists() ? String(snap.data().createdBy || uid) : uid;
      const payload = stockItemToProductDoc(item, uid, existingCreatedBy);
      if (snap.exists() && typeof snap.data().lastMovementId === 'string') {
        payload.lastMovementId = snap.data().lastMovementId;
      }
      if (!snap.exists()) {
        payload.createdAt = serverTimestamp();
      }
      tx.set(productRef, payload);
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${docId}`);
  }
}

export async function saveBulkProductDocs(items: StockItem[]): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required to import products.');
  const batch = writeBatch(db);
  for (const item of items) {
    const docId = sanitizeDocId(item.ItemID);
    const payload = stockItemToProductDoc(item, uid, uid);
    payload.createdAt = serverTimestamp();
    batch.set(doc(db, 'products', docId), payload);
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'products');
  }
}

export async function deleteProductDoc(itemId: string): Promise<void> {
  const docId = sanitizeDocId(itemId);
  try {
    await deleteDoc(doc(db, 'products', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${docId}`);
  }
}

export async function executeDeliveryTransaction(params: {
  deliveries: Array<{
    itemId: string;
    addQty: number;
    supplier?: string;
    unitPrice?: number;
    currency?: CurrencyCode;
  }>;
  receivedDoc: ReceivedDocument;
  movementLogs: MovementLogEntry[];
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required to record deliveries.');

  const dateOnly = new Date().toISOString().slice(0, 10);
  const docId = sanitizeDocId(params.receivedDoc.voucherNumber);

  try {
    await runTransaction(db, async (tx) => {
      // Phase 1: All Firestore reads before any writes
      const snapshots = await Promise.all(
        params.deliveries.map((d) => tx.get(doc(db, 'products', sanitizeDocId(d.itemId))))
      );

      // Phase 2: Atomic writes
      params.deliveries.forEach((d, idx) => {
        const snap = snapshots[idx];
        const log = params.movementLogs[idx];
        if (!snap.exists()) {
          throw new Error(`Product SKU ${d.itemId} does not exist.`);
        }
        const currentData = snap.data();
        const previousQty = Math.max(0, Number(currentData.quantity ?? 0));
        const addQty = Math.max(0, Number(d.addQty));
        const newQty = previousQty + addQty;
        const supplier = d.supplier || params.receivedDoc.SupplierName || currentData.lastSupplier;
        const unitPrice = d.unitPrice && d.unitPrice > 0 ? d.unitPrice : currentData.unitPrice;
        const currency = d.currency || currentData.currency || 'USD';

        tx.update(
          snap.ref,
          stripUndefined({
            quantity: newQty,
            supplierName: supplier,
            lastSupplier: supplier,
            lastReceivedDate: dateOnly,
            unitPrice,
            currency,
            version: Number(currentData.version ?? 0) + 1,
            ...(log ? { lastMovementId: sanitizeDocId(log.id) } : {}),
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          })
        );

        if (log) {
          const logId = sanitizeDocId(log.id);
          tx.set(
            doc(db, 'stock_movements', logId),
            buildMovementDocPayload({
              id: logId,
              productId: d.itemId,
              itemName: String(currentData.name || log.ItemName),
              type: 'DELIVERY',
              quantityChange: addQty,
              previousQty,
              newQty,
              reason: log.DeptName || `Goods Receipt ${params.receivedDoc.voucherNumber}`,
              uid,
              clientTimestamp: log.Timestamp,
              deptId: log.DeptID,
              deptName: log.DeptName,
              deptHead: log.DeptHead,
              deptEmail: log.DeptEmail,
              issuerId: log.IssuerID,
              issuerName: log.IssuerName,
              supplierName: supplier,
              issueSlipFileName: log.IssueSlipFileName,
              documentRef: params.receivedDoc.voucherNumber,
              status: 'Completed',
              unitPrice,
              currency: currency as CurrencyCode,
            })
          );
        }
      });

      tx.set(
        doc(db, 'received_documents', docId),
        stripUndefined({
          ...params.receivedDoc,
          docType: 'DELIVERY',
          documentNumber: params.receivedDoc.voucherNumber,
          createdBy: uid,
          createdAt: serverTimestamp(),
        })
      );
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `received_documents/${docId}`);
  }
}

export async function executeIssueTransaction(params: {
  cart: Array<{ ItemID: string; ItemName: string; Category: string; RequestedQty: number }>;
  issuedDoc: IssuedDocument;
  movementLogs: MovementLogEntry[];
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required to issue stock.');
  const docId = sanitizeDocId(params.issuedDoc.slipNumber);

  try {
    await runTransaction(db, async (tx) => {
      // Phase 1: Reads first
      const snapshots = await Promise.all(
        params.cart.map((c) => tx.get(doc(db, 'products', sanitizeDocId(c.ItemID))))
      );

      // Phase 2: Validate stock balances atomically and write
      params.cart.forEach((c, idx) => {
        const snap = snapshots[idx];
        const log = params.movementLogs[idx];
        if (!snap.exists()) {
          throw new Error(`Product SKU ${c.ItemID} was not found.`);
        }
        const currentData = snap.data();
        const previousQty = Math.max(0, Number(currentData.quantity ?? 0));
        const requested = Math.max(0, Number(c.RequestedQty));
        if (previousQty < requested) {
          throw new Error(
            `Insufficient stock for ${c.ItemName} (${c.ItemID}): available ${previousQty}, requested ${requested}.`
          );
        }
        const newQty = previousQty - requested;

        tx.update(snap.ref, {
          quantity: newQty,
          version: Number(currentData.version ?? 0) + 1,
          ...(log ? { lastMovementId: sanitizeDocId(log.id) } : {}),
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });

        if (log) {
          const logId = sanitizeDocId(log.id);
          tx.set(
            doc(db, 'stock_movements', logId),
            buildMovementDocPayload({
              id: logId,
              productId: c.ItemID,
              itemName: String(currentData.name || c.ItemName),
              type: 'ISSUE',
              quantityChange: -requested,
              previousQty,
              newQty,
              reason: `Issued to ${params.issuedDoc.deptName} (${params.issuedDoc.slipNumber})`,
              uid,
              clientTimestamp: log.Timestamp,
              deptId: log.DeptID,
              deptName: log.DeptName,
              deptHead: log.DeptHead,
              deptEmail: log.DeptEmail,
              issuerId: log.IssuerID,
              issuerName: log.IssuerName,
              issueSlipFileName: log.IssueSlipFileName,
              documentRef: params.issuedDoc.slipNumber,
              status: log.Status,
            })
          );
        }
      });

      tx.set(
        doc(db, 'issued_documents', docId),
        stripUndefined({
          ...params.issuedDoc,
          docType: 'ISSUE',
          documentNumber: params.issuedDoc.slipNumber,
          createdBy: uid,
          createdAt: serverTimestamp(),
        })
      );
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `issued_documents/${docId}`);
  }
}

export async function executeAdjustmentTransaction(params: {
  adjustments: Array<{
    itemId: string;
    physicalQty: number;
    reasonCode: AdjustmentReasonCode;
    reasonLabel: string;
    countRef: string;
    notes: string;
    unitPrice?: number;
    currency?: CurrencyCode;
  }>;
  adjDoc: AdjustmentDocument;
  movementLogs: MovementLogEntry[];
  updatedRequest?: StockAdjustmentRequest | null;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required to adjust stock.');
  const docId = sanitizeDocId(params.adjDoc.voucherNumber);

  try {
    await runTransaction(db, async (tx) => {
      const snapshots = await Promise.all(
        params.adjustments.map((adj) => tx.get(doc(db, 'products', sanitizeDocId(adj.itemId))))
      );

      let reqSnap = null;
      if (params.updatedRequest) {
        reqSnap = await tx.get(doc(db, 'adjustment_requests', sanitizeDocId(params.updatedRequest.id)));
      }

      const rate = getExchangeRate();
      params.adjustments.forEach((adj, idx) => {
        const snap = snapshots[idx];
        const log = params.movementLogs[idx];
        if (!snap.exists()) {
          throw new Error(`Product SKU ${adj.itemId} was not found.`);
        }
        const currentData = snap.data();
        const previousQty = Math.max(0, Number(currentData.quantity ?? 0));
        const newQty = Math.max(0, Number(adj.physicalQty));
        const varianceQty = newQty - previousQty;
        const unitPrice = adj.unitPrice && adj.unitPrice > 0 ? adj.unitPrice : Number(currentData.unitPrice || 0);
        const currency: CurrencyCode = adj.currency || (currentData.currency === 'ZWG' ? 'ZWG' : 'USD');
        const pricing = normalizePriceAndValue(unitPrice, Math.abs(varianceQty), currency, 'USD', rate);

        tx.update(snap.ref, {
          quantity: newQty,
          version: Number(currentData.version ?? 0) + 1,
          ...(log ? { lastMovementId: sanitizeDocId(log.id) } : {}),
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });

        if (log) {
          const logId = sanitizeDocId(log.id);
          tx.set(
            doc(db, 'stock_movements', logId),
            buildMovementDocPayload({
              id: logId,
              productId: adj.itemId,
              itemName: String(currentData.name || log.ItemName),
              type: 'ADJUSTMENT',
              quantityChange: varianceQty,
              previousQty,
              newQty,
              reason: adj.reasonLabel || adj.notes || 'Physical Count Adjustment',
              uid,
              clientTimestamp: log.Timestamp,
              deptId: 'N/A',
              deptName: log.DeptName,
              deptHead: 'N/A',
              deptEmail: 'N/A',
              issuerId: log.IssuerID,
              issuerName: log.IssuerName,
              issueSlipFileName: log.IssueSlipFileName,
              documentRef: params.adjDoc.voucherNumber,
              status: 'Adjusted',
              discrepancyReason: adj.reasonLabel,
              discrepancyNotes: adj.notes,
              countRef: adj.countRef,
              unitPrice: unitPrice > 0 ? unitPrice : undefined,
              currency,
              baseCurrency: 'USD',
              normalizedUnitPrice: pricing.normalizedUnitPrice,
              totalValue: pricing.totalValue,
              normalizedTotalValue: pricing.normalizedTotalValue,
            })
          );
        }
      });

      tx.set(
        doc(db, 'adjustment_documents', docId),
        stripUndefined({
          ...params.adjDoc,
          docType: 'ADJUSTMENT',
          documentNumber: params.adjDoc.voucherNumber,
          createdBy: uid,
          createdAt: serverTimestamp(),
        })
      );

      if (params.updatedRequest && reqSnap?.exists()) {
        tx.update(
          reqSnap.ref,
          stripUndefined({
            ...params.updatedRequest,
            requesterUid: reqSnap.data().requesterUid,
            createdAt: reqSnap.data().createdAt,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `adjustment_documents/${docId}`);
  }
}

export async function saveDepartmentDoc(dept: Department): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const id = sanitizeDocId(dept.DeptID);
  try {
    await setDoc(
      doc(db, 'departments', id),
      stripUndefined({
        deptId: dept.DeptID,
        deptName: dept.DeptName.slice(0, 120),
        deptHeadName: dept.DeptHeadName.slice(0, 120),
        deptHeadEmail: dept.DeptHeadEmail.slice(0, 254),
        monthlyBudgetUnits: dept.monthlyBudgetUnits,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `departments/${id}`);
  }
}

export async function deleteDepartmentDoc(deptId: string): Promise<void> {
  const id = sanitizeDocId(deptId);
  try {
    await deleteDoc(doc(db, 'departments', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `departments/${id}`);
  }
}

export async function saveManagerDoc(mgr: Manager): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const id = sanitizeDocId(mgr.ManagerID);
  try {
    await setDoc(
      doc(db, 'managers', id),
      stripUndefined({
        managerId: mgr.ManagerID,
        managerName: mgr.ManagerName.slice(0, 120),
        email: mgr.Email.slice(0, 254),
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `managers/${id}`);
  }
}

export async function deleteManagerDoc(managerId: string): Promise<void> {
  const id = sanitizeDocId(managerId);
  try {
    await deleteDoc(doc(db, 'managers', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `managers/${id}`);
  }
}

export async function createAdjustmentRequestDoc(req: StockAdjustmentRequest): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const id = sanitizeDocId(req.id);
  try {
    await setDoc(
      doc(db, 'adjustment_requests', id),
      stripUndefined({
        ...req,
        id,
        requesterUid: uid,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `adjustment_requests/${id}`);
  }
}

export async function updateAdjustmentRequestDoc(req: StockAdjustmentRequest): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const id = sanitizeDocId(req.id);
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'adjustment_requests', id);
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const existingData = snap.data();
      tx.update(
        ref,
        stripUndefined({
          ...req,
          id,
          requesterUid: existingData.requesterUid,
          createdAt: existingData.createdAt,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        })
      );
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `adjustment_requests/${id}`);
  }
}

export async function saveBackupSnapshotDoc(snapshot: BackupSnapshot): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeDocId(snapshot.id);
  try {
    await setDoc(
      doc(db, 'backups', id),
      stripUndefined({
        ...snapshot,
        id,
        createdBy: uid,
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('[FirestoreInventory] Backup write skipped or restricted:', err);
  }
}

export async function deleteBackupSnapshotDoc(snapId: string): Promise<void> {
  const id = sanitizeDocId(snapId);
  try {
    await deleteDoc(doc(db, 'backups', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `backups/${id}`);
  }
}

export async function restoreSnapshotPayloadToFirestore(
  payload: BackupSnapshot['payload']
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Authentication required.');
  const batch = writeBatch(db);
  for (const item of payload.stockItems || []) {
    const id = sanitizeDocId(item.ItemID);
    const data = stockItemToProductDoc(item, uid, uid);
    data.createdAt = serverTimestamp();
    batch.set(doc(db, 'products', id), data);
  }
  for (const dept of payload.departments || []) {
    const id = sanitizeDocId(dept.DeptID);
    batch.set(
      doc(db, 'departments', id),
      stripUndefined({
        deptId: dept.DeptID,
        deptName: dept.DeptName,
        deptHeadName: dept.DeptHeadName,
        deptHeadEmail: dept.DeptHeadEmail,
        monthlyBudgetUnits: dept.monthlyBudgetUnits,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      })
    );
  }
  for (const mgr of payload.managers || []) {
    const id = sanitizeDocId(mgr.ManagerID);
    batch.set(
      doc(db, 'managers', id),
      stripUndefined({
        managerId: mgr.ManagerID,
        managerName: mgr.ManagerName,
        email: mgr.Email,
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      })
    );
  }
  await batch.commit();
}
