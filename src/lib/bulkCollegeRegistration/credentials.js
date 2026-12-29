/** Supplies a password for one request. Nothing here is persisted. */
import bcrypt from 'bcryptjs';
import { identityKey, validateRows } from './validate';

export const hashPassword = (password) => bcrypt.hash(password, 10);

/** @returns {{ lookup: (emailKey, collegeKey) => { password?: string, error?: string }, entries: object[] }} */
export function credentialsFromFile(parsed) {
  const map = new Map();
  const entries = [];
  for (const r of validateRows(parsed)) {
    if (!r.interested || !r.emailKey || !r.collegeKey) continue;
    const k = identityKey(r.emailKey, r.collegeKey);
    const password = parsed.passwords.get(r.rowNumber) || '';
    const prev = map.get(k);
    if (!prev) {
      const entry = { password, repeated: r.passwordStatus === 'repeated', ambiguous: false, rowNumber: r.rowNumber, collegeName: r.collegeName, emailKey: r.emailKey, collegeKey: r.collegeKey };
      map.set(k, entry);
      entries.push(entry);
    } else if (prev.password !== password) prev.ambiguous = true;
  }
  return {
    entries,
    lookup(emailKey, collegeKey) {
      const e = map.get(identityKey(emailKey, collegeKey));
      if (!e) return { error: 'No matching row in this file. The email and college name must both match.' };
      if (e.ambiguous) return { error: 'This file has conflicting rows for this college.' };
      if (e.repeated) return { error: 'Another college in this file uses the same password.' };
      return { password: e.password };
    },
  };
}

export function credentialsFromPassword(password) {
  return { entries: [], lookup: () => ({ password: String(password || '') }) };
}
