# PWA System Specification: Procurement & Inventory Management Simulator

## 1. Core Architectural Specifications

### A. Offline Resilience & Caching Strategy
- **Service Worker Lifecycle**: Built with `vite-plugin-pwa` and Workbox.
- **Cache-First & NetworkFirst Asset Serving**: HTML, JS bundles, CSS, fonts, icons (`lucide-react`), and app shell assets are precached by Workbox so the app launches instantly even with zero network connectivity. Never caches `/api/*` endpoints.
- **Auto-Update & Versioning**: Registers an auto-update Service Worker flow with `registerType: 'autoUpdate'`, `cleanupOutdatedCaches: true`, and in-app network status telemetry (`OfflineStatusBadge`).

### B. Cloud Firestore & Multi-Tab Persistent Cache
- **Cloud Database & Offline Sync**:
  - **Firebase Authentication** (Email/Password) across web and installed PWA clients.
  - **Cloud Firestore (`initializeFirestore`)** configured with `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` plus browser **IndexedDB (via `idb`)** fallback queuing so transactions work offline across tabs and automatically sync via `runTransaction` and `onSnapshot` when connectivity resumes.
  - Structured collections: `users/{uid}`, `products/{productId}`, `stock_movements/{movementId}`, plus operational stores for departments, managers, documents, adjustment requests, and backup snapshots.
- **Offline Import / Export & File System Access API**:
  - Universal browser `window.showSaveFilePicker()` / `window.showOpenFilePicker()` (with automatic fallback to `<input type="file">` / Blob downloads) for:
    - Direct export to Excel (`.xlsx` via `xlsx` library).
    - Database snapshot `.json` export and import.
    - PDF receipt and audit voucher generation via `jspdf` / `window.print()`.

### C. Native Desktop & Mobile PWA Installability
- **Web App Manifest (`manifest.webmanifest`)**:
  - `display: "standalone"`
  - `orientation: "any"`
  - High-res SVG and PNG icons (`192x192`, `512x512`, maskable).
  - Scope: `"/"` and `start_url: "/"`.
  - Shortcuts for quick actions ("Master Stock", "Stock Adjustment", "Requisitions").
- **In-App Custom Install Prompt**:
  - Intercept the `beforeinstallprompt` event to provide a clean "Install App" button in the UI for desktop and mobile dock icons.

---

## 2. File Tree Blueprint
```
├── public/
│   ├── favicon.svg
│   ├── pwa-192x192.png
│   ├── pwa-512x512.png
│   └── maskable-icon.png
├── src/
│   ├── firebase.ts              # Firebase Auth + Firestore multi-tab persistent cache init
│   ├── services/
│   │   └── firestoreInventory.ts # Firestore runTransaction & onSnapshot service
│   ├── components/
│   │   ├── simulator/           # ExcelSimulator, Spreadsheets, Dialogs, Vouchers
│   │   │   └── tabs/            # MasterStockTab, RequisitionTab, StockAdjustmentTab, etc.
│   │   ├── pwa/
│   │   │   ├── PWAInstallButton.tsx   # Native install banner & prompt handler
│   │   │   └── OfflineStatusBadge.tsx # Visual network & sync indicator
│   ├── db/
│   │   ├── offlineStorage.ts    # IndexedDB offline cache adapter
│   │   └── defaultSeeds.ts      # Default master inventory, departments, bootstrap seeds
│   ├── hooks/
│   │   ├── useSqliteProcurement.ts # Main procurement state & Firestore sync hook
│   │   └── usePwaInstall.ts        # Hook for beforeinstallprompt & offline status
│   ├── types.ts                 # Procurement & inventory TypeScript definitions
│   ├── utils/
│   │   └── pwaExport.ts         # Native File Export & Print Utilities
│   ├── App.tsx                  # Main App with PWA provider & toast containers
│   └── main.tsx                 # Service Worker registration entry
├── firestore.rules              # Role-based Firestore security rules
├── firebase.json                # Firebase Hosting & Firestore configuration
├── vite.config.ts               # Configured with VitePWA & Workbox
├── package.json
└── tsconfig.json
```

---

## 3. Verified Features & Workflows
1. **Master Inventory Sheet**: Real-time quantity balances synced via Firestore `onSnapshot`, reorder level color-coding, unit thresholds, additions, and mutations.
2. **Departmental Requisition Orders (RO)**: Multi-line item requests, stock validation, and issuing status.
3. **Purchase Orders (PO) & GRN Lifecycle**: Supplier allocation, GRN variance calculation, transactional batch inventory replenishment.
4. **Stock Issue Vouchers (SIV)**: Departmental deductions, requisition fulfillment, and voucher numbering.
5. **Stock Adjustment Governance**:
   - Reason coding (Shrinkage, Damage, Expiry, Audit Correction).
   - Time-limited authorized access window with locked request payloads.
   - Automatic batch closure and success confirmations upon final item reconciliation.
6. **Role-Based Access Control (RBAC)**: Superior Admin (`ADM001`), Managers/Supervisors, and Operators enforced via Firebase Auth + Firestore Security Rules.
7. **Offline Resilience**: Full read/write operation via Firestore `persistentLocalCache` and IndexedDB offline queue.
8. **Bulk Stock CSV Import**: Validates required stock columns, category codes, quantities, and duplicate item IDs before committing transactionally to Cloud Firestore.
9. **Executive Demand Prediction**: Uses up to 180 days of issue and negative-adjustment movement history to estimate daily consumption, forecast future demand, and suggest reorder dates using the configured supplier lead time.
