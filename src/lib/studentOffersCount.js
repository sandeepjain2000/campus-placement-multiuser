import { query } from '@/lib/db';
import { hasColumn } from '@/lib/migrationReady';
import { OFFER_PENDING_STATUS_SQL } from '@/lib/offerStatusNormalize';
import { AND_OFFER_NOT_DELETED } from '@/lib/softDeleteSql';

/**
 * Count offer rows visible on My Offers — same filter as /api/student/offers list.
 * Probes schema first so missing `is_latest` does not log a failed query, then
 * uses the same SQL branches as the previous try/catch fallback.
 */
const ALUMNI_OFFER_SCOPE_SQL = `AND EXISTS (
    SELECT 1 FROM program_applications pa_al
    JOIN job_postings jp_al ON jp_al.id = pa_al.job_id
    WHERE pa_al.id = o.program_application_id
      AND jp_al.job_type IN ('full_time', 'contract')
  )`;

export async function countStudentVisibleOffers(studentId, { alumniOnly = false } = {}) {
  if (!studentId) return 0;
  const scope = alumniOnly ? ALUMNI_OFFER_SCOPE_SQL : '';

  const withLatest = `
    SELECT COUNT(*)::int AS n
    FROM offers o
    WHERE o.student_id = $1::uuid
      AND (o.is_latest = 1 OR ${OFFER_PENDING_STATUS_SQL})
      ${scope}
      ${AND_OFFER_NOT_DELETED}`;

  const withoutLatest = `
    SELECT COUNT(*)::int AS n
    FROM offers o
    WHERE o.student_id = $1::uuid
      ${scope}
      ${AND_OFFER_NOT_DELETED}`;

  const sql = (await hasColumn('offers', 'is_latest')) ? withLatest : withoutLatest;
  try {
    const result = await query(sql, [studentId]);
    return result.rows[0]?.n ?? 0;
  } catch (err) {
    if (alumniOnly && (err?.code === '42703' || err?.code === '42P01')) return 0;
    throw err;
  }
}
