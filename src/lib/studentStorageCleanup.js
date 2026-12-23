import {
  deleteS3Objects,
  isS3Configured,
  listS3KeysByPrefix,
  ownBucketKeyFromUrl,
} from '@/lib/s3';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Own-bucket object key for a stored file URL, or null when the value is not in our bucket. */
export function studentStorageKey(value, keyFromUrl = ownBucketKeyFromUrl) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return keyFromUrl(raw);
  if (raw.startsWith('students/')) return raw;
  return null;
}

function studentPrefix(userId) {
  const id = String(userId || '').trim();
  if (!UUID_RE.test(id)) return null;
  return `students/${id}/`;
}

/**
 * File keys that belong to one student, collected before the database rows are deleted.
 * @param {(sql: string, params: unknown[]) => Promise<{ rows: any[] }>} runQuery
 * @param {string} userId
 */
export async function collectStudentStorageKeys(runQuery, userId, deps = {}) {
  const keyOf = deps.keyOf || studentStorageKey;
  const prefix = studentPrefix(userId);
  if (!prefix) return { userId: String(userId || ''), keys: [] };

  const sources = [
    `SELECT u.avatar_url AS url FROM users u WHERE u.id = $1::uuid`,
    `SELECT sp.resume_url AS url FROM student_profiles sp WHERE sp.user_id = $1::uuid`,
    `SELECT sc.file_url AS url
       FROM student_cvs sc
       JOIN student_profiles sp ON sp.id = sc.student_id
      WHERE sp.user_id = $1::uuid`,
    `SELECT sd.file_url AS url
       FROM student_documents sd
       JOIN student_profiles sp ON sp.id = sd.student_id
      WHERE sp.user_id = $1::uuid`,
  ];

  const keys = new Set();
  for (const sql of sources) {
    try {
      const res = await runQuery(sql, [userId]);
      for (const row of res.rows || []) {
        const key = keyOf(row.url);
        if (key && key.startsWith(prefix)) keys.add(key);
      }
    } catch (err) {
      if (err?.code !== '42P01' && err?.code !== '42703') throw err;
    }
  }
  return { userId: String(userId), keys: [...keys] };
}

/**
 * Remove a permanently deleted student's stored files.
 * Only objects under students/<userId>/ are deleted.
 * includeAvatar false keeps the profile photo when the user account itself remains.
 */
export async function deleteStudentStorage(collected, { includeAvatar = true } = {}, deps = {}) {
  const configured = deps.isConfigured || isS3Configured;
  const list = deps.list || listS3KeysByPrefix;
  const remove = deps.remove || deleteS3Objects;
  if (!configured()) return { deleted: 0, skipped: true };

  const prefix = studentPrefix(collected?.userId);
  if (!prefix) return { deleted: 0, skipped: true };

  const keys = new Set(collected.keys || []);
  try {
    for (const key of await list(prefix)) keys.add(key);
  } catch (err) {
    console.error('[studentStorageCleanup] could not list stored student files', err?.name || err?.message);
  }

  const avatarPrefix = `${prefix}avatar/`;
  const toDelete = [...keys].filter((key) => {
    if (!key.startsWith(prefix)) return false;
    if (!includeAvatar && key.startsWith(avatarPrefix)) return false;
    return true;
  });
  if (!toDelete.length) return { deleted: 0, skipped: false };

  const deleted = await remove(toDelete);
  return { deleted, skipped: false };
}

/** Best-effort cleanup after the database rows are gone. Never throws. */
export async function removeDeletedStudentStorage(collected, options = {}, deps = {}) {
  try {
    return await deleteStudentStorage(collected, options, deps);
  } catch (err) {
    console.error('[studentStorageCleanup] could not delete stored student files', err?.name || err?.message);
    return { deleted: 0, skipped: false, error: true };
  }
}
