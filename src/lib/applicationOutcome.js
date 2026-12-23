/**
 * Student-facing outcomes that the application status column cannot store on its own.
 * Markers are appended to applications.notes / program_applications.notes.
 * Pure helpers: safe for server and client.
 */

export const EMPLOYER_CANDIDATE_WITHDRAW_MARKER = 'Employer withdrew this candidate.';
export const EMPLOYER_CANDIDATE_DECLINE_MARKER = 'Employer declined this candidate.';
export const OFFER_DECLINED_APP_MARKER = 'Offer declined by the student.';
export const OFFER_EXPIRED_APP_MARKER = 'This offer expired.';
export const OFFER_REVOKED_APP_MARKER = 'This offer was revoked.';

const OFFER_CLOSED_MARKERS = [OFFER_DECLINED_APP_MARKER, OFFER_EXPIRED_APP_MARKER, OFFER_REVOKED_APP_MARKER];
const OUTCOME_MARKERS = [
  EMPLOYER_CANDIDATE_WITHDRAW_MARKER,
  EMPLOYER_CANDIDATE_DECLINE_MARKER,
  ...OFFER_CLOSED_MARKERS,
];

/** Turn a stored literal backslash-n into a real line break. */
export function normalizeApplicationNotes(notes) {
  if (notes == null) return notes;
  return String(notes).replace(/\\n/g, '\n');
}

/** Notes shown to the student, without the internal outcome markers. */
export function studentVisibleApplicationNotes(notes) {
  if (notes == null) return notes;
  let text = normalizeApplicationNotes(notes);
  for (const marker of OUTCOME_MARKERS) {
    text = text.split(marker).join('');
  }
  text = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
  return text || null;
}

function notesText(notes) {
  return normalizeApplicationNotes(notes == null ? '' : notes);
}

function hasMarker(notes, marker) {
  return notesText(notes).includes(marker);
}

function hiringCanonical(hiringResult) {
  const s = String(hiringResult ?? '').trim().toLowerCase();
  if (s === 'decline' || s === 'declined') return 'Decline';
  if (s === 'withdraw' || s === 'withdrawn') return 'Withdraw';
  if (s === 'reject' || s === 'rejected') return 'Reject';
  if (s === 'select' || s === 'selected') return 'Select';
  if (s === 'shortlist' || s === 'shortlisted') return 'Shortlist';
  if (s === 'applied') return 'Applied';
  if (s === 'not applied') return 'Not Applied';
  return String(hiringResult ?? '').trim();
}

/**
 * @returns {'offer_declined' | 'offer_expired' | 'offer_revoked' | null}
 */
export function offerClosureFromNotes(notes) {
  const text = notesText(notes);
  if (text.includes(OFFER_DECLINED_APP_MARKER)) return 'offer_declined';
  if (text.includes(OFFER_EXPIRED_APP_MARKER)) return 'offer_expired';
  if (text.includes(OFFER_REVOKED_APP_MARKER)) return 'offer_revoked';
  return null;
}

export function offerClosureMarker(offerStatus) {
  const s = String(offerStatus || '').trim().toLowerCase();
  if (s === 'rejected' || s === 'declined') return OFFER_DECLINED_APP_MARKER;
  if (s === 'expired') return OFFER_EXPIRED_APP_MARKER;
  if (s === 'revoked') return OFFER_REVOKED_APP_MARKER;
  return null;
}

export function offerClosureLabel(state) {
  if (state === 'offer_declined') return 'Offer declined';
  if (state === 'offer_expired') return 'Offer expired';
  if (state === 'offer_revoked') return 'Offer revoked';
  return null;
}

/**
 * Employer assessment Withdraw, as opposed to a student withdrawal or a closed offer.
 * Old rows have no marker; the latest hiring_result Withdraw identifies them.
 */
