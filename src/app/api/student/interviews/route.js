import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import { toDateOnlyString } from '@/lib/dateOnly';
import { AND_APP_NOT_DELETED, AND_DRIVE_PD_NOT_DELETED } from '@/lib/softDeleteSql';
import { STUDENT_PROFILE_ACTIVE_CLAUSE } from '@/lib/studentProfileActive';
import { resolveAlumniStudentFlag } from '@/lib/studentAlumniServer';
import { ALUMNI_JOB_TYPES } from '@/lib/studentAlumni';
import { AND_JP_NOT_DELETED, AND_PA_NOT_DELETED } from '@/lib/softDeleteSql';

export const dynamic = 'force-dynamic';
import { withApiHandlers } from '@/lib/platformErrorRoute';
export const revalidate = 0;




async function __platform_GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'student') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = session.user.id;
    const studentRes = await query(
      `SELECT id
       FROM student_profiles
       WHERE user_id = $1 AND ${STUDENT_PROFILE_ACTIVE_CLAUSE}
       LIMIT 1`,
      [userId]
    );
    const studentId = studentRes.rows[0]?.id;
    if (!studentId) return NextResponse.json({ interviews: [] });

    if (await resolveAlumniStudentFlag(userId, session.user)) {
      const alumniRes = await query(
        `SELECT
           pa.id,
           ep.company_name AS company,
           ep.website AS website,
           jp.title AS round,
           NULL::timestamp AS interview_date,
           NULL::time AS interview_time,
           jp.work_mode AS mode,
           COALESCE(array_to_string(jp.locations, ', '), 'TBD') AS location,
           pa.status
         FROM program_applications pa
         JOIN job_postings jp ON jp.id = pa.job_id
         LEFT JOIN employer_profiles ep ON ep.id = jp.employer_id
         WHERE pa.student_id = $1 ${AND_PA_NOT_DELETED} ${AND_JP_NOT_DELETED}
           AND jp.job_type = ANY($2::text[])
           AND pa.status IN ('shortlisted', 'in_progress', 'selected')
         ORDER BY jp.application_deadline ASC NULLS LAST, pa.applied_at DESC`,
        [studentId, ALUMNI_JOB_TYPES],
      ).catch(async (err) => {
        if (err?.code !== '42703') throw err;
        return query(
          `SELECT
             pa.id,
             ep.company_name AS company,
             ep.website AS website,
             jp.title AS round,
             NULL::timestamp AS interview_date,
             NULL::time AS interview_time,
             NULL::text AS mode,
             'TBD' AS location,
             pa.status
           FROM program_applications pa
           JOIN job_postings jp ON jp.id = pa.job_id
           LEFT JOIN employer_profiles ep ON ep.id = jp.employer_id
           WHERE pa.student_id = $1 ${AND_PA_NOT_DELETED} ${AND_JP_NOT_DELETED}
             AND jp.job_type = ANY($2::text[])
             AND pa.status IN ('shortlisted', 'in_progress', 'selected')
           ORDER BY pa.applied_at DESC`,
          [studentId, ALUMNI_JOB_TYPES],
        );
      });
      const interviews = alumniRes.rows.map((row) => ({
        id: row.id,
        company: row.company || 'Company',
        website: row.website || null,
        round: row.round || 'Interview Round',
        date: null,
        time: '',
        mode: row.mode ? String(row.mode).replace(/_/g, ' ') : 'TBD',
        location: row.location || 'TBD',
        status: row.status === 'selected' ? 'Completed' : 'Scheduled',
      }));
      return NextResponse.json({ interviews, audience: 'alumni' });
    }

    const interviewsRes = await query(
      `SELECT
         a.id,
         ep.company_name AS company,
         ep.website AS website,
         COALESCE(dr.title, CONCAT('Round ', a.current_round::text)) AS round,
         pd.drive_date AS interview_date,
         COALESCE(dr.start_time, pd.start_time) AS interview_time,
         pd.drive_type AS mode,
         COALESCE(dr.venue, pd.venue, 'TBD') AS location,
         a.status
       FROM applications a
       JOIN placement_drives pd ON pd.id = a.drive_id
       LEFT JOIN employer_profiles ep ON ep.id = pd.employer_id
       LEFT JOIN drive_rounds dr
         ON dr.drive_id = pd.id
        AND dr.round_number = CASE WHEN a.current_round > 0 THEN a.current_round ELSE 1 END
       WHERE a.student_id = $1 ${AND_APP_NOT_DELETED} ${AND_DRIVE_PD_NOT_DELETED}
         AND a.status IN ('shortlisted', 'in_progress', 'selected')
       ORDER BY pd.drive_date ASC NULLS LAST, COALESCE(dr.start_time, pd.start_time) ASC NULLS LAST`,
      [studentId]
    );

    const interviews = interviewsRes.rows.map((row) => ({
      id: row.id,
      company: row.company || 'Company',
      website: row.website || null,
      round: row.round || 'Interview Round',
      date: row.interview_date ? toDateOnlyString(row.interview_date) : null,
      time: row.interview_time ? String(row.interview_time).slice(0, 5) : '',
      mode: row.mode === 'virtual' ? 'Virtual' : row.mode === 'on_campus' ? 'On-Campus' : 'Hybrid',
      location: row.location || 'TBD',
      status: row.status === 'selected' ? 'Completed' : 'Scheduled',
    }));

    return NextResponse.json({ interviews });
  } catch (error) {
    console.error('GET /api/student/interviews', error);
    return NextResponse.json({ error: 'Failed to load interviews' }, { status: 500 });
  }
}


const __platformApiHandlers = withApiHandlers({
  GET: __platform_GET,
}, { context: 'api_student_interviews' });
export const GET = __platformApiHandlers.GET;
