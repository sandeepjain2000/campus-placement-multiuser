import { query } from '@/lib/db';

/**
 * Does `student_cv_reviews` (migration 121) exist? Cached per process: a present table is remembered,
 * a missing one is re-checked every 5 minutes (the migration may be applied while the server runs).
 *
 * Kept separate from `storedReview.js` so the CV list and CV archive routes import only this (database
 * module only), and their server bundles do not pull in the review engine.
 */

const TABLE_RECHECK_MS = 5 * 60 * 1000;
let tableState = { present: null, checkedAt: 0 };

export async function hasStoredReviewTable(q = query, now = Date.now()) {
  if (tableState.present === true) return true;
  if (tableState.present === false && now - tableState.checkedAt < TABLE_RECHECK_MS) return false;
  try {
    const r = await q(`SELECT to_regclass('public.student_cv_reviews') IS NOT NULL AS present`);
    tableState = { present: r.rows[0]?.present === true, checkedAt: now };
  } catch {
    tableState = { present: false, checkedAt: now };
  }
  return tableState.present;
}

export function __resetStoredReviewTableForTests() {
  tableState = { present: null, checkedAt: 0 };
}
