# Security Summary

## Architecture & Migration Overview
- **Zero-SQLite Cloud Firestore Architecture**: All legacy SQLite dependencies, `.sqlite`/`.wasm` binaries, SQL bridge utilities, and Express SQLite routes (`server/inventoryBackend.ts`, `src/api/inventoryApi.ts`, `src/utils/sqliteBridge.ts`, `public/sql-wasm*.wasm`) were permanently removed.
- **Persistent Multi-Tab Offline Cache**: `src/firebase.ts` and `src/firebase.js` initialize Firebase Authentication (`getAuth`) and Cloud Firestore (`initializeFirestore`) for project `inventorysystem` (database ID `ai-studio-inventorysystem-e4953939-c02e-42f3-bd45-f12b44178682`) and deploy the PWA to the `pexinventory` Hosting site, with `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` keeping the PWA operational offline and syncing automatically on reconnect.
- **Atomic Transactions & Real-Time Listeners**: `src/services/firestoreInventory.ts` uses `onSnapshot` listeners for live updates across `products`, `users`, `stock_movements`, `departments`, `managers`, `issued_documents`, `received_documents`, `adjustment_documents`, `adjustment_requests`, and `backups`, and enforces `runTransaction` for all stock receipts (`IN`), departmental issues (`OUT`), and physical count reconciliations (`ADJUSTMENT`) so concurrent edits never produce negative or miscounted balances. Every write attaches `auth.currentUser.uid` and `serverTimestamp()`.
- **Fail-Closed Firestore Security Rules (`firestore.rules`)**:
  - Global default-deny catch-all (`match /{document=**} { allow read, write: if false; }`) with zero open reads or writes.
  - `users/{userId}` restricts reads to the profile owner or active `Superior Admin`, limits self-registration to `Staff`/`Operator` (or atomic singleton bootstrap via `settings/bootstrap` + `getAfter`), allows profile owners to update only `displayName` and `updatedAt` (blocking self-escalation of `role`, `active`, or `permissions`), and disables client deletes (`allow delete: if false;`).
  - `products/{productId}` validates `quantity >= 0`, `minStockLevel >= 0`, category allowlist, `updatedBy == request.auth.uid`, and `updatedAt == request.time`, while restricting product deletion strictly to `isSuperiorAdmin()`.
  - `stock_movements/{movementId}` and voucher collections (`issued_documents`, `received_documents`, `adjustment_documents`) enforce `performedBy`/`createdBy == request.auth.uid`, `timestamp`/`createdAt == request.time`, and strict append-only immutability (`allow update, delete: if false;`).
- **Server-Side AI Proxy Authentication (`server.ts`)**: `POST /api/ai-insights` and `POST /api/ai/category-reorder-forecast` require an `Authorization: Bearer <idToken>` header, verify the Firebase ID token server-side via Firebase Identity Toolkit `accounts:lookup`, and keep `GEMINI_API_KEY` exclusively on the server (never exposed via `VITE_*`).
- **Secrets Hygiene & Automated CI/CD**:
  - `.gitignore` excludes `.env`, `.env.*`, `*.sqlite`, `*.db`, `*firebase-adminsdk*.json`, and `firebase-applet-config.json`.
  - All client Firebase settings load from `import.meta.env.VITE_FIREBASE_*` (documented in `.env.example`), with local-only Vite fallback when building in AI Studio.
  - `.firebaserc`, `firebase.json` (configured for `dist/` PWA SPA rewrites, `no-cache` headers for `sw.js`/`registerSW.js`/`index.html`, and named Firestore database rules), and `.github/workflows/firebase-hosting.yml` automate build, Firebase Hosting deployment, and Firestore Security Rules deployment via GitHub Repository Secrets.

---

## PoC Verification

### 1. Security Rules Lint & Schema Verification
- Executed `npx eslint firestore.rules` with `@firebase/eslint-plugin-security-rules`: exited with code `0` (zero warnings or rule errors).
- Executed `src/utils/__tests__/firestore.rules.test.ts` validating `security_spec.md` Dirty Dozen invariants and verifying every collection in `firebase-blueprint.json` has an explicit hardened match block in `firestore.rules`: passed.

### 2. Automated Unit & Security Test Suite
- Executed `npx tsx --test src/utils/__tests__/*.test.ts`:
  - **16 suites / 28 top-level test blocks / 64 assertions**: `64 pass, 0 fail`.
  - Covers `firestore.rules` invariants, `RealtimeSyncService` unauthenticated guard & offline drain retry/discard logic (`realtimeSyncAuth.test.ts`, `syncProgress.test.ts`), RBAC permissions (`ADM001` & `userPermissions.test.ts`), PDF voucher safeguards, demand prediction, and CSV/Excel stock import validation.

### 3. Codebase Hygiene, Typecheck & Production Build
- Repository grep checks confirmed zero `.sqlite`/`.wasm`/`sql.js`/`better-sqlite3`/`sqlite3`/`window.confirm`/`alert()` remnants in `src/`, `electron/`, `server.ts`, or `*.md`, and zero hardcoded API keys or service-account credentials in tracked files.
- Co-executed `npm run lint` (`tsc --noEmit`) and production Vite PWA build (`npm run build`): both succeeded with exit code `0`.

### 4. Live Server & Endpoint Authorization Verification (Port 3000)
Verified against the running Express + Vite server (`http://localhost:3000`):
- `GET /` -> HTTP `200`
- `GET /api/health` -> HTTP `200` (`{"status":"ok","authProvider":"firebase","geminiConfigured":true,"model":"gemini-4-hydrogen"}`)
- `POST /api/ai-insights` (unauthenticated) -> HTTP `401` (`{"error":"Firebase authentication required."}`)
- `POST /api/ai/category-reorder-forecast` (unauthenticated) -> HTTP `401` (`{"error":"Firebase authentication required."}`)
