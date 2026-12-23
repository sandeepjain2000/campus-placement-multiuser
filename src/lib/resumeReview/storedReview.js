import { query } from '@/lib/db';
import { assembleReview, CATEGORIES } from '@/lib/resumeReview/assembleReview';
import { isStoredAiVisible } from '@/lib/resumeReview/config';
import { __resetStoredReviewTableForTests, hasStoredReviewTable } from '@/lib/resumeReview/storedReviewTable';

/**
 * Latest stored review per CV (`student_cv_reviews`, migration 121; requirements R15, FD1–FD3; design
 * §15.1, §15.2, §15.5). Server only.
 *
 * Retention (approved product decision 2026-12-16, not a statement of legal compliance): the latest review
 * is kept while its CV is active. It is deleted when the CV is archived (same transaction, in
 * `studentCvPatchHandler.js`) and by the database cascades when the CV row, the student profile or the user is
 * permanently deleted. There is no automatic expiry and no scheduled clean-up.
 *
 * Stored: validated findings (fixed messages, bounded quotes), extraction metadata, per-part dates, the
 * notice version of the AI part and a small summary. Never the extracted or redacted text, prompts or
 * provider replies. Nothing here is logged.
 *
 * Safe before the migration: every function first checks once per process that the table exists and
 * otherwise does nothing (memory-only behaviour).
 */

/** Version of the local checks whose findings are stored (for future migrations of stored rows). */
export const LOCAL_ENGINE_VERSION = 'local-1';

export { hasStoredReviewTable };

export function __resetStoredReviewStateForTests() {
  __resetStoredReviewTableForTests();
}

// ---- write: one conditional upsert for both stages ----

// `r` is the existing row. A part is replaced only by a part that is not older than the stored one.
const LOCAL_WINS = '(EXCLUDED.local_reviewed_at >= r.local_reviewed_at)';
const AI_WINS = `(EXCLUDED.ai_reviewed_at IS NOT NULL AND EXCLUDED.ai_reviewed_at >= COALESCE(r.ai_reviewed_at, '-infinity'::timestamptz))`;
const pickLocal = (col) => `CASE WHEN ${LOCAL_WINS} THEN EXCLUDED.${col} ELSE r.${col} END`;
const pickAi = (col) => `CASE WHEN ${AI_WINS} THEN EXCLUDED.${col} ELSE r.${col} END`;

/**
 * Upsert SQL (design §15.11):
 *  - local columns change only if this local part is not older than the stored one;
 *  - AI columns change only if this stage produced a completed AI part that is not older; a local-only
 *    stage never touches them (AC15.1a);
 *  - `INSERT … SELECT … FROM student_cvs … archived_at IS NULL FOR SHARE`: a review that finishes after
 *    its CV was archived inserts nothing (the row lock waits for a concurrent archive and re-checks).
 */
export const UPSERT_SQL = `
  INSERT INTO student_cv_reviews AS r
    (student_cv_id, student_id, engine_version, extraction, local_findings, local_reviewed_at,
     ai_findings, ai_reviewed_at, ai_notice_version, summary)
  SELECT sc.id, sc.student_id, $3, $4::jsonb, $5::jsonb, $6::timestamptz,
         $7::jsonb, $8::timestamptz, $9, $10::jsonb
    FROM student_cvs sc
   WHERE sc.id = $1::uuid AND sc.student_id = $2::uuid AND sc.archived_at IS NULL
     FOR SHARE
  ON CONFLICT (student_cv_id) DO UPDATE SET
    engine_version    = ${pickLocal('engine_version')},
    extraction        = ${pickLocal('extraction')},
    local_findings    = ${pickLocal('local_findings')},
    local_reviewed_at = ${pickLocal('local_reviewed_at')},
    ai_findings       = ${pickAi('ai_findings')},
    ai_reviewed_at    = ${pickAi('ai_reviewed_at')},
    ai_notice_version = ${pickAi('ai_notice_version')},
    summary           = EXCLUDED.summary,
    updated_at        = NOW()
  WHERE ${LOCAL_WINS} OR ${AI_WINS}
  RETURNING r.student_cv_id, r.local_reviewed_at, r.ai_reviewed_at, r.ai_notice_version,
            r.extraction, r.local_findings, r.ai_findings`;