export function isEmployerCandidateWithdrawal({
  kind,
  status,
  notes,
  withdrawalReason,
  hiringResult,
  openingStatus,
} = {}) {
  if (String(status || '').trim().toLowerCase() !== 'withdrawn') return false;
  if (offerClosureFromNotes(notes)) return false;
  if (kind === 'drive' && String(withdrawalReason ?? '').trim()) return false;
  const text = notesText(notes);
  if (text.includes('Withdrawal Reason:')) return false;
  if (text.includes('Employer withdrew this posting.')) return false;
  if (String(openingStatus || '').trim().toLowerCase() === 'cancelled') return false;
  if (hasMarker(text, EMPLOYER_CANDIDATE_WITHDRAW_MARKER)) return true;
  return hiringCanonical(hiringResult) === 'Withdraw';
}

export function isEmployerCandidateDecline({ status, notes, hiringResult } = {}) {
  if (String(status || '').trim().toLowerCase() !== 'rejected') return false;
  if (hasMarker(notes, EMPLOYER_CANDIDATE_DECLINE_MARKER)) return true;
  return hiringCanonical(hiringResult) === 'Decline';
}

/** SQL expression that appends a marker once. `markerSql` is a SQL literal or placeholder. */
export function appendOutcomeMarkerSql(notesExpr, markerSql) {
  return `CASE
    WHEN POSITION(${markerSql} IN COALESCE(${notesExpr}, '')) > 0 THEN ${notesExpr}
    WHEN COALESCE(TRIM(${notesExpr}), '') = '' THEN ${markerSql}
    ELSE ${notesExpr} || E'\\n' || ${markerSql}
  END`;
}

/** SQL expression that removes one marker and a preceding line break. */
export function stripOutcomeMarkerSql(notesExpr, markerSql) {
  return `NULLIF(TRIM(BOTH E'\\n' FROM REPLACE(REPLACE(COALESCE(${notesExpr}, ''), E'\\n' || ${markerSql}, ''), ${markerSql}, '')), '')`;
}

function sqlLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function stripOutcomeMarkersSql(notesExpr, markers = OUTCOME_MARKERS) {
  return markers.reduce((expr, marker) => stripOutcomeMarkerSql(expr, sqlLiteral(marker)), notesExpr);
}

export function appendMarkerSqlLiteral(notesExpr, marker) {
  return appendOutcomeMarkerSql(notesExpr, sqlLiteral(marker));
}

/** Latest employer hiring_result for a drive application alias. */
export function driveHiringResultSql(alias = 'a') {
  return `(
    SELECT ear_hr.hiring_result
    FROM employer_assessment_rows ear_hr
    JOIN employer_assessment_uploads eau_hr ON eau_hr.id = ear_hr.upload_id
    WHERE ear_hr.student_profile_id = ${alias}.student_id
      AND eau_hr.drive_id = ${alias}.drive_id
      AND COALESCE(eau_hr.is_deleted, false) = false
    ORDER BY eau_hr.created_at DESC, ear_hr.created_at DESC
    LIMIT 1
  )`;
}

export function programHiringResultSql(alias = 'pa') {
  return `(
    SELECT ear_hr.hiring_result
    FROM employer_assessment_rows ear_hr
    JOIN employer_assessment_uploads eau_hr ON eau_hr.id = ear_hr.upload_id
    WHERE ear_hr.student_profile_id = ${alias}.student_id
      AND eau_hr.job_id = ${alias}.job_id
      AND COALESCE(eau_hr.is_deleted, false) = false
    ORDER BY eau_hr.created_at DESC, ear_hr.created_at DESC
    LIMIT 1
  )`;
}

/**
 * Student-facing outcome for an application row.
 * @returns {{ label: string, alert: string | null, canReapply: boolean, outcome: string | null } | null}
 */
