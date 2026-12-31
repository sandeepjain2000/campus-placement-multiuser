/**
 * Opportunity re-check and set-based recipient selection for Instant Job Alerts.
 *
 * Every rule reuses the existing function or definition. Inputs are loaded for all candidates in a fixed
 * number of queries (never one query per student), then the existing pure rules are applied per row:
 *   evaluateStudentProfileForBrowse, getApplyBlockReason, resolveStudentResumeUrl / isAuthoritativeResumeUrl.
 * The bulk loaders live next to the per-student functions they mirror and are covered by parity tests.
 */
import { query } from '@/lib/db';
import { hasColumn } from '@/lib/migrationReady';
import { AND_DRIVE_NOT_DELETED, AND_JP_NOT_DELETED } from '@/lib/softDeleteSql';
import { SP_ACTIVE_CLAUSE } from '@/lib/studentProfileActive';
import { assertActiveEmployerTieUp } from '@/lib/employerTieUp';
import { toDateOnlyString, validateDriveDateForApply } from '@/lib/dateOnly';
import { driveEligibilityOpportunity } from '@/lib/placementDriveJobFields';
import { getApplyBlockReason, postingEligibilityFromJobRow } from '@/lib/getApplyBlockReason';
import { evaluateStudentProfileForBrowse } from '@/lib/studentProfileCompletion';
import { normalizeGraduationYear, resolveEffectiveStudentBatchYear } from '@/lib/studentBatch';
import {
  resolveStudentEligibilityGroupCode,
  resolveStudentEligibilityGroupName,
} from '@/lib/academicTaxonomy/mapProgram';
import { loadStudentHasResumeBulk } from '@/lib/studentCv';
import { loadStudentPlacementLocksBulk } from '@/lib/studentApplyEligibility';
import { loadStudentInternshipSelectionLocksBulk } from '@/lib/internshipPlacementRules';
import { loadStudentsWithOpportunityRecordsBulk } from '@/lib/studentOpportunityExclusions';
import { isAlumniJobType } from '@/lib/studentAlumni';

/** @param {string} jobType */
export function kindForJobType(jobType) {
  const jt = String(jobType || '').toLowerCase();
  if (jt === 'internship') return 'internship';
  if (jt === 'short_project') return 'project';
  if (jt === 'hackathon') return 'hackathon';
  if (isAlumniJobType(jt)) return 'alumni_job';
  return null;
}

/**
 * Re-read the opportunity after the approval commit and confirm it is still open for this campus.
 * @param {{ kind: string, opportunityId: string, tenantId: string }} p
 * @returns {Promise<{ ok: true, opportunity: object } | { ok: false, reason: string }>}
 */
