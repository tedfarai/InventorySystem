import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { InventoryBackend, resolveInventoryDatabasePath } from './inventoryBackend.ts';

test('resolves the default database beside the server and honors an explicit path', () => {
  const serverDirectory = path.join(os.tmpdir(), 'inventory-app', 'server');
  assert.equal(
    resolveInventoryDatabasePath('', serverDirectory),
    path.join(os.tmpdir(), 'inventory-app', 'data', 'inventory.sqlite')
  );
  assert.equal(
    resolveInventoryDatabasePath(path.join('storage', 'inventory.sqlite'), serverDirectory),
    path.resolve('storage', 'inventory.sqlite')
  );
});

test('hashes credentials, issues revocable sessions, and enforces transactional roles', async () => {
  const previousPassword = process.env.INITIAL_ADMIN_PASSWORD;
  const directory = await mkdtemp(path.join(os.tmpdir(), 'inventory-backend-test-'));
  process.env.INITIAL_ADMIN_PASSWORD = 'temporary-test-password';

  try {
    const backend = await InventoryBackend.open(path.join(directory, 'inventory.sqlite'));
    const adminSession = await backend.login('ADM001', 'temporary-test-password', 'test');
    assert.equal(backend.getSession(adminSession.token)?.IssuerID, 'ADM001');
    await assert.rejects(backend.login('ADM001', 'incorrect-password', 'test'), /Invalid user ID or password/);

    await backend.addUser({
      IssuerID: 'STAFF001',
      IssuerName: 'Test Staff',
      Role: 'Staff',
      Active: true,
    }, 'another-test-password');
    const staffSession = await backend.login('STAFF001', 'another-test-password', 'test');
    const staff = backend.getSession(staffSession.token)!;
    const state = backend.getState();
    const changedStock = state.state.stockItems.map((item, index) =>
      index === 0 ? { ...item, Qty: item.Qty + 1 } : item
    );
    await assert.rejects(
      backend.commitState(staff, state.revision, { ...state.state, stockItems: changedStock }),
      /cannot modify stock/,
    );

    const managerState = backend.getState();
    const managerStock = managerState.state.stockItems.map((item, index) =>
      index === 0 ? { ...item, Qty: item.Qty + 1 } : item
    );
    const committed = await backend.commitState(adminSession.user, managerState.revision, {
      ...managerState.state,
      stockItems: managerStock,
    });
    assert.equal(committed.revision, managerState.revision + 1);
    await assert.rejects(
      backend.commitState(adminSession.user, managerState.revision, managerState.state),
      /Inventory changed on the server/,
    );

    await backend.logout(adminSession.token);
    assert.equal(backend.getSession(adminSession.token), null);
  } finally {
    if (previousPassword === undefined) delete process.env.INITIAL_ADMIN_PASSWORD;
    else process.env.INITIAL_ADMIN_PASSWORD = previousPassword;
    await rm(directory, { recursive: true, force: true });
  }
});

test('allows startup in setup mode without INITIAL_ADMIN_PASSWORD and locks bootstrap after first admin', async () => {
  const previousPassword = process.env.INITIAL_ADMIN_PASSWORD;
  const directory = await mkdtemp(path.join(os.tmpdir(), 'inventory-setup-test-'));
  const databasePath = path.join(directory, 'inventory.sqlite');
  delete process.env.INITIAL_ADMIN_PASSWORD;

  try {
    const backend = await InventoryBackend.open(databasePath);
    assert.equal(backend.needsInitialSetup(), true);
    assert.equal(backend.listUsers().length, 0);

    const session = await backend.setupInitialAdmin({
      issuerName: 'Rachel Pickard',
      role: 'Procurement Manager',
      password: 'secure-initial-passphrase',
    });
    assert.equal(session.user.IssuerID, 'ADM001');
    assert.equal(backend.needsInitialSetup(), false);
    assert.equal(backend.getSession(session.token)?.IssuerID, 'ADM001');

    const reopenedBackend = await InventoryBackend.open(databasePath);
    assert.equal(reopenedBackend.needsInitialSetup(), false);
    assert.equal(reopenedBackend.getUser('ADM001')?.IssuerName, 'Rachel Pickard');
    assert.equal(reopenedBackend.getSession(session.token)?.IssuerID, 'ADM001');
    assert.equal((await reopenedBackend.login('ADM001', 'secure-initial-passphrase', 'test')).user.IssuerID, 'ADM001');

    await assert.rejects(
      backend.setupInitialAdmin({
        issuerName: 'Duplicate Admin',
        password: 'another-secure-passphrase',
      }),
      /already configured/
    );
  } finally {
    if (previousPassword === undefined) delete process.env.INITIAL_ADMIN_PASSWORD;
    else process.env.INITIAL_ADMIN_PASSWORD = previousPassword;
    await rm(directory, { recursive: true, force: true });
  }
});

