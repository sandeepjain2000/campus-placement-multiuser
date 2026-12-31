import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { getUserPreferenceState, setUserEmailPreference } from '@/lib/jobAlerts/preferences';
import { withApiHandlers } from '@/lib/platformErrorRoute';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function currentStudentId() {
  const session = await getServerSession(authOptions);
  const user = session?.user;
  return user?.id && user.role === 'student' ? String(user.id) : null;
}

/** Own job-alert email switch. Only owner-confirmed pilot users see anything; everyone else gets pilotEligible: false. */
async function __platform_GET() {
  const userId = await currentStudentId();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await getUserPreferenceState(userId));
  } catch (error) {
    console.error('GET /api/student/alert-preferences', error);
    return NextResponse.json({ error: 'Failed to load alert preferences' }, { status: 500 });
  }
}

/** Change the signed-in user's own switch. The user id always comes from the session, never from the request. */
async function __platform_PATCH(request) {
  const userId = await currentStudentId();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  try {
    const result = await setUserEmailPreference(userId, body?.emailEnabled);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ success: true, ...(await getUserPreferenceState(userId)) });
  } catch (error) {
    console.error('PATCH /api/student/alert-preferences', error);
    return NextResponse.json({ error: 'Could not save your preference.' }, { status: 500 });
  }
}

const __platformApiHandlers = withApiHandlers({ GET: __platform_GET, PATCH: __platform_PATCH }, { context: 'api_student_alert_preferences' });
export const GET = __platformApiHandlers.GET;
export const PATCH = __platformApiHandlers.PATCH;
