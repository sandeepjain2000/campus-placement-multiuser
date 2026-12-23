import { organizationNameKey } from '@/lib/organizationNames';
import { normalizeUserEmail } from '@/lib/userEmail';

/** Lock keys for one registration identity, sorted so two callers never deadlock. */
export function registrationLockKeys({ email, collegeName } = {}) {
  const keys = [];
  const emailKey = normalizeUserEmail(email);
  if (emailKey) keys.push(`reg-email:${emailKey}`);
  const nameKey = collegeName ? organizationNameKey(collegeName) : '';
  if (nameKey) keys.push(`reg-college:${nameKey}`);
  return keys.sort();
}

/**
 * Serialise account / college creation on the same email and college-name keys across every
 * creation path. Must be called on the transaction `client`, before the availability checks:
 * transaction-level advisory locks are released at COMMIT / ROLLBACK.
 * @param {import('pg').PoolClient} client
 * @param {{ email?: string, collegeName?: string }} identity
 */
export async function lockRegistrationIdentity(client, identity) {
  for (const key of registrationLockKeys(identity)) {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
  }
}
