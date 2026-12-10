/**
 * System Design & Architecture Specification Generator
 * Generates and downloads the complete DESIGN.md file detailing all aspects of the application.
 */

export function getSystemDesignMarkdown(): string {
  return `# Comprehensive System Design & Architecture Specification
## Paramount Procurement & Inventory Control Management System

> **Document Version**: 4.0.0  
> **System Architecture**: Cloud-Synced Offline-First Progressive Web Application (PWA) + Cloud Firestore (\`persistentLocalCache\`) + Excel VBA Automated Macro Suite  
> **Standard Compliance**: ISO-9001 Safety Stock Protocol | Two-Man Rule Audit Verification | Transactional Stock Consistency (\`runTransaction\`)

---

## 1. Executive Summary & System Overview

The **Paramount Procurement & Inventory Control System** is an enterprise-grade procurement, warehouse inventory simulation, and macro automation suite. Built specifically to eliminate stockouts, streamline requisition workflows, enforce strict audit accountability, and bridge the gap between high-speed web interfaces and offline desktop Excel macro systems.

### Core Objectives
1. **Zero-Latency Offline-First Inventory Control**: Provide instant full-featured procurement operations directly in the browser with offline persistence using Cloud Firestore \`persistentLocalCache({ tabManager: persistentMultipleTabManager() })\` and IndexedDB caching.
2. **Exact Excel Spreadsheet Emulation**: Replicate native Microsoft Excel workbook behaviors, worksheet navigation tabs (\`Master_Stock\`, \`Movement_Log\`, \`Admin_Config\`, \`Adjustments_Archive\`), ribbon actions, UserForms, and formulas with high visual fidelity.
3. **Multi-Step Procurement Workflows**:
   - **Requisition Issuance**: Multi-item stock issuance with automatic transactional stock deductions, department head signature routing, and formatted PDF receipt generation (\`IS-YYYY-XXXX\`).
   - **Goods Received Notes (GRN)**: Purchase order reconciliation, delivery voucher numbering, and stock incrementing.
   - **Two-Man Rule Stock Adjustments**: Discrepancy logging with required dual-authorization (Requester + Superior Admin approval).
   - **Reorder & Safety Threshold Engine**: Automatic detection of stock items at or below safety levels with 1-click printable PDF reorder reports for procurement managers.
4. **VBA Macro Automation Generator**: One-click generation and PowerShell auto-import of production-ready VBA modules (\`.bas\`), custom Ribbon XML, and UserForms directly into desktop Excel (\`.xlsm\`).
5. **Disaster Recovery & Snapshots**: Automated and manual point-in-time Cloud Firestore JSON snapshots with archive export/import.

---

## 2. System Architecture & Topology

\`\`\`
+---------------------------------------------------------------------------------------+
|                                    User Interface                                     |
|  +---------------------+  +--------------------+  +--------------------------------+  |
|  |  Excel Simulator    |  |  Export Center     |  |  Audit Vault & Log Explorer    |  |
|  |  (Worksheets & UI)  |  |  (XLSX, PDF, VBA)  |  |  (Movement & Voucher Records)  |  |
|  +----------+----------+  +---------+----------+  +---------------+----------------+  |
|             |                       |                             |                   |
|  +----------+-----------------------+-----------------------------+----------------+  |
|  |             Navigation Switchboard & Role-Based Access Control (RBAC)           |  |
|  +----------------------------------+----------------------------------------------+  |
+-------------------------------------|-------------------------------------------------+
                                      |
+-------------------------------------v-------------------------------------------------+
|                                 State & Hooks Layer                                   |
|  - useSqliteProcurement (Transactional Coordination & Reactive State)                 |
|  - useKeyboardShortcuts (Quick Switchboard, Search, Save, Reorder)                    |
|  - ToastContext (Real-time feedback & action notifications)                           |
+-------------------------------------+-------------------------------------------------+
                                      |
+-------------------------------------v-------------------------------------------------+
|                         Cloud Firestore & Offline Persistence                         |
|  +-------------------------------------+  +----------------------------------------+  |
|  |    Firebase Auth & Security Rules   |  |   Cloud Firestore + Multi-Tab Cache    |  |
|  |  - users/{uid}                      |  |  - products (runTransaction guards)    |  |
|  |  - Role & Permission Enforcement    |  |  - stock_movements (Immutable Ledger)  |  |
|  +-------------------------------------+  |  - Point-in-time Snapshot JSONs        |  |
|                                           +----------------------------------------+  |
+-------------------------------------+-------------------------------------------------+
                                      |
+-------------------------------------v-------------------------------------------------+
|                            Service Worker & Offline PWA                               |
|  - Vite PWA Plugin + Workbox Cache Strategy (Precache + NetworkFirst)                 |
|  - Standalone Web App Manifest & App Icons                                            |
|  - Offline Network State Detection & Auto-Sync                                        |
+---------------------------------------------------------------------------------------+
\`\`\`

---

## 3. Core Collections & Data Models

1. **\`users/{uid}\`**: Email, displayName, \`issuerId\`, \`role\`, granular RBAC permissions, \`active\`, \`createdAt\`.
2. **\`products/{sku}\`**: \`sku\`, \`name\`, \`category\`, \`quantity\`, \`unit\`, \`minStockLevel\`, \`createdBy\`, \`updatedBy\`, \`updatedAt\`.
3. **\`stock_movements/{id}\`**: \`productId\`, \`type\` (\`'IN' | 'OUT' | 'ADJUSTMENT'\`), \`quantityChange\`, \`previousQty\`, \`newQty\`, \`reason\`, \`performedBy\`, \`timestamp\`.

---

## 4. Security, Inactivity Timeout & RBAC

| Capability | Superior Admin (\`ADM001\`) | Department Manager | Staff / Operator |
| :--- | :---: | :---: | :---: |
| Issue Stock Items | Yes | Yes | Yes |
| Receive Stock (GRN) | Yes | Yes | Yes |
| Request Adjustment | Yes | Yes | Yes |
| **Directly Authorize Adjustment** | **Yes** | No (Pending Queue) | No (Pending Queue) |
| **Create & Restore Backups** | **Yes** | Yes | No |
| **Modify User Roles & Permissions** | **Yes** | No | No |
| View Audit Trail & Reports | Yes | Yes | Yes |

---
*Paramount Procurement & Inventory Control System — ISO-9001 Safety Stock & Automated Audit Control Standard.*
`;
}

export function downloadSystemDesignFile(format: 'md' | 'txt' | 'json' = 'md') {
  const content = getSystemDesignMarkdown();
  let mimeType = 'text/markdown;charset=utf-8';
  let extension = 'md';

  if (format === 'txt') {
    mimeType = 'text/plain;charset=utf-8';
    extension = 'txt';
  } else if (format === 'json') {
    mimeType = 'application/json;charset=utf-8';
    extension = 'json';
  }

  const fileData =
    format === 'json'
      ? JSON.stringify(
          { title: 'Paramount Procurement System Design Specification', version: '4.0.0', markdown: content },
          null,
          2
        )
      : content;

  const blob = new Blob([fileData], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `DESIGN.${extension}`;
  a.click();
  URL.revokeObjectURL(url);
}
