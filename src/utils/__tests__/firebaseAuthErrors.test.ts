import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { withFirebaseAuthConfigurationHandling } from '../firebaseAuthErrors';

describe('Firebase authentication configuration errors', () => {
  it('explains how to enable Email/Password when the provider is disabled', async () => {
    await assert.rejects(
      withFirebaseAuthConfigurationHandling(() =>
        Promise.reject(Object.assign(new Error('Firebase error'), { code: 'auth/operation-not-allowed' }))
      ),
      /Authentication > Sign-in method and enable Email\/Password/
    );
  });

  it('points to the expected Firebase project when Firebase Installations rejects the API key', async () => {
    await assert.rejects(
      withFirebaseAuthConfigurationHandling(() =>
        Promise.reject(
          Object.assign(
            new Error('Installations: Create Installation request failed (400 INVALID_ARGUMENT: API key not valid)'),
            { code: 'installations/request-failed' }
          )
        )
      ),
      /VITE_FIREBASE_\* settings use the paramount-inventory-2026 project/
    );
  });

  it('preserves unrelated Firebase errors', async () => {
    const original = Object.assign(new Error('Incorrect password'), {
      code: 'auth/invalid-credential',
    });
    await assert.rejects(
      withFirebaseAuthConfigurationHandling(() => Promise.reject(original)),
      (error) => error === original
    );
  });
});
