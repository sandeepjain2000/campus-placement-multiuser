/**
 * Read-only queries for Skill Insights. Visibility predicates are strict on purpose: if a column is
 * missing the query fails, rather than widening what is counted.
 */
import { query as defaultQuery } from '@/lib/db';
import { sqlEmployerTieUpIsActive } from '@/lib/employerTieUpShared';
import { andNotDeleted } from '@/lib/softDeleteSql';
import { uuidInClause } from '@/lib/sqlPlaceholders';
import { SP_ACTIVE_CLAUSE } from '@/lib/studentProfileActive';
import { COUNTED_DRIVE_STATUSES, DRIVE_TYPE, LIMITS } from '@/lib/skillInsights/config';

export const SQL_TAG = {
  postings: '/* skill-insights:postings */',
  drives: '/* skill-insights:drives */',
  students: '/* skill-insights:students */',
  profile: '/* skill-insights:profile */',
};

const POSTING_DATE = "COALESCE(jp.published_at, jp.created_at AT TIME ZONE 'UTC')";
const DRIVE_DATE = "(COALESCE(d.approved_at, d.created_at) AT TIME ZONE 'UTC')";

const STUDENT_COLUMNS = `sp.department, sp.branch, sp.graduation_year,
       jsonb_build_object(
         'eligibilityGroupCode', sp.aux_profile->'eligibilityGroupCode',
         'eligibility_group_code', sp.aux_profile->'eligibility_group_code',
         'eligibilityGroupName', sp.aux_profile->'eligibilityGroupName',
         'eligibility_group_name', sp.aux_profile->'eligibility_group_name') AS eligibility_aux,
       ARRAY(SELECT ss.skill_name::text FROM student_skills ss
             WHERE ss.student_id = sp.id AND ss.skill_name IS NOT NULL) AS skills`;

export function postingsQuery({ tenantIds, types, from, to }) {
  const n = tenantIds.length;
  const tenants = uuidInClause(tenantIds, 1);
  return {
    text: `${SQL_TAG.postings}
SELECT jp.id, jp.employer_id, jp.job_type, jp.skills_required, jp.eligible_branches, jp.batch_year,
       ${POSTING_DATE} AS dated_at
FROM job_postings jp
INNER JOIN employer_profiles ep ON ep.id = jp.employer_id
WHERE jp.job_type = ANY($${n + 1}::text[])
  ${andNotDeleted('jp')}
  AND (jp.status = 'published' OR (jp.status = 'closed' AND jp.published_at IS NOT NULL))
  AND ${POSTING_DATE} >= $${n + 2}::timestamptz
  AND ${POSTING_DATE} <= $${n + 3}::timestamptz
  AND EXISTS (
    SELECT 1 FROM job_posting_visibility jpv
    INNER JOIN employer_approvals ea
      ON ea.employer_id = jp.employer_id AND ea.tenant_id = jpv.tenant_id AND ${sqlEmployerTieUpIsActive('ea')}
    WHERE jpv.job_id = jp.id AND jpv.tenant_id IN (${tenants.sql}) AND jpv.college_status = 'approved')
ORDER BY dated_at DESC, jp.id
LIMIT ${LIMITS.maxOpportunities + 1}`,
    values: [...tenants.params, types, from.toISOString(), to.toISOString()],
  };
}

export function drivesQuery({ tenantId, from, to }) {
  return {
    text: `${SQL_TAG.drives}
SELECT d.id, d.employer_id, d.job_id, d.skills_required, d.eligible_branches, d.batch_year,
       ${DRIVE_DATE} AS dated_at
FROM placement_drives d
INNER JOIN employer_profiles ep ON ep.id = d.employer_id
WHERE d.tenant_id = $1::uuid
  ${andNotDeleted('d')}
  AND d.status = ANY($2::text[])
  AND ${DRIVE_DATE} BETWEEN $3::timestamptz AND $4::timestamptz
  AND EXISTS (
    SELECT 1 FROM employer_approvals ea
    WHERE ea.employer_id = d.employer_id AND ea.tenant_id = d.tenant_id AND ${sqlEmployerTieUpIsActive('ea')})
ORDER BY dated_at DESC, d.id
LIMIT ${LIMITS.maxOpportunities + 1}`,
    values: [tenantId, COUNTED_DRIVE_STATUSES, from.toISOString(), to.toISOString()],
  };
}

export function collegeStudentsQuery(tenantId) {
  return {
    text: `${SQL_TAG.students}
SELECT ${STUDENT_COLUMNS}
FROM student_profiles sp
WHERE sp.tenant_id = $1::uuid AND ${SP_ACTIVE_CLAUSE} AND COALESCE(sp.is_alumni, false) = false
ORDER BY sp.id
LIMIT ${LIMITS.maxStudents + 1}`,
    values: [tenantId],
  };
}

export function studentProfileQuery(userId) {
  return {
    text: `${SQL_TAG.profile}
SELECT sp.id, COALESCE(sp.is_alumni, false) AS is_alumni, ${STUDENT_COLUMNS}
FROM student_profiles sp
WHERE sp.user_id = $1::uuid AND ${SP_ACTIVE_CLAUSE}
LIMIT 1`,
    values: [userId],
  };
}

const run = async (q, { text, values }) => (await q(text, values)).rows;

export async function loadStudentProfileRow(userId, q = defaultQuery) {
  return (await run(q, studentProfileQuery(userId)))[0] || null;
}

export async function loadCollegeStudentRows(tenantId, q = defaultQuery) {
  const rows = await run(q, collegeStudentsQuery(tenantId));
  return rows.length > LIMITS.maxStudents ? { tooLarge: true, rows: [] } : { tooLarge: false, rows };
}

export async function loadOpportunityRows({ postingTenantIds, driveTenantId, types, range }, q = defaultQuery) {
  const postingTypes = types.filter((t) => t !== DRIVE_TYPE);
  const [postingRows, driveRows] = await Promise.all([
    postingTypes.length && postingTenantIds.length
      ? run(q, postingsQuery({ tenantIds: postingTenantIds, types: postingTypes, ...range }))
      : [],
    types.includes(DRIVE_TYPE) && driveTenantId ? run(q, drivesQuery({ tenantId: driveTenantId, ...range })) : [],
  ]);
  if (postingRows.length + driveRows.length > LIMITS.maxOpportunities) {
    return { tooLarge: true, postingRows: [], driveRows: [] };
  }
  return { tooLarge: false, postingRows, driveRows };
}
