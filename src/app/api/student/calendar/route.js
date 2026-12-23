import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import { getOrCreateStudentProfileId } from '@/lib/studentServer';
import { AND_DRIVE_NOT_DELETED } from '@/lib/softDeleteSql';
import { SP_ACTIVE_CLAUSE } from '@/lib/studentProfileActive';
import { ALUMNI_JOB_TYPES } from '@/lib/studentAlumni';
import { resolveAlumniStudentFlag } from '@/lib/studentAlumniServer';
import { jobPostingNotDeletedSql, jobVisibilityCollegeApprovedSql } from '@/lib/migrationReady';
import { resolveStudentPlacementTenantIds } from '@/lib/sessionTenant';
import { uuidInClause } from '@/lib/sqlPlaceholders';
import { studentListedJobPostingSql } from '@/lib/studentOpportunityQuery';

export const dynamic = 'force-dynamic';
import { withApiHandlers } from '@/lib/platformErrorRoute';
export const revalidate = 0;




function rowDateToYmd(v) {
  if (v == null) return '';
  if (typeof v === 'string') {
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(v.trim());
    if (m) return m[1];
  }
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${day}`;
}

async function __platform_GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'student') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userId = session.user.id || session.user.sub;
    const studentId = await getOrCreateStudentProfileId(userId);
    if (!studentId) return NextResponse.json({ events: [] });

    if (await resolveAlumniStudentFlag(userId, session.user)) {
      const sessionTenant = session.user.tenantId || session.user.tenant_id;
      const tenantIds = await resolveStudentPlacementTenantIds(userId, sessionTenant);
      if (!tenantIds.length) return NextResponse.json({ events: [], audience: 'alumni' });
      const { sql: tenantInSql, params: tenantInParams } = uuidInClause(tenantIds, 1);
      const typesIdx = tenantInParams.length + 1;
      const collegeApprovedSql = await jobVisibilityCollegeApprovedSql();
      const listedSql = studentListedJobPostingSql('jp');
      const jpNotDeletedSql = await jobPostingNotDeletedSql('jp');
      const alumniJobs = await query(
        `SELECT jp.id, COALESCE(ep.company_name, 'Company') AS company,
                jp.title AS role, jp.application_deadline, jp.status
         FROM job_postings jp
         LEFT JOIN employer_profiles ep ON ep.id = jp.employer_id
         WHERE jp.job_type = ANY($${typesIdx}::text[])
           AND jp.application_deadline IS NOT NULL
           ${jpNotDeletedSql}
           AND ${listedSql}
           AND EXISTS (
             SELECT 1
             FROM job_posting_visibility jpv
             INNER JOIN employer_approvals ea
               ON ea.employer_id = jp.employer_id
              AND ea.tenant_id = jpv.tenant_id
              AND ea.status = 'approved'
             WHERE jpv.job_id = jp.id
               AND jpv.tenant_id IN (${tenantInSql})
               ${collegeApprovedSql}
           )
         ORDER BY jp.application_deadline ASC, jp.created_at DESC
         LIMIT 500`,
        [...tenantInParams, ALUMNI_JOB_TYPES],
      );
      const events = alumniJobs.rows.map((r) => ({
        id: r.id,
        date: rowDateToYmd(r.application_deadline),
        title: `${r.company} — ${r.role || 'Alumni job'} deadline`,
        type: 'deadline',
        status: r.status || 'published',
      }));
      return NextResponse.json({ events, audience: 'alumni' });
    }

    /* Same visibility rules as GET /api/student/drives — avoids calendar vs browse mismatch */
    const res = await query(
      `SELECT d.id, COALESCE(ep.company_name, 'Company') AS company,
              d.title AS role, d.drive_date, d.drive_type, d.status
       FROM placement_drives d
       LEFT JOIN employer_profiles ep ON ep.id = d.employer_id
       JOIN student_profiles sp ON sp.id = $1::uuid
       WHERE d.tenant_id = sp.tenant_id AND ${SP_ACTIVE_CLAUSE}
         AND d.status IN ('approved', 'scheduled') ${AND_DRIVE_NOT_DELETED}
       ORDER BY d.drive_date ASC, d.created_at DESC
       LIMIT 500`,
      [studentId],
    );

    const events = res.rows.map((r) => ({
      id: r.id,
      date: rowDateToYmd(r.drive_date),
      title: `${r.company} — ${r.role || 'Drive'}`,
      type: r.drive_type || 'on_campus',
      status: r.status || 'scheduled',
    }));

    return NextResponse.json({ events });
  } catch (error) {
    console.error('GET /api/student/calendar', error);
    return NextResponse.json({ error: 'Failed to load student calendar' }, { status: 500 });
  }
}


const __platformApiHandlers = withApiHandlers({
  GET: __platform_GET,
}, { context: 'api_student_calendar' });
export const GET = __platformApiHandlers.GET;