test('ignores short INITIAL_ADMIN_PASSWORD on boot and starts safely in setup mode without creating weak credentials', async () => {
  const previousPassword = process.env.INITIAL_ADMIN_PASSWORD;
  const directory = await mkdtemp(path.join(os.tmpdir(), 'inventory-short-env-test-'));
  const databasePath = path.join(directory, 'inventory.sqlite');
  process.env.INITIAL_ADMIN_PASSWORD = 'short';

  try {
    const backend = await InventoryBackend.open(databasePath);
    assert.equal(backend.needsInitialSetup(), true);
    assert.equal(backend.listUsers().length, 0);
  } finally {
    if (previousPassword === undefined) delete process.env.INITIAL_ADMIN_PASSWORD;
    else process.env.INITIAL_ADMIN_PASSWORD = previousPassword;
    await rm(directory, { recursive: true, force: true });
  }
});

test('serializes concurrent commits and rejects stale revision winners', async () => {
  const previousPassword = process.env.INITIAL_ADMIN_PASSWORD;
  const directory = await mkdtemp(path.join(os.tmpdir(), 'inventory-concurrency-test-'));
  process.env.INITIAL_ADMIN_PASSWORD = 'temporary-test-password';

  try {
    const backend = await InventoryBackend.open(path.join(directory, 'inventory.sqlite'));
    const session = await backend.login('ADM001', 'temporary-test-password', 'test');
    const snapshot = backend.getState();
    const firstStock = snapshot.state.stockItems.map((item, index) =>
      index === 0 ? { ...item, Qty: item.Qty + 1 } : item
    );
    const secondStock = snapshot.state.stockItems.map((item, index) =>
      index === 0 ? { ...item, Qty: item.Qty + 2 } : item
    );

    const results = await Promise.allSettled([
      backend.commitState(session.user, snapshot.revision, { ...snapshot.state, stockItems: firstStock }),
      backend.commitState(session.user, snapshot.revision, { ...snapshot.state, stockItems: secondStock }),
    ]);

    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
    const rejected = results.find((result) => result.status === 'rejected');
    assert.ok(rejected);
    if (rejected.status === 'rejected') {
      assert.match(rejected.reason instanceof Error ? rejected.reason.message : String(rejected.reason), /Inventory changed on the server/);
    }
  } finally {
    if (previousPassword === undefined) delete process.env.INITIAL_ADMIN_PASSWORD;
    else process.env.INITIAL_ADMIN_PASSWORD = previousPassword;
    await rm(directory, { recursive: true, force: true });
  }
});

