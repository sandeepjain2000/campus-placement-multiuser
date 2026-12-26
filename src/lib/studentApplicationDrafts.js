/**
 * Job Tracker: explicitly saved application drafts (students and alumni).
 *
 * A draft is NOT an application. It is stored in student_application_drafts, apart from
 * applications / program_applications. Submitting always goes through the existing apply routes
 * (POST /api/student/applications, POST /api/student/program-applications); those routes call
 * deleteDraftAfterSubmit() after they succeed. Nothing here converts a draft into an application.
 *
 * Save checks mirror the submit routes' visibility and audience rules so a draft can never expose
 * an opening the student could not apply to. Eligibility rules (CGPA, deadline, resume, ...) are
 * not repeated here: the dialog only opens when they pass, and the submit route runs them again.
 */

import { query } from '@/lib/db';
import { clearExclusionAfterSuccess } from '@/lib/studentOpportunityExclusions';
import { WITHDRAWAL_IS_FINAL_STUDENT_MESSAGE, isWithdrawnApplicationStatus } from '@/lib/applicationWithdrawal';
import { driveEmployerCandidateWithdrawnSql, programEmployerCandidateWithdrawnSql } from '@/lib/applicationOutcome';
import { assertActiveEmployerTieUp } from '@/lib/employerTieUp';
import { hasColumn, jobPostingNotDeletedSql, jobVisibilityCollegeApprovedSql } from '@/lib/migrationReady';
import { resolveStudentPlacementTenantIds } from '@/lib/sessionTenant';
import { uuidInClause } from '@/lib/sqlPlaceholders';
import { getOrCreateStudentProfileId, isStudentProfileArchived } from '@/lib/studentServer';
import { resolveCvForApplication } from '@/lib/studentCv';
import { ALUMNI_JOB_TYPES, CAMPUS_PROGRAM_JOB_TYPES, isAlumniJobType } from '@/lib/studentAlumni';

/** Same wording as campusProgramsForbiddenForAlumniResponse / alumniJobsForbiddenResponse (a test compares them). */
export const DRAFT_ERR_CAMPUS_FOR_ALUMNI = 'Campus placement programs are not available to alumni accounts.';
export const DRAFT_ERR_ALUMNI_JOBS_ONLY = 'Alumni job listings are only available to alumni accounts.';
export const DRAFT_ERR_ARCHIVED =
  'Your student account has been archived. Contact your placement office if this is a mistake.';
export const DRAFT_ERR_UNAVAILABLE = 'Saving drafts is not available right now. Please try again later.';
export const DRAFT_LOCATION_MAX = 255;

