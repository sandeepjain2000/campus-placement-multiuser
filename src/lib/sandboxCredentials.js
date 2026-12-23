import bcrypt from 'bcryptjs';

/**
 * Starting password for accounts the app creates (college-added students, Data Tester users). Server only.
 * Not stored in source: set SANDBOX_DEFAULT_PASSWORD in `.env.local` (local) and in Vercel env
 * (`.env.vercel.production.local` → push-vercel-env.ps1). AWS needs the same key before students can be added there.
 * Production will use per-user random passwords in the welcome email.
 */
export function getSandboxDefaultPassword() {
  const value = String(process.env.SANDBOX_DEFAULT_PASSWORD || '').trim();
  if (!value) {
    throw new Error('SANDBOX_DEFAULT_PASSWORD is not set; new accounts cannot be given a starting password.');
  }
  return value;
}

let cached = { password: '', hash: '' };

/** bcrypt cost-10 hash of {@link getSandboxDefaultPassword}; computed once per server process. */
export function getSandboxPasswordHash() {
  const password = getSandboxDefaultPassword();
  if (cached.password !== password) {
    cached = { password, hash: bcrypt.hashSync(password, 10) };
  }
  return cached.hash;
}
