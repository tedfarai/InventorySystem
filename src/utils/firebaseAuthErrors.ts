export function getFirebaseAuthConfigurationError(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;

  const code = 'code' in error ? error.code : undefined;
  const message =
    'message' in error && typeof error.message === 'string' ? error.message.toLowerCase() : '';
  if (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/admin-restricted-operation' ||
    code === 'auth/configuration-not-found'
  ) {
    return 'Email/Password authentication is not enabled for this Firebase project. In Firebase Console, open Authentication > Sign-in method and enable Email/Password.';
  }
  if (code === 'auth/invalid-api-key' || message.includes('api key not valid')) {
    return 'Firebase rejected this app\'s API key. Verify that the VITE_FIREBASE_* settings use the paramount-inventory-2026 project.';
  }

  return null;
}

export async function withFirebaseAuthConfigurationHandling<T>(
  action: () => Promise<T>
): Promise<T> {
  try {
    return await action();
  } catch (error) {
    const message = getFirebaseAuthConfigurationError(error);
    if (message) throw new Error(message);
    throw error;
  }
}
