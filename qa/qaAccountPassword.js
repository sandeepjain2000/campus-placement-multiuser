import { createRequire } from 'node:module';

const { envOrEnvLocal } = createRequire(import.meta.url)('./envLocalValue.cjs');

/**
 * Password for the QA alias accounts named in QA_*_EMAIL. Not the demo seed password.
 * Read from env DEMO_SEED_PASSWORD, else the same key in the app's gitignored `.env.local`.
 */
export function qaAccountPassword() {
  const password = envOrEnvLocal('DEMO_SEED_PASSWORD');
  if (!password) {
    throw new Error(
      'Set DEMO_SEED_PASSWORD (env or .env.local) to the password for the QA accounts. This runner does not assume the demo seed password.',
    );
  }
  return password;
}