/** Per category {status, count} only: no findings, no text. */
export function summariseReview(review) {
  const out = {};
  for (const c of CATEGORIES) {
    const cat = review?.categories?.[c];
    out[c] = { status: cat?.status || 'not_checked', count: Number(cat?.count) || 0 };
  }
  return out;
}

/**
 * Store one completed stage. `ai` is `{ status: 'done', findings }` only for a completed AI part, else null.
 * @returns {Promise<object | null>} the stored row after the write, or null (no table, archived CV, or an
 *   older stage that lost to a newer one).
 */
export async function saveStoredReview(
  { studentId, cvId, reviewedAt, extraction, local, ai, aiNoticeVersion, review },
  q = query,
) {
  if (!(await hasStoredReviewTable(q))) return null;
  const aiDone = ai && ai.status === 'done';
  const res = await q(UPSERT_SQL, [
    cvId,
    studentId,
    LOCAL_ENGINE_VERSION,
    JSON.stringify(extraction),
    JSON.stringify({ findings: local.findings || [], ran: local.ran || [], skipped: local.skipped || [] }),
    reviewedAt,
    aiDone ? JSON.stringify({ status: 'done', findings: ai.findings || [] }) : null,
    aiDone ? reviewedAt : null,
    aiDone ? aiNoticeVersion : null,
    JSON.stringify(summariseReview(review)),
  ]);
  return res.rows[0] || null;
}

// ---- read ----

/** The owner's review of an ACTIVE CV. */
export const READ_SQL = `
  SELECT r.extraction, r.local_findings, r.local_reviewed_at, r.ai_findings, r.ai_reviewed_at,
         r.ai_notice_version
    FROM student_cv_reviews r
    JOIN student_cvs sc ON sc.id = r.student_cv_id AND sc.archived_at IS NULL
   WHERE r.student_cv_id = $1::uuid AND r.student_id = $2::uuid`;

const iso = (v) => (v ? new Date(v).toISOString() : null);
const asObject = (v) => {
  if (v && typeof v === 'object') return v;
  if (typeof v === 'string') {
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  }
  return null;
};

/**
 * Review shown to the student from a stored row, under the effective config: G1/G2 (feature on, checked
 * by the caller) and G7 (the AI part only while its notice version is approved).
 * @param {object} row  stored row (READ_SQL or UPSERT RETURNING)
 * @param {{ id: string, label: string, uploadedAt: string | null }} cv
 * @param {object} config  effective config
 */
export function reviewFromStoredRow(row, cv, config) {
  const extraction = asObject(row.extraction) || {};
  const local = asObject(row.local_findings) || { findings: [], ran: [], skipped: [] };
  const aiPart = asObject(row.ai_findings);
  const aiVisible = Boolean(aiPart && row.ai_reviewed_at && isStoredAiVisible(config, row.ai_notice_version));
  const ai = aiVisible ? { status: 'done', findings: aiPart.findings || [] } : { status: config.aiEnabled ? 'not_requested' : 'disabled' };
  const review = assembleReview({
    cv,
    reviewedAt: iso(row.local_reviewed_at),
    extraction: { ...extraction, ok: true },
    local,
    ai,
  });
  return {
    ...review,
    stored: true,
    localReviewedAt: iso(row.local_reviewed_at),
    aiReviewedAt: aiVisible ? iso(row.ai_reviewed_at) : null,
    aiNoticeVersion: aiVisible ? row.ai_notice_version : null,
    aiPreviouslyGenerated: aiVisible,
  };
}

/** The owner's stored row for an ACTIVE CV, or null. Read only. */
export async function readStoredReviewRow({ studentId, cvId }, q = query) {
  if (!(await hasStoredReviewTable(q))) return null;
  const res = await q(READ_SQL, [cvId, studentId]);
  return res.rows[0] || null;
}
