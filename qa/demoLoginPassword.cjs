/**
 * Password of the seeded demo accounts, for QA runners that run outside Next.js.
 * Never stored in source. Read from env NEXT_PUBLIC_DEMO_LOGIN_PASSWORD, else the same key in the app's
 * gitignored `.env.local` (see envLocalValue.cjs).
 * Read lazily (only when a runner actually signs in), so runners that never sign in are unaffected.
 * Not the QA alias accounts' password — that is DEMO_SEED_PASSWORD (see qaAccountPassword.js).
 */
const { envOrEnvLocal } = require('./envLocalValue.cjs');

const KEY = 'NEXT_PUBLIC_DEMO_LOGIN_PASSWORD';

let cached = null;

function demoLoginPassword() {
  if (cached) return cached;
  const value = envOrEnvLocal(KEY);
  if (!value) {
    throw new Error(`Set ${KEY} (env or .env.local) to the demo accounts' password.`);
  }
  cached = value;
  return value;
}

module.exports = { demoLoginPassword };