const PROGRAM_TYPES = new Set([...ALUMNI_JOB_TYPES, ...CAMPUS_PROGRAM_JOB_TYPES]);
const DRIVE_OPEN_STATUSES = ['approved', 'scheduled'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

function fail(status, error) {
  return { ok: false, status, error };
}

function isMissingDraftTable(err) {
  return err?.code === '42P01';
}

/**
 * Validate the request body shape. Exactly one of driveId / jobId.
 * @returns {{ ok: true, driveId: string | null, jobId: string | null, cvId: string | null, locationPreference: string | null } | { ok: false, status: number, error: string }}
 */
export function parseDraftBody(body) {
  const b = body && typeof body === 'object' ? body : {};
  const driveId = b.driveId ? String(b.driveId) : null;
  const jobId = b.jobId ? String(b.jobId) : null;
  if ((driveId ? 1 : 0) + (jobId ? 1 : 0) !== 1) {
    return fail(400, 'Provide exactly one of driveId or jobId.');
  }
  if (driveId && !isUuid(driveId)) return fail(400, 'driveId is not valid.');
  if (jobId && !isUuid(jobId)) return fail(400, 'jobId is not valid.');

  let cvId = null;
  if (b.cvId != null && b.cvId !== '') {
    cvId = String(b.cvId);
    if (!isUuid(cvId)) return fail(400, 'cvId is not valid.');
  }

  let locationPreference = null;
  if (b.locationPreference != null && String(b.locationPreference).trim() !== '') {
    if (!driveId) return fail(400, 'A location preference applies to placement drives only.');
    locationPreference = String(b.locationPreference).trim();
    if (locationPreference.length > DRAFT_LOCATION_MAX) {
      return fail(400, `Preferred location must be ${DRAFT_LOCATION_MAX} characters or fewer.`);
    }
  }

  return { ok: true, driveId, jobId, cvId, locationPreference };
}

async function checkDriveOpening({ driveId, tenantIds }) {
  const res = await query(
    `SELECT d.id, d.employer_id, d.tenant_id, d.status
     FROM placement_drives d
     WHERE d.id = $1::uuid
       AND d.tenant_id = ANY($2::uuid[])
       AND COALESCE(d.is_deleted, false) = false
     LIMIT 1`,
    [driveId, tenantIds],
  );
  if (!res.rowCount) return fail(404, 'Drive not found');
  const drive = res.rows[0];
  if (!DRIVE_OPEN_STATUSES.includes(String(drive.status || '').toLowerCase())) {
    return fail(409, 'This opening is not accepting applications.');
  }
  if (drive.employer_id && drive.tenant_id) {
    const tieUp = await assertActiveEmployerTieUp(drive.tenant_id, drive.employer_id);
    if (!tieUp.ok) return fail(403, tieUp.error);
  }
  return { ok: true };
}

/**
 * Same visibility and approval joins as POST /api/student/program-applications.
 * Copied on purpose (that route is not refactored); parity.test.js compares the two.
 */
async function checkProgramOpening({ jobId, tenantIds, isAlumni }) {
  const collegeApprovedSql = await jobVisibilityCollegeApprovedSql();
  const jpNotDeletedSql = await jobPostingNotDeletedSql('jp');
  const { sql: tenantInSql, params: tenantInParams } = uuidInClause(tenantIds, 2);
  const job = await query(
    `SELECT jp.id, jp.job_type, jp.status
     FROM job_postings jp
     INNER JOIN job_posting_visibility jpv
       ON jpv.job_id = jp.id AND jpv.tenant_id IN (${tenantInSql})
       ${collegeApprovedSql}
     INNER JOIN employer_profiles ep ON ep.id = jp.employer_id
     INNER JOIN employer_approvals ea
       ON ea.employer_id = ep.id AND ea.tenant_id = jpv.tenant_id AND ea.status = 'approved'
     WHERE jp.id = $1::uuid
       ${jpNotDeletedSql}
     LIMIT 1`,
    [jobId, ...tenantInParams],
  );
  if (!job.rowCount) return fail(404, 'Opening not found or not available for your campus');

  const row = job.rows[0];
  if (isAlumniJobType(row.job_type) && !isAlumni) return fail(403, DRAFT_ERR_ALUMNI_JOBS_ONLY);
  if (CAMPUS_PROGRAM_JOB_TYPES.includes(row.job_type) && isAlumni) return fail(403, DRAFT_ERR_CAMPUS_FOR_ALUMNI);

  const emp = await query(
    `SELECT jp.employer_id, jpv.tenant_id
     FROM job_postings jp
     INNER JOIN job_posting_visibility jpv ON jpv.job_id = jp.id
     WHERE jp.id = $1::uuid AND jpv.tenant_id = ANY($2::uuid[])
     LIMIT 1`,
    [jobId, tenantIds],
  );
  const empRow = emp.rows[0];
  if (empRow?.employer_id && empRow?.tenant_id) {
    const tieUp = await assertActiveEmployerTieUp(empRow.tenant_id, empRow.employer_id);
    if (!tieUp.ok) return fail(403, tieUp.error);
  }

  if (row.status !== 'published') return fail(409, 'This opening is not accepting applications');
  if (!PROGRAM_TYPES.has(row.job_type)) return fail(400, 'Invalid program type');
  return { ok: true };
}

/** A drive or program application that already exists blocks a draft. Soft-deleted rows do not (Q7.3). */
async function checkNoExistingApplication({ studentId, driveId, jobId }) {
  let res;
  if (driveId) {
    res = await query(
      `SELECT status, COALESCE(is_deleted, false) AS is_deleted
       FROM applications WHERE student_id = $1::uuid AND drive_id = $2::uuid LIMIT 1`,
      [studentId, driveId],
    );
  } else {
    const hasDeletedCol = await hasColumn('program_applications', 'is_deleted');
    res = await query(
      `SELECT status${hasDeletedCol ? ', COALESCE(is_deleted, false) AS is_deleted' : ', false AS is_deleted'}
       FROM program_applications WHERE student_id = $1::uuid AND job_id = $2::uuid LIMIT 1`,
      [studentId, jobId],
    );
  }
  const existing = res.rows[0];
  if (!existing) return { ok: true };
  if (isWithdrawnApplicationStatus(existing.status)) {
    const reapply = driveId
      ? await query(
          `SELECT ${driveEmployerCandidateWithdrawnSql('a')} AS can_reapply
           FROM applications a WHERE a.student_id = $1::uuid AND a.drive_id = $2::uuid LIMIT 1`,
          [studentId, driveId],
        )
      : await query(
          `SELECT ${programEmployerCandidateWithdrawnSql('pa', 'jp')} AS can_reapply
           FROM program_applications pa
           LEFT JOIN job_postings jp ON jp.id = pa.job_id
           WHERE pa.student_id = $1::uuid AND pa.job_id = $2::uuid LIMIT 1`,
          [studentId, jobId],
        );
    if (reapply.rows[0]?.can_reapply) return { ok: true };
    return fail(409, WITHDRAWAL_IS_FINAL_STUDENT_MESSAGE);
  }
  if (!existing.is_deleted) return fail(409, 'You have already applied to this opening.');
  return { ok: true };
}

/**
 * Create or update the student's draft for one opening. Never sends a notification.
 * @param {{ userId: string, sessionTenantId?: string | null, isAlumni: boolean, body: unknown }} input
 * @returns {Promise<{ ok: true, id: string, savedAt: string } | { ok: false, status: number, error: string }>}
 */
export async function saveApplicationDraft({ userId, sessionTenantId = null, isAlumni, body }) {
  const parsed = parseDraftBody(body);
  if (!parsed.ok) return parsed;
  const { driveId, jobId, cvId, locationPreference } = parsed;

  if (driveId && isAlumni) return fail(403, DRAFT_ERR_CAMPUS_FOR_ALUMNI);

  if (await isStudentProfileArchived(userId)) return fail(403, DRAFT_ERR_ARCHIVED);

  const studentId = await getOrCreateStudentProfileId(userId);
  if (!studentId) {
    return fail(400, 'Student profile not found. Complete profile setup before saving a draft.');
  }

  const tenantIds = await resolveStudentPlacementTenantIds(userId, sessionTenantId);
  if (!tenantIds.length) return fail(400, 'Missing student context');

  const opening = driveId
    ? await checkDriveOpening({ driveId, tenantIds })
    : await checkProgramOpening({ jobId, tenantIds, isAlumni });
  if (!opening.ok) return opening;

  const existing = await checkNoExistingApplication({ studentId, driveId, jobId });
  if (!existing.ok) return existing;

  const cvGate = await resolveCvForApplication(studentId, cvId);
  if (!cvGate.ok) return fail(400, cvGate.error);

  try {
    const res = driveId
      ? await query(
          `INSERT INTO student_application_drafts (student_id, drive_id, student_cv_id, location_preference)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4)
           ON CONFLICT (student_id, drive_id)
           DO UPDATE SET student_cv_id = EXCLUDED.student_cv_id,
                         location_preference = EXCLUDED.location_preference,
                         updated_at = NOW()
           RETURNING id, updated_at`,
          [studentId, driveId, cvGate.studentCvId || null, locationPreference],
        )
      : await query(
          `INSERT INTO student_application_drafts (student_id, job_id, student_cv_id)
           VALUES ($1::uuid, $2::uuid, $3::uuid)
           ON CONFLICT (student_id, job_id)
           DO UPDATE SET student_cv_id = EXCLUDED.student_cv_id,
                         updated_at = NOW()
           RETURNING id, updated_at`,
          [studentId, jobId, cvGate.studentCvId || null],
        );
    const row = res.rows[0];
    await clearExclusionAfterSuccess({ studentId, driveId, jobId });
    return { ok: true, id: String(row.id), savedAt: new Date(row.updated_at).toISOString() };
  } catch (err) {
    if (isMissingDraftTable(err)) return fail(503, DRAFT_ERR_UNAVAILABLE);
    throw err;
  }
}

/**
 * Delete one of the signed-in student's drafts. Returns 404 for any other id, so another
 * student's draft cannot be removed or probed.
 * @returns {Promise<{ ok: true } | { ok: false, status: number, error: string }>}
 */
export async function discardApplicationDraft({ userId, draftId }) {
  if (!isUuid(String(draftId || ''))) return fail(404, 'Draft not found');
  try {
    const res = await query(
      `DELETE FROM student_application_drafts d
       USING student_profiles sp
       WHERE d.id = $1::uuid AND sp.id = d.student_id AND sp.user_id = $2::uuid
       RETURNING d.id`,
      [draftId, userId],
    );
    if (!res.rowCount) return fail(404, 'Draft not found');
    return { ok: true };
  } catch (err) {
    if (isMissingDraftTable(err)) return fail(404, 'Draft not found');
    throw err;
  }
}

/**
 * Clean-up after a successful submit. Best effort: never throws, so a draft problem can never fail
 * a real application. The tracker also hides any draft that has a matching application.
 */
export async function deleteDraftAfterSubmit({ studentId, driveId = null, jobId = null }) {
  if (!studentId || (!driveId && !jobId)) return;
  try {
    if (driveId) {
      await query(
        `DELETE FROM student_application_drafts WHERE student_id = $1::uuid AND drive_id = $2::uuid`,
        [studentId, driveId],
      );
    } else {
      await query(
        `DELETE FROM student_application_drafts WHERE student_id = $1::uuid AND job_id = $2::uuid`,
        [studentId, jobId],
      );
    }
  } catch (err) {
    if (!isMissingDraftTable(err)) {
      console.error('deleteDraftAfterSubmit failed (ignored)', err?.message || err);
    }
  }
}
