import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { resolveAlumniStudentFlag } from '@/lib/studentAlumniServer';
import { saveApplicationDraft } from '@/lib/studentApplicationDrafts';
import { withApiHandlers } from '@/lib/platformErrorRoute';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * POST /api/student/application-drafts
 * Explicit "Save draft" from the apply dialog. Body: { driveId | jobId, cvId?, locationPreference? }.
 * Creates or updates the one draft for that student and opening. Sends no notification and creates
 * no application; submitting still goes through the existing apply routes.
 */
async function __platform_POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'student') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const userId = session.user.id || session.user.sub;
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const isAlumni = await resolveAlumniStudentFlag(userId, session.user);

  const result = await saveApplicationDraft({
    userId,
    sessionTenantId: session.user.tenantId || session.user.tenant_id || null,
    isAlumni,
    body,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ success: true, id: result.id, savedAt: result.savedAt });
}

const __platformApiHandlers = withApiHandlers(
  { POST: __platform_POST },
  { context: 'api_student_application_drafts' },
);
export const POST = __platformApiHandlers.POST;
