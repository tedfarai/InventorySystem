import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const serviceWorkerSource = readFileSync(
  new URL('../../../public/sw-custom.js', import.meta.url),
  'utf8'
);

describe('service worker background sync', () => {
  function runSyncWithClients(clientCount: number) {
    const listeners = new Map<string, (event: any) => void>();
    const messages: unknown[] = [];
    let indexedDbOpened = false;
    let syncCompletion = Promise.resolve();
    const worker = {
      addEventListener(type: string, listener: (event: any) => void) {
        listeners.set(type, listener);
      },
      clients: {
        async matchAll() {
          return Array.from({ length: clientCount }, () => ({
            postMessage: (message: unknown) => messages.push(message),
          }));
        },
      },
      registration: { showNotification: async () => undefined },
    };

    runInNewContext(serviceWorkerSource, {
      self: worker,
      indexedDB: {
        open() {
          indexedDbOpened = true;
          throw new Error('The service worker must not mutate the queue');
        },
      },
    });

    listeners.get('sync')?.({
      tag: 'sync-documents',
      waitUntil(promise: Promise<void>) {
        syncCompletion = promise;
      },
    });
    return {
      completion: syncCompletion,
      get indexedDbOpened() {
        return indexedDbOpened;
      },
      messages,
    };
  }

  it('notifies open clients without deleting queued sync documents', async () => {
    const result = runSyncWithClients(1);
    await result.completion;

    assert.equal(result.indexedDbOpened, false);
    assert.equal(result.messages.length, 1);
    const message = result.messages[0] as { type: string; timestamp: number; tag: string };
    assert.equal(message.type, 'SW_SYNC_TRIGGER');
    assert.equal(message.tag, 'sync-documents');
    assert.ok(Number.isFinite(message.timestamp));
  });

  it('rejects the sync event when no open client can drain the queue', async () => {
    const result = runSyncWithClients(0);

    await assert.rejects(result.completion, /No open app window is available/);
    assert.equal(result.indexedDbOpened, false);
  });
});
