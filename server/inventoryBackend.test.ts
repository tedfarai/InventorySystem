import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { InventoryBackend } from './inventoryBackend.ts';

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
