/**
 * Server helpers for student_certifications. Missing table is treated as unavailable.
 */
import { query } from '@/lib/db';
import { CERTIFICATION_SELECT_SQL, certificationRevision, rowToApi } from '@/lib/studentCertifications';

export function isMissingCertificationsTable(err) {
  if (err?.code !== '42P01') return false;
  const msg = String(err?.message || '');
  return !msg || /student_certifications/i.test(msg);
}

export async function listStudentCertifications(studentId, q = query) {
  try {
    const res = await q(CERTIFICATION_SELECT_SQL, [studentId]);
    return { available: true, revision: certificationRevision(res.rows), certifications: res.rows.map(rowToApi), rows: res.rows };
  } catch (err) {
    if (isMissingCertificationsTable(err)) {
      return { available: false, revision: 'empty', certifications: [], rows: [] };
    }
    throw err;
  }
}
