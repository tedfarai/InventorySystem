# Comprehensive System Design & Architecture Specification
## Paramount Procurement & Inventory Control Management System
### Universal Cross-Platform PWA • Single-Source Cloud Firestore Database • Multi-User Real-Time Collaboration

> **Document Version**: 4.0.0  
> **System Architecture**: Universal Progressive Web App (Windows / macOS / Linux) + Cloud Firestore (`persistentLocalCache` Multi-Tab Persistence) + Firebase Auth + Excel VBA Automated Macro Suite  
> **Standard Compliance**: ISO-9001 Safety Stock Protocol | Two-Man Rule Audit Verification | Transactional Concurrency (`runTransaction`)

---

## 1. Executive Summary & System Overview

The **Paramount Procurement & Inventory Control System** is an enterprise-grade procurement, warehouse inventory simulation, and macro automation platform. It is engineered to:
1. **Eliminate stockouts and ordering delays** through automated reorder threshold calculations and instant requisition processing.
2. **Support Single-Source Centralized Collaboration**: Multiple users across an organization (Procurement Managers, Storekeepers, Superior Admins, and Auditors) work simultaneously against Cloud Firestore (`onSnapshot` real-time listeners + `runTransaction` concurrency guards) while retaining full offline resilience.
3. **Deploy as a Native Desktop App Across All Platforms**: Installable as a standalone Progressive Web Application (PWA) with native window frames on Windows 11/10, macOS, and Linux distributions, as well as Electron desktop builds.
4. **Deliver Seamless Offline Persistence**: Uses Firestore `initializeFirestore` with `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` alongside Workbox precaching and IndexedDB caching.
5. **Bridge Web & Native Microsoft Excel**: Features full spreadsheet emulation with custom ribbons, UserForms, and a downloadable Excel VBA Macro Suite (`.bas`, `.frm`, Ribbon XML).

---

## 2. System Architecture & Persistence Topology

```
+---------------------------------------------------------------------------------------------------+
|                                     CROSS-PLATFORM CLIENT LAYERS                                  |
|   Windows (PWA / Electron)   |   macOS (PWA / Electron)   |   Linux (PWA / Web App)               |
|---------------------------------------------------------------------------------------------------|
|  +------------------------+  +------------------------+  +------------------------------------+  |
|  |  Excel Simulator       |  |  Central Document Vault|  |  Audit Log & Movement Analytics    |  |
|  |  (Worksheets & Forms)  |  |  (Single-Source Files) |  |  (Voucher History & Verification)  |  |
|  +-----------+------------+  +-----------+------------+  +-----------------+------------------+  |
|              |                           |                                 |                      |
|  +-----------v---------------------------v---------------------------------v-------------------+  |
|  |                Real-time Presence Bar, Conflict Prevention & Toast Notification             |  |
|  +---------------------------------------+-----------------------------------------------------+  |
+------------------------------------------|--------------------------------------------------------+
                                           |
+------------------------------------------v--------------------------------------------------------+
|                                    REACT STATE & HOOKS LAYER                                      |
|  - useSqliteProcurement (Optimistic State, Transaction Coordination, Firestore Write-through)       |
|  - usePwaInstall (PWA Installation prompts, BeforeInstallPrompt event, Standalone detection)      |
|  - useKeyboardShortcuts (Quick hotkeys: ?, Alt+S, Alt+I, Alt+D, Alt+R, Ctrl+K, Escape)            |
|  - platformDetector (OS & Browser capability sensing for Windows, Mac, Linux)                    |
+--------------------+-----------------------------------------------------+------------------------+
                     |                                                     |
+--------------------v--------------------+         +----------------------v------------------------+
|       LOCAL OFFLINE CACHE ENGINE        |         |          SINGLE-SOURCE CLOUD DATABASE         |
|  - Firestore persistentLocalCache       |         |  - Firebase Authentication (Email/Password)   |
|    (Multi-Tab IndexedDB Sync)           | <=====> |  - Cloud Firestore (users, products,          |
|  - Workbox App-Shell Precaching         |         |    stock_movements, departments, managers)    |
|  - Automatic local snapshot exports     |         |  - Atomic runTransaction Stock Updates        |
|  - Functional without internet          |         |  - Strict RBAC Firestore Security Rules       |
+-----------------------------------------+         +-----------------------------------------------+
```

---

## 3. Core Cloud Firestore Collections & Security

1. **`users/{uid}`**: Email, displayName, `issuerId` (`ADM001` / staff ID), `role`, granular RBAC permissions, `active` flag, and `createdAt`.
2. **`products/{sku}`**: Inventory SKUs (`sku`, `name`, `category`, `quantity`, `unit`, `minStockLevel`, `createdBy`, `updatedBy`, `updatedAt`). All quantity changes execute inside `runTransaction` ensuring `quantity >= 0`.
3. **`stock_movements/{id}`**: Append-only immutable audit logs (`productId`, `type` `'IN' | 'OUT' | 'ADJUSTMENT'`, `quantityChange`, `previousQty`, `newQty`, `reason`, `performedBy`, `timestamp: serverTimestamp()`). Enforced immutable via `firestore.rules`.
4. **Operational Collections**: `departments`, `managers`, `issued_documents`, `received_documents`, `adjustment_documents`, `adjustment_requests`, `backups`, and `settings/bootstrap`.

---

## 4. Role-Based Access Control & Two-Man Rule Security

| Capability | Staff / Operator | Department Manager | Superior Admin (`ADM001`) |
| :--- | :---: | :---: | :---: |
| Issue Stock (`frmIssueItem`) | Yes | Yes | Yes |
| Receive Deliveries (`frmDelivery`) | Yes | Yes | Yes |
| Request Stock Adjustment | Yes | Yes | Yes |
| **Approve Stock Adjustment** | **No** | **No** | **Yes** |
| Grant Timed Editing Window | **No** | **No** | **Yes** |
| Manage User Accounts & RBAC | No | No | Yes |
| View Shared Document Vault | Yes | Yes | Yes |
| Create & Restore Backups | No | Yes | Yes |

---

## 5. Build, Verification & Deployment

```bash
# 1. Install dependencies
npm install

# 2. Start local development server (Vite + AI proxy with Firebase ID Token verification)
npm run dev

# 3. Compile for production
npm run build

# 4. Automated deployment via GitHub Actions
# Push to main -> builds dist/ with VITE_FIREBASE_* secrets and deploys to Firebase Hosting + Firestore Rules
```