export async function loadOpenOpportunity({ kind, opportunityId, tenantId }) {
  if (kind === 'drive') {
    let r;
    try {
      r = await query(
        `SELECT d.id, d.title, d.tenant_id, d.employer_id, d.drive_date, d.status, d.created_at,
                d.min_cgpa, d.max_backlogs, d.eligible_branches, d.batch_year, d.application_deadline,
                ep.company_name
         FROM placement_drives d
         JOIN employer_profiles ep ON ep.id = d.employer_id
         WHERE d.id = $1::uuid AND d.tenant_id = $2::uuid AND d.status IN ('approved', 'scheduled')
           ${AND_DRIVE_NOT_DELETED}`,
        [opportunityId, tenantId],
      );
    } catch (e) {
      if (e?.code !== '42703') throw e;
      r = await query(
        `SELECT d.id, d.title, d.tenant_id, d.employer_id, d.drive_date, d.status, d.created_at, ep.company_name
         FROM placement_drives d
         JOIN employer_profiles ep ON ep.id = d.employer_id
         WHERE d.id = $1::uuid AND d.tenant_id = $2::uuid AND d.status IN ('approved', 'scheduled')
           ${AND_DRIVE_NOT_DELETED}`,
        [opportunityId, tenantId],
      );
    }
    const row = r.rows[0];
    if (!row) return { ok: false, reason: 'not_open' };
    const dateCheck = validateDriveDateForApply(toDateOnlyString(row.drive_date));
    if (!dateCheck.ok) return { ok: false, reason: 'drive_date_passed' };
    const tie = await assertActiveEmployerTieUp(tenantId, row.employer_id);
    if (!tie.ok) return { ok: false, reason: 'tie_up_inactive' };
    return {
      ok: true,
      opportunity: {
        kind,
        id: row.id,
        title: row.title,
        companyName: row.company_name,
        createdAt: row.created_at,
        eligibility: driveEligibilityOpportunity(row),
        openStatuses: ['approved', 'scheduled'],
        skipCampusPlacementCriteria: false,
        alumni: false,
      },
    };
  }

  const r = await query(
    `SELECT jp.id, jp.title, jp.job_type, jp.employer_id, jp.status, jp.published_at, jp.created_at,
            jp.min_cgpa, jp.max_backlogs, jp.eligible_branches, jp.batch_year, jp.application_deadline,
            ep.company_name
     FROM job_postings jp
     JOIN employer_profiles ep ON ep.id = jp.employer_id
     JOIN job_posting_visibility jpv
       ON jpv.job_id = jp.id AND jpv.tenant_id = $2::uuid AND jpv.college_status = 'approved'
     WHERE jp.id = $1::uuid AND jp.status = 'published' ${AND_JP_NOT_DELETED}`,
    [opportunityId, tenantId],
  );
  const row = r.rows[0];
  if (!row) return { ok: false, reason: 'not_open' };
  if (kindForJobType(row.job_type) !== kind) return { ok: false, reason: 'kind_changed' };
  const tie = await assertActiveEmployerTieUp(tenantId, row.employer_id);
  if (!tie.ok) return { ok: false, reason: 'tie_up_inactive' };
  const alumni = kind === 'alumni_job';
  const { opportunity: eligibility } = postingEligibilityFromJobRow(
    alumni ? { ...row, min_cgpa: null, max_backlogs: null, eligible_branches: null, batch_year: null } : row,
  );
  return {
    ok: true,
    opportunity: {
      kind,
      id: row.id,
      title: row.title,
      companyName: row.company_name,
      publishedAt: row.published_at,
      createdAt: row.created_at,
      eligibility,
      openStatuses: undefined,
      skipCampusPlacementCriteria: alumni,
      alumni,
    },
  };
}

/** Candidate rows for the approving campus. Membership follows the listings: postings use the three-column rule. */
async function loadCandidates({ kind, tenantId, alumni }) {
  const hasMember = await hasColumn('student_profiles', 'member_tenant_id');
  const hasAux = await hasColumn('student_profiles', 'aux_profile');
  const membership = kind === 'drive'
    ? 'u.tenant_id = $1::uuid'
    : (hasMember
      ? '($1::uuid IN (sp.tenant_id, sp.member_tenant_id, u.tenant_id))'
      : '($1::uuid IN (sp.tenant_id, u.tenant_id))');
  const r = await query(
    `SELECT u.id AS user_id, sp.id AS student_id, sp.tenant_id AS profile_tenant_id,
            sp.roll_number, sp.branch, sp.department, sp.cgpa, u.phone AS user_phone,
            sp.batch_year, sp.graduation_year, sp.joining_academic_year, sp.backlogs_active,
            sp.placement_status, sp.resume_url, ${hasAux ? 'sp.aux_profile' : 'NULL::jsonb AS aux_profile'}
     FROM users u
     JOIN student_profiles sp ON sp.user_id = u.id
     WHERE u.role = 'student' AND u.is_active = true AND ${SP_ACTIVE_CLAUSE}
       AND COALESCE(sp.is_alumni, false) = $2::boolean
       AND ${membership}
     ORDER BY u.id`,
    [tenantId, alumni],
  );
  return r.rows;
}