test('allows Super Admin to assign and restrict per-user permissions and enforces them on state commits', async () => {
  const previousPassword = process.env.INITIAL_ADMIN_PASSWORD;
  const directory = await mkdtemp(path.join(os.tmpdir(), 'inventory-permissions-test-'));
  process.env.INITIAL_ADMIN_PASSWORD = 'temporary-test-password';

  try {
    const backend = await InventoryBackend.open(path.join(directory, 'inventory.sqlite'));

    await backend.addUser({
      IssuerID: 'STAFF010',
      IssuerName: 'Permission Test Staff',
      Role: 'Staff',
      Active: true,
    }, 'staff-secret-password');

    await backend.addUser({
      IssuerID: 'MGR010',
      IssuerName: 'Permission Test Manager',
      Role: 'Procurement Officer',
      Active: true,
    }, 'manager-secret-password');

    // Protect ADM001 from having permissions restricted
    await assert.rejects(
      () => backend.updateUserPermissions('ADM001', { issueStock: false }),
      /retains full system permissions/,
    );

    // Initially STAFF010 has staff defaults (cannot editStockItems or manageOrganization)
    let staffSession = await backend.login('STAFF010', 'staff-secret-password', 'test');
    let snapshot = backend.getState();
    await assert.rejects(
      backend.commitState(staffSession.user, snapshot.revision, {
        ...snapshot.state,
        departments: [
          ...snapshot.state.departments,
          { DeptID: 'DEP99', DeptName: 'QA Testing', DeptHeadName: 'QA Lead', DeptHeadEmail: 'qa@example.com' },
        ],
      }),
      /permission to manage departments/,
    );

    // Super Admin grants manageOrganization to STAFF010
    const updatedStaff = await backend.updateUserPermissions('STAFF010', { manageOrganization: true });
    assert.equal(updatedStaff.Permissions?.manageOrganization, true);
    assert.equal(updatedStaff.Permissions?.deleteStockItems, false);

    // Re-authenticate or check live session refresh; live session user in backend.getSession reads latest account
    const liveStaff = backend.getSession(staffSession.token)!;
    assert.equal(liveStaff.Permissions?.manageOrganization, true);

    snapshot = backend.getState();
    const committedDept = await backend.commitState(liveStaff, snapshot.revision, {
      ...snapshot.state,
      departments: [
        ...snapshot.state.departments,
        { DeptID: 'DEP99', DeptName: 'QA Testing', DeptHeadName: 'QA Lead', DeptHeadEmail: 'qa@example.com' },
      ],
    });

    assert.equal(committedDept.revision, snapshot.revision + 1);

    // STAFF010 still cannot delete stock items without deleteStockItems permission
    await assert.rejects(
      backend.commitState(liveStaff, committedDept.revision, {
        ...committedDept.state,
        stockItems: committedDept.state.stockItems.slice(1),
      }),
      /permission to delete stock items/,
    );

    // Super Admin restricts MGR010 from issueStock
    const updatedMgr = await backend.updateUserPermissions('MGR010', { issueStock: false });
    assert.equal(updatedMgr.Permissions?.issueStock, false);

    const mgrSession = await backend.login('MGR010', 'manager-secret-password', 'test');
    const currentSnapshot = backend.getState();
    await assert.rejects(
      backend.commitState(mgrSession.user, currentSnapshot.revision, {
        ...currentSnapshot.state,
        issuedDocs: [
          {
            docType: 'ISSUE',
            slipNumber: 'SLIP-9999',
            deptID: 'DEP01',
            deptName: 'Sales',
            deptHeadName: 'Lead',
            deptHeadEmail: 'lead@example.com',
            timestamp: new Date().toISOString(),
            issuerID: 'MGR010',
            issuerName: 'Permission Test Manager',
            items: [{ ItemID: currentSnapshot.state.stockItems[0].ItemID, ItemName: currentSnapshot.state.stockItems[0].ItemName, Category: 'Stationery', Qty: 1 }],
            pdfFileName: 'test.pdf',
            folderPath: 'Issued_Items',
            fullSavedPath: 'Issued_Items/test.pdf',
          },
          ...currentSnapshot.state.issuedDocs,
        ],
      }),
      /permission to issue stock/,
    );
  } finally {
    if (previousPassword === undefined) delete process.env.INITIAL_ADMIN_PASSWORD;
    else process.env.INITIAL_ADMIN_PASSWORD = previousPassword;
    await rm(directory, { recursive: true, force: true });
  }
});

