/**
 * Assessment CSV / online result eligibility.
 * Matches student apply account-type rules and posting graduation batch.
 * Server-only: uses the given pg client.
 */
import { isAlumniJobType } from '@/lib/studentAlumni';
import { evaluateBatchYearEligibility } from '@/lib/postingEligibilityCriteria';

export const ASSESSMENT_ALUMNI_CAMPUS_REJECT =
  'Campus placement programs are not available to alumni accounts.';
export const ASSESSMENT_CAMPUS_ALUMNI_JOB_REJECT =
  'Alumni job listings are only available to alumni accounts.';

/**
 * Alumni may be assessed only on alumni jobs. Campus students may be assessed
 * on internships, projects, hackathons and drives.
 *
 * @param {{ isAlumni?: boolean, isDrive?: boolean, jobType?: string | null }} args
 * @returns {string | null}
 */
export function getAssessmentAccountTypeBlock({ isAlumni, isDrive, jobType } = {}) {
  const alumni = isAlumni === true;
  if (isDrive || !isAlumniJobType(jobType)) {
    return alumni ? ASSESSMENT_ALUMNI_CAMPUS_REJECT : null;
  }
  return alumni ? null : ASSESSMENT_CAMPUS_ALUMNI_JOB_REJECT;
}

/**
 * Load job type / drive flag and posting graduation batch for one assessment target.
 *
 * @param {{ query: Function }} client
 * @param {{ employerId: string, driveId?: string | null, jobId?: string | null }} target
 */
export async function loadAssessmentTargetEligibility(client, { employerId, driveId, jobId }) {
  if (driveId) {
    const drive = await client.query(
      `SELECT batch_year
       FROM placement_drives
       WHERE id = $1::uuid AND employer_id = $2::uuid
       LIMIT 1`,
      [driveId, employerId],
    );
    return {
      isDrive: true,
      jobType: null,
      batchYear: drive.rows[0]?.batch_year != null ? Number(drive.rows[0].batch_year) : null,
    };
  }

  if (!jobId) {
    return { isDrive: false, jobType: null, batchYear: null };
  }

  const job = await client.query(
    `SELECT job_type, batch_year
     FROM job_postings
     WHERE id = $1::uuid AND employer_id = $2::uuid
     LIMIT 1`,
    [jobId, employerId],
  );
  return {
    isDrive: false,
    jobType: job.rows[0]?.job_type || null,
    batchYear: job.rows[0]?.batch_year != null ? Number(job.rows[0].batch_year) : null,
  };
}

/**
 * Block reason when this student cannot be assessed for the target, or null.
 *
 * @param {{ query: Function }} client
 * @param {{
 *   studentProfileId: string,
 *   employerId: string,
 *   driveId?: string | null,
 *   jobId?: string | null,
 *   target?: { isDrive?: boolean, jobType?: string | null, batchYear?: number | null },
 * }} args
 * @returns {Promise<string | null>}
 */
export async function getAssessmentStudentTargetBlock(
  client,
  { studentProfileId, employerId, driveId, jobId, target = null },
) {
  const studentRes = await client.query(
    `SELECT COALESCE(is_alumni, false) AS is_alumni, graduation_year
     FROM student_profiles
     WHERE id = $1::uuid
     LIMIT 1`,
    [studentProfileId],
  );
  if (!studentRes.rows.length) return 'Student profile not found';

  const resolved = target || (await loadAssessmentTargetEligibility(client, { employerId, driveId, jobId }));
  const typeBlock = getAssessmentAccountTypeBlock({
    isAlumni: studentRes.rows[0].is_alumni === true,
    isDrive: Boolean(resolved.isDrive),
    jobType: resolved.jobType,
  });
  if (typeBlock) return typeBlock;

  const batchCheck = evaluateBatchYearEligibility(resolved.batchYear, studentRes.rows[0].graduation_year);
  if (!batchCheck.eligible && batchCheck.reason) return batchCheck.reason;
  return null;
}
