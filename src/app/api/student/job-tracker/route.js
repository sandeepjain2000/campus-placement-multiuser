import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { resolveAlumniStudentFlag } from '@/lib/studentAlumniServer';
import { loadStudentJobTracker } from '@/lib/studentJobTrackerData';
import { withApiHandlers } from '@/lib/platformErrorRoute';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/student/job-tracker
 * Read-only. Every application, offer and PPO state, and saved drafts for the signed-in student or
 * alumnus, already grouped into Active, Incomplete, Outcomes and Withdrawn. Writes nothing.
 * Audience (drives and campus programs versus alumni jobs) comes from the database, not the JWT.
 */
async function __platform_GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'student') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userId = session.user.id || session.user.sub;
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isAlumni = await resolveAlumniStudentFlag(userId, session.user);
    const tracker = await loadStudentJobTracker({ userId, isAlumni });
    return NextResponse.json(tracker);
  } catch (error) {
    console.error('GET /api/student/job-tracker', error);
    return NextResponse.json({ error: 'Failed to load your applications' }, { status: 503 });
  }
}

const __platformApiHandlers = withApiHandlers(
  { GET: __platform_GET },
  { context: 'api_student_job_tracker' },
);
export const GET = __platformApiHandlers.GET;