test('prevents request submitters from granting their own timed stock adjustments', async () => {
  const previousPassword = process.env.INITIAL_ADMIN_PASSWORD;
  const directory = await mkdtemp(path.join(os.tmpdir(), 'inventory-adjustment-request-test-'));
  process.env.INITIAL_ADMIN_PASSWORD = 'temporary-test-password';

  try {
    const backend = await InventoryBackend.open(path.join(directory, 'inventory.sqlite'));
    await backend.addUser({
      IssuerID: 'STAFF020',
      IssuerName: 'Adjustment Request Staff',
      Role: 'Staff',
      Active: true,
    }, 'staff-secret-password');
    const staffSession = await backend.login('STAFF020', 'staff-secret-password', 'test');
    const snapshot = backend.getState();
    const stockItem = snapshot.state.stockItems[0];
    assert.ok(stockItem);

    const maliciousRequest = {
      id: 'SAR-TEST-01',
      createdAt: new Date().toISOString(),
      requesterId: 'STAFF020',
      requesterName: 'Adjustment Request Staff',
      requesterRole: 'Staff',
      requestTitle: 'Physical count',
      status: 'TIMED_ACCESS_GRANTED',
      items: [{
        ItemID: stockItem.ItemID,
        ItemName: stockItem.ItemName,
        Category: stockItem.Category,
        CurrentSystemQty: stockItem.Qty,
        ProposedPhysicalQty: stockItem.Qty + 1,
        VarianceQty: 1,
        Unit: stockItem.Unit,
        ReasonCode: 'COUNT_DISCREPANCY',
        ReasonLabel: 'Count discrepancy',
        CountRef: 'COUNT-01',
        Notes: '',
      }],
      timedAccessWindow: {
        grantedToIssuerId: 'STAFF020',
        grantedToIssuerName: 'Adjustment Request Staff',
        durationMinutes: 60,
        startTime: new Date().toISOString(),
        endTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        allowedItemIds: [stockItem.ItemID],
        isActive: true,
        grantedBy: 'STAFF020',
      },
    };

    await assert.rejects(
      backend.commitState(staffSession.user, snapshot.revision, {
        ...snapshot.state,
        adjustmentRequests: [maliciousRequest, ...snapshot.state.adjustmentRequests],
      }),
      /must start in the PENDING state/,
    );

    const retrySnapshot = backend.getState();
    const submittedRequest = {
      ...maliciousRequest,
      status: 'PENDING',
      reviewedBy: 'STAFF020',
      superiorAdminNotes: 'Self-approved',
      items: [{ ...maliciousRequest.items[0], isAdjusted: true, voucherNumber: 'SELF-APPROVED' }],
    };
    const committed = await backend.commitState(staffSession.user, retrySnapshot.revision, {
      ...retrySnapshot.state,
      adjustmentRequests: [submittedRequest, ...retrySnapshot.state.adjustmentRequests],
    });
    const storedRequest = committed.state.adjustmentRequests.find((request) => request.id === submittedRequest.id);

    assert.ok(storedRequest);
    assert.equal(storedRequest.status, 'PENDING');
    assert.equal(storedRequest.requesterId, staffSession.user.IssuerID);
    assert.equal(storedRequest.requesterName, staffSession.user.IssuerName);
    assert.equal(storedRequest.timedAccessWindow, undefined);
    assert.equal(storedRequest.reviewedBy, undefined);
    assert.equal(storedRequest.superiorAdminNotes, undefined);
    assert.equal(storedRequest.items[0].isAdjusted, undefined);
    assert.equal(storedRequest.items[0].voucherNumber, undefined);

    const changedStock = committed.state.stockItems.map((item, index) =>
      index === 0 ? { ...item, Qty: item.Qty + 1 } : item
    );
    await assert.rejects(
      backend.commitState(staffSession.user, committed.revision, {
        ...committed.state,
        stockItems: changedStock,
      }),
      /cannot modify stock without edit permission/,
    );
  } finally {
    if (previousPassword === undefined) delete process.env.INITIAL_ADMIN_PASSWORD;
    else process.env.INITIAL_ADMIN_PASSWORD = previousPassword;
    await rm(directory, { recursive: true, force: true });
  }
});