function studentShape(row, { hasResume, isPlacementLocked }) {
  const cgpaRaw = row.cgpa;
  const cgpa = cgpaRaw != null && cgpaRaw !== '' && !Number.isNaN(Number(cgpaRaw)) ? Number(cgpaRaw) : null;
  const aux = row.aux_profile && typeof row.aux_profile === 'object' && !Array.isArray(row.aux_profile) ? row.aux_profile : {};
  return {
    cgpa,
    branch: row.branch || '',
    department: row.department || '',
    batchYear: resolveEffectiveStudentBatchYear({
      batchYear: row.batch_year,
      graduationYear: row.graduation_year,
      joining_academic_year: row.joining_academic_year,
      batchLabel: aux.batchLabel,
      joiningAcademicYear: aux.joiningAcademicYear,
    }),
    graduationYear: normalizeGraduationYear(row.graduation_year),
    backlogsActive: Number(row.backlogs_active ?? 0),
    hasResume,
    isPlacementLocked,
    eligibilityGroupCode: resolveStudentEligibilityGroupCode(aux),
    eligibilityGroupName: resolveStudentEligibilityGroupName(aux),
  };
}

/**
 * Select who should receive an in-app alert for one opportunity. A fixed number of queries.
 * @param {{ kind: string, opportunity: object, tenantId: string }} p
 * @returns {Promise<{ candidates: number, userIds: string[], skipped: Record<string, number> }>}
 */
export async function selectRecipients({ kind, opportunity, tenantId }) {
  const alumni = Boolean(opportunity.alumni);
  const rows = await loadCandidates({ kind, tenantId, alumni });
  const skipped = {};
  const bump = (reason) => { skipped[reason] = (skipped[reason] || 0) + 1; };
  if (!rows.length) return { candidates: 0, userIds: [], skipped };

  const studentIds = rows.map((r) => String(r.student_id));
  const [resumeMap, lockMap, internshipLocks, recordIds] = await Promise.all([
    loadStudentHasResumeBulk(rows.map((r) => ({ studentId: r.student_id, resumeUrl: r.resume_url }))),
    loadStudentPlacementLocksBulk(
      rows.map((r) => ({
        studentId: r.student_id,
        placementStatus: r.placement_status,
        tenantId: r.profile_tenant_id,
        isAlumni: alumni,
      })),
      tenantId,
    ),
    kind === 'internship' ? loadStudentInternshipSelectionLocksBulk(studentIds) : Promise.resolve(new Map()),
    loadStudentsWithOpportunityRecordsBulk({
      kind: kind === 'drive' ? 'drive' : 'job',
      opportunityId: opportunity.id,
      studentIds,
    }),
  ]);

  const userIds = [];
  for (const row of rows) {
    const sid = String(row.student_id);
    const hasResume = resumeMap.get(sid) === true;
    const profileEval = evaluateStudentProfileForBrowse(row);
    if (!profileEval.profileComplete || !hasResume) { bump('browse_gate'); continue; }
    if (recordIds.has(sid)) { bump('existing_record'); continue; }
    const selectedJobId = internshipLocks.get(sid);
    const internshipLocked = Boolean(selectedJobId) && selectedJobId !== String(opportunity.id);
    const student = studentShape(row, { hasResume, isPlacementLocked: lockMap.get(sid) === true });
    const reason = getApplyBlockReason(opportunity.eligibility, student, {
      ...(opportunity.openStatuses ? { openStatuses: opportunity.openStatuses } : {}),
      skipCampusPlacementCriteria: opportunity.skipCampusPlacementCriteria,
      internshipLocked,
    });
    if (reason) { bump(student.isPlacementLocked ? 'placement_lock' : internshipLocked ? 'internship_lock' : 'criteria'); continue; }
    userIds.push(String(row.user_id));
  }
  return { candidates: rows.length, userIds, skipped };
}
