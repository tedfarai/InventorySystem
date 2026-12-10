# Security Specification & Payload-First Verification (`firestore.rules`)

## 1. Data Invariants
1. **Strict Authentication Gate**: Zero unauthenticated reads or writes are permitted anywhere in Firestore (`request.auth != null`).
2. **Default-Deny Catch-All**: `match /{document=**} { allow read, write: if false; }` rejects any unlisted path.
3. **User Profile & Privilege Escalation Guard (`users/{userId}`)**:
   - Users can read and create their own profile (`request.auth.uid == userId`), strictly defaulting `role` to `'Staff'` unless initializing the singleton bootstrap Superior Admin (`!exists(.../settings/bootstrap)` with atomic `getAfter(.../settings/bootstrap).ownerUid == request.auth.uid`).
   - Users updating their own profile may ONLY change `displayName` and `updatedAt`; `role`, `active`, `permissions`, `issuerId`, `email`, `uid`, and `createdAt` cannot be escalated or modified by non-admins.
   - Only an active `'Superior Admin'` (`isSuperiorAdmin()`) can list/read other user profiles or modify roles/permissions.
   - Client user deletion is unconditionally blocked (`allow delete: if false;`).
4. **Inventory Integrity (`products/{productId}`)**:
   - Every create/update requires `quantity >= 0`, `minStockLevel >= 0`, valid `category` (`Stationery` | `Cleaning` | `General`), `updatedBy == request.auth.uid`, and `updatedAt == request.time`.
   - Deleting a product requires `isSuperiorAdmin()` (matching RBAC rule: `ADM001` only).
5. **Immutable Audit Ledger (`stock_movements/{movementId}`)**:
   - Creation requires `performedBy == request.auth.uid`, `type in ['IN', 'OUT', 'ADJUSTMENT']`, `newQty >= 0`, `previousQty >= 0`, and `timestamp == request.time`.
   - `allow update, delete: if false;` guarantees audit trail immutability.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read on `/products/STN-001` -> `PERMISSION_DENIED`.
2. Unauthenticated write on `/products/STN-001` -> `PERMISSION_DENIED`.
3. Non-admin reading another user's `/users/otherUid` PII document -> `PERMISSION_DENIED`.
4. Non-admin creating `/users/attackerUid` with `role: "Superior Admin"` after bootstrap exists -> `PERMISSION_DENIED`.
5. Non-admin updating own `/users/staffUid` to inject `role: "Superior Admin"` or `permissions.deleteStockItems: true` -> `PERMISSION_DENIED`.
6. Any authenticated user deleting `/users/{userId}` -> `PERMISSION_DENIED`.
7. Authenticated user creating `/products/STN-999` with negative quantity (`quantity: -5`) -> `PERMISSION_DENIED`.
8. Authenticated user updating `/products/STN-001` with spoofed `updatedBy: "someone-else"` -> `PERMISSION_DENIED`.
9. Authenticated user updating `/products/STN-001` with forged client timestamp (`updatedAt != request.time`) -> `PERMISSION_DENIED`.
10. Authenticated user creating `/stock_movements/MV-1` with spoofed `performedBy: "admin-uid"` -> `PERMISSION_DENIED`.
11. Any authenticated user (even Superior Admin) updating `/stock_movements/MV-1` -> `PERMISSION_DENIED`.
12. Any authenticated user (even Superior Admin) deleting `/stock_movements/MV-1` -> `PERMISSION_DENIED`.
