import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  InventoryState,
  RealtimeSyncService,
  RemoteSyncAdapter,
  RemoteSyncError,
} from '../../db/realtimeSyncService';

const originalNavigator = globalThis.navigator;

function createEmptyInventoryState(): InventoryState {
  return {
    stockItems: [],
    movementLogs: [],
    admins: [],
    departments: [],
    managers: [],
    issuedDocs: [],
    receivedDocs: [],
    adjustmentDocs: [],
    adjustmentRequests: [],
    backups: [],
  };
}

afterEach(() => {
  Object.defineProperty(globalThis, 'navigator', {
    value: originalNavigator,
    configurable: true,
    writable: true,
  });
});

describe('Firestore RemoteSyncAdapter auth resilience in RealtimeSyncService', () => {
  it('commits remote state when authenticated and triggers onAuthRequired without unhandled rejections on 401', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
      writable: true,
    });

    let commitAttempts = 0;
    let getStateAttempts = 0;
    let allowCommit = true;

    const adapter: RemoteSyncAdapter = {
      async getState() {
        getStateAttempts += 1;
        return { revision: 1, state: createEmptyInventoryState() };
      },
      async commitState(state) {
        commitAttempts += 1;
        if (!allowCommit) {
          throw new RemoteSyncError(401, 'Firebase Authentication required.');
        }
        return { revision: 2, state };
      },
    };

    const service = new RealtimeSyncService();
    service.setRemoteAdapter(adapter);

    let authRequiredCount = 0;
    (service as unknown as { onAuthRequiredCb?: () => void }).onAuthRequiredCb = () => {
      authRequiredCount += 1;
    };

    // Unauthenticated client skips remote commit without calling adapter
    service.setAuthenticated(false);
    const unauthOk = await (
      service as unknown as { commitServerState: () => Promise<boolean> }
    ).commitServerState();
    assert.equal(unauthOk, false);
    assert.equal(commitAttempts, 0);

    // Authenticated client succeeds on commit
    service.setAuthenticated(true);
    const authOk = await (
      service as unknown as { commitServerState: () => Promise<boolean> }
    ).commitServerState();
    assert.equal(authOk, true);
    assert.equal(commitAttempts, 1);

    // Expired/revoked Firebase session (401) triggers onAuthRequired cleanly
    allowCommit = false;
    const expiredOk = await (
      service as unknown as { commitServerState: () => Promise<boolean> }
    ).commitServerState();
    assert.equal(expiredOk, false);
    assert.equal(commitAttempts, 2);
    assert.equal(getStateAttempts, 0);
    assert.equal(authRequiredCount, 1);

    // Subsequent drain while unauthenticated stays a no-op
    const drained = await service.drainPendingMutations();
    assert.equal(drained, 0);
    assert.equal(commitAttempts, 2);
  });

  it('skips initial remote getState when unauthenticated and handles 401 during background refresh cleanly', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
      writable: true,
    });

    let getStateAttempts = 0;
    const adapter: RemoteSyncAdapter = {
      async getState() {
        getStateAttempts += 1;
        throw new RemoteSyncError(401, 'Firebase session expired.');
      },
      async commitState(state) {
        return { revision: 1, state };
      },
    };

    const service = new RealtimeSyncService();
    service.setRemoteAdapter(adapter);

    let authRequiredCount = 0;
    const observedAdmins: unknown[] = [];
    const observedBackups: unknown[] = [];

    try {
      service.setAuthenticated(false);
      await service.initialize({
        onAdminsChange: (admins) => observedAdmins.push(admins),
        onBackupsChange: (backups) => observedBackups.push(backups),
        onAuthRequired: () => {
          authRequiredCount += 1;
        },
      });
      assert.equal(getStateAttempts, 0);
      assert.equal(authRequiredCount, 0);
      assert.deepEqual(observedAdmins.at(-1), []);
      assert.deepEqual(observedBackups.at(-1), []);

      // Simulate session expiring mid-session during background refreshServerState
      service.setAuthenticated(true);
      await (service as unknown as { refreshServerState: () => Promise<void> }).refreshServerState();
      assert.equal(getStateAttempts, 1);
      assert.equal(authRequiredCount, 1);
      assert.deepEqual(observedAdmins.at(-1), []);
      assert.deepEqual(observedBackups.at(-1), []);
    } finally {
      service.cleanup();
    }
  });
});