export function studentApplicationOutcome(item) {
  const status = String(item?.status ?? item?.applicationStatus ?? '').trim().toLowerCase();
  const notes = item?.notes ?? item?.applicationNotes ?? null;
  const hiringResult = item?.hiringResult ?? item?.hiring_result ?? null;
  const kind = item?.kind || (item?.drive_id || item?.driveId ? 'drive' : item?.jobId || item?.job_id ? 'program' : 'drive');
  const withdrawalReason = item?.withdrawalReason ?? item?.withdrawal_reason ?? null;
  const openingStatus = item?.openingStatus ?? item?.opening_status ?? null;

  const closedOffer = offerClosureFromNotes(notes) || item?.offerClosure || null;
  if (status === 'withdrawn' && closedOffer) {
    const label = offerClosureLabel(closedOffer);
    const alert =
      closedOffer === 'offer_declined'
        ? 'You declined this offer, so this application is closed and is no longer selected.'
        : closedOffer === 'offer_expired'
          ? 'This offer expired, so this application is closed and is no longer selected.'
          : 'This offer was revoked, so this application is closed and is no longer selected.';
    return { label, alert, canReapply: false, outcome: closedOffer };
  }

  if (isEmployerCandidateWithdrawal({ kind, status, notes, withdrawalReason, hiringResult, openingStatus })) {
    return {
      label: 'Withdrawn by the employer',
      alert: 'The employer withdrew this application. You can apply again while this opening is still open.',
      canReapply: true,
      outcome: 'employer_withdrawn',
    };
  }

  if (isEmployerCandidateDecline({ status, notes, hiringResult })) {
    return {
      label: 'Declined by the employer',
      alert: 'The employer declined this application.',
      canReapply: false,
      outcome: 'employer_declined',
    };
  }

  if (status === 'withdrawn') {
    const studentWithdrew =
      (kind === 'drive' && String(withdrawalReason ?? '').trim()) || notesText(notes).includes('Withdrawal Reason:');
    if (studentWithdrew) {
      return {
        label: 'Withdrawn by you',
        alert: 'You withdrew this application. Withdrawal is final, so you cannot apply again to this opening.',
        canReapply: false,
        outcome: 'student_withdrawn',
      };
    }
    if (notesText(notes).includes('Employer withdrew this posting.')) {
      return {
        label: 'Withdrawn by the employer',
        alert: 'The employer withdrew this posting.',
        canReapply: false,
        outcome: 'posting_withdrawn',
      };
    }
  }
  return null;
}

/** SQL boolean: this drive application was withdrawn by an employer assessment Withdraw. */
export function driveEmployerCandidateWithdrawnSql(alias = 'a') {
  return `(
    ${alias}.status = 'withdrawn'
    AND COALESCE(TRIM(${alias}.withdrawal_reason), '') = ''
    AND POSITION(${sqlLiteral(OFFER_DECLINED_APP_MARKER)} IN COALESCE(${alias}.notes, '')) = 0
    AND POSITION(${sqlLiteral(OFFER_EXPIRED_APP_MARKER)} IN COALESCE(${alias}.notes, '')) = 0
    AND POSITION(${sqlLiteral(OFFER_REVOKED_APP_MARKER)} IN COALESCE(${alias}.notes, '')) = 0
    AND (
      POSITION(${sqlLiteral(EMPLOYER_CANDIDATE_WITHDRAW_MARKER)} IN COALESCE(${alias}.notes, '')) > 0
      OR LOWER(TRIM(COALESCE(${driveHiringResultSql(alias)}, ''))) IN ('withdraw', 'withdrawn')
    )
  )`;
}

export function programEmployerCandidateWithdrawnSql(alias = 'pa', openingAlias = 'jp') {
  return `(
    ${alias}.status = 'withdrawn'
    AND POSITION('Withdrawal Reason:' IN COALESCE(${alias}.notes, '')) = 0
    AND POSITION('Employer withdrew this posting.' IN COALESCE(${alias}.notes, '')) = 0
    AND POSITION(${sqlLiteral(OFFER_DECLINED_APP_MARKER)} IN COALESCE(${alias}.notes, '')) = 0
    AND POSITION(${sqlLiteral(OFFER_EXPIRED_APP_MARKER)} IN COALESCE(${alias}.notes, '')) = 0
    AND POSITION(${sqlLiteral(OFFER_REVOKED_APP_MARKER)} IN COALESCE(${alias}.notes, '')) = 0
    AND LOWER(TRIM(COALESCE(${openingAlias}.status, ''))) <> 'cancelled'
    AND (
      POSITION(${sqlLiteral(EMPLOYER_CANDIDATE_WITHDRAW_MARKER)} IN COALESCE(${alias}.notes, '')) > 0
      OR LOWER(TRIM(COALESCE(${programHiringResultSql(alias)}, ''))) IN ('withdraw', 'withdrawn')
    )
  )`;
}

export { OFFER_CLOSED_MARKERS, OUTCOME_MARKERS };
