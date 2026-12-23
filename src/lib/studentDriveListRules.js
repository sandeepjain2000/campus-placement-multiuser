/**
 * Placement-drive list rules shared by the Drives page and AI search.
 *
 * Both functions were extracted from `src/app/dashboard/student/drives/page.js` so that the page
 * and the search adapters use ONE definition. Behaviour is unchanged.
 */

import { resolveApplyBlockReason } from '@/lib/getApplyBlockReason';
import { driveEligibilityOpportunity } from '@/lib/placementDriveJobFields';

/**
 * Eligibility opportunity for a mapped drive row, built with the SAME function the server uses when
 * a student applies (POST /api/student/applications). Do NOT use programOpportunityFromRow for
 * drives: it treats ull_time and contract rows as alumni jobs and skips CGPA, backlog, branch
 * and batch checks, but placement drives carry those job types too (task D.1).
 * @param {Record<string, unknown>} drive mapped drive row (mapStudentDriveListRow)
 */
export function driveOpportunityFromRow(drive) {
  return driveEligibilityOpportunity(drive);
}

/**
 * The Drives page's existing search rule: the whole query (not trimmed) is a case-insensitive
 * substring of the company OR of the role. An empty query matches everything.
 * @param {{ company?: string, role?: string }} drive
 * @param {string} search
 */
export function driveMatchesLegacySearch(drive, search) {
  if (!search) return true;
  const q = search.toLowerCase();
  return (
    String(drive?.company ?? '').toLowerCase().includes(q) ||
    String(drive?.role ?? '').toLowerCase().includes(q)
  );
}

/**
 * Apply state of one drive card, exactly as the Drives page computes it.
 * `canApplyNow` is true when the Apply control would be enabled.
 *
 * @param {Record<string, unknown>} drive mapped drive row (`mapStudentDriveListRow`)
 * @param {{
 *   currentStudent: object,
 *   driveApplyOptions: object,
 *   globalBlockedReason: string | null,
 *   now?: Date,
 * }} ctx
 */
export function getDriveApplyState(drive, { currentStudent, driveApplyOptions, globalBlockedReason, now = new Date() }) {
  const isExpired = drive.deadline ? new Date(drive.deadline) < now : false;
  const activeApplication = Boolean(drive.applied);
  const st = drive.applicationStatus ? String(drive.applicationStatus).toLowerCase() : '';
  const canReapply = st === 'withdrawn' && Boolean(drive.canReapply);
  const isWithdrawnFinal = st === 'withdrawn' && !canReapply;
  const isRejected = st === 'rejected';
  const hasPriorApplication = isWithdrawnFinal || isRejected;
  const blockReason =
    !isExpired && !hasPriorApplication && !activeApplication
      ? resolveApplyBlockReason(driveOpportunityFromRow(drive), currentStudent, {
          ...driveApplyOptions,
          globalBlockedReason,
        })
      : null;
  return {
    isExpired,
    activeApplication,
    isWithdrawnFinal,
    canReapply,
    isRejected,
    hasPriorApplication,
    blockReason,
    canApplyNow: !isExpired && !activeApplication && !hasPriorApplication && !blockReason,
  };
}
