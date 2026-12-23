import { AI_TYPES } from '@/lib/resumeReview/aiSchema';
import { LOCAL_CHECKS } from '@/lib/resumeReview/localChecks';
import { CV_REVIEW_AI_STATUS_MESSAGES, notCheckedNote, partialReadMessage } from '@/lib/resumeReview/messages';

/**
 * Combine local and AI findings into the review shown to the student (design §8.1, R7, R10, AC7.8).
 *
 * Honest coverage rules:
 *  - "No issues found" (status `none`) only when the whole CV text was read AND every check in that
 *    category ran on all of it;
 *  - no findings on partly read text → `none_partial`;
 *  - no findings but some checks in the category did not run → `none_limited`;
 *  - none of the category's checks ran → `not_checked`.
 * Counts are the number of findings shown. There is no total and no score.
 */

export const CATEGORIES = Object.freeze(['best_practices', 'spelling_grammar', 'missing_details']);
const SEVERITY_ORDER = { fix: 0, recommended: 1, optional: 2 };
const AI_RAN = new Set(['done', 'partial']);

function localTypesFor(category) {
  return Object.keys(LOCAL_CHECKS).filter((t) => LOCAL_CHECKS[t] === category);
}

/**
 * @param {{
 *   cv: { id: string, label: string, uploadedAt: string | null },
 *   reviewedAt: string,
 *   extraction: { ok: true, kind: string, pagesTotal: number | null, pagesRead: number | null, truncated: boolean, lowDensity: boolean, partialReason: string | null }
 *              | { ok: false, reason: string },
 *   local?: { findings: object[], ran: string[], skipped: string[] },
 *   ai: { status: string, findings?: object[] },
 *   fromCache?: boolean,
 * }} input
 */
export function assembleReview({ cv, reviewedAt, extraction, local, ai, fromCache = false }) {
  const base = { cvId: cv.id, label: cv.label, uploadedAt: cv.uploadedAt ?? null, reviewedAt, fromCache };

  if (!extraction?.ok) {
    const categories = {};
    for (const c of CATEGORIES) categories[c] = { status: 'not_checked', count: 0, note: null, findings: [] };
    return {
      ...base,
      extraction: { readable: false, reason: extraction?.reason || 'extract_failed' },
      ai: { status: 'not_requested', message: null },
      localOnly: true,
      categories,
    };
  }

  const aiStatus = ai?.status || 'not_requested';
  const aiRan = AI_RAN.has(aiStatus);
  const aiFull = aiStatus === 'done';
  const partialText = Boolean(extraction.truncated || extraction.lowDensity);
  const all = [...(local?.findings || []), ...(aiRan ? ai.findings || [] : [])];
  const skippedLocal = new Set(local?.skipped || []);
  const ranLocal = new Set(local?.ran || []);

  const categories = {};
  for (const category of CATEGORIES) {
    const localTypes = localTypesFor(category);
    const aiTypes = AI_TYPES[category] || [];
    const notPerformed = [
      ...localTypes.filter((t) => skippedLocal.has(t) || !ranLocal.has(t)),
      ...(aiRan ? [] : aiTypes),
    ];
    const anyRan = localTypes.some((t) => ranLocal.has(t)) || (aiRan && aiTypes.length > 0);
    const allRan = notPerformed.length === 0 && (aiTypes.length === 0 || aiFull);

    const findings = all
      .filter((f) => f.category === category)
      .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
    const count = findings.length;

    let status;
    if (!anyRan) status = 'not_checked';
    else if (count > 0) status = 'issues';
    else if (!allRan) status = 'none_limited';
    else if (partialText) status = 'none_partial';
    else status = 'none';

    const notes = [];
    const missingNote = notCheckedNote(notPerformed);
    if (missingNote) notes.push(missingNote);
    if (aiRan && !aiFull && aiTypes.length) notes.push(CV_REVIEW_AI_STATUS_MESSAGES.partial);
    if (count > 0 && partialText) notes.push('Some of the CV could not be read, so there may be more.');

    categories[category] = { status, count, note: notes.join(' ') || null, findings };
  }

  return {
    ...base,
    extraction: {
      readable: true,
      kind: extraction.kind,
      pagesTotal: extraction.pagesTotal ?? null,
      pagesRead: extraction.pagesRead ?? null,
      partial: partialText,
      partialReason: extraction.partialReason ?? null,
      partialMessage: partialReadMessage(extraction),
    },
    ai: { status: aiStatus, message: CV_REVIEW_AI_STATUS_MESSAGES[aiStatus] ?? null },
    localOnly: !aiRan,
    categories,
  };
}
