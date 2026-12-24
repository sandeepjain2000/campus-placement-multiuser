import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { resolveAlumniStudentFlag } from '@/lib/studentAlumniServer';
import { resolveStudentPlacementTenantIds } from '@/lib/sessionTenant';
import { getOrCreateStudentProfileId } from '@/lib/studentServer';
import { getStudentBrowseGate } from '@/lib/studentBrowseGate';
import { loadStudentPreferenceSuggestions } from '@/lib/studentPreferenceSuggestions';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function __platform_GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || session.user.role !== 'student') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const userId = session.user.id;
    const sessionTenant = session.user.tenantId || session.user.tenant_id;
    const tenantIds = await resolveStudentPlacementTenantIds(userId, sessionTenant);
    const isAlumni = await resolveAlumniStudentFlag(userId, session.user);
    const studentProfileId = await getOrCreateStudentProfileId(userId);
    const browseGate = studentProfileId
      ? await getStudentBrowseGate(studentProfileId, tenantIds[0] || sessionTenant || null)
      : { canBrowseListings: false };
    const suggestions = await loadStudentPreferenceSuggestions({
      tenantIds,
      tenantId: tenantIds[0] || sessionTenant || null,
      isAlumni,
      canBrowse: Boolean(browseGate.canBrowseListings),
    });
    return NextResponse.json(suggestions);
  } catch (error) {
    console.error('GET /api/student/profile/preference-suggestions', error);
    return NextResponse.json({ error: 'Failed to load preference suggestions' }, { status: 500 });
  }
}

const handlers = withApiHandlers({ GET: __platform_GET }, { context: 'api_student_profile_preference_suggestions' });
export const GET = handlers.GET;
