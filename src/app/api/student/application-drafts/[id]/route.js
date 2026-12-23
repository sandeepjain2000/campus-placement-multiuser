import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { discardApplicationDraft } from '@/lib/studentApplicationDrafts';
import { withApiHandlers } from '@/lib/platformErrorRoute';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * DELETE /api/student/application-drafts/[id]
 * Discard one of the signed-in student's own drafts. Any other id returns 404.
 */
async function __platform_DELETE(_request, { params }) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'student') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const userId = session.user.id || session.user.sub;
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const result = await discardApplicationDraft({ userId, draftId: id });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ success: true });
}

const __platformApiHandlers = withApiHandlers(
  { DELETE: __platform_DELETE },
  { context: 'api_student_application_drafts_id' },
);
export const DELETE = __platformApiHandlers.DELETE;
