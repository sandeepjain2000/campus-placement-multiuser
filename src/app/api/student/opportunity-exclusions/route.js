import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { getOrCreateStudentProfileId } from '@/lib/studentServer';
import { resolveStudentPlacementTenantIds } from '@/lib/sessionTenant';
import { getStudentBrowseGate } from '@/lib/studentBrowseGate';
import { resolveAlumniStudentFlag } from '@/lib/studentAlumniServer';
import {
  alumniJobsForbiddenResponse,
  campusProgramsForbiddenForAlumniResponse,
} from '@/lib/studentAlumni';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import {
  EXCLUSION_BLOCKED,
  EXCLUSION_NOT_FOUND,
  EXCLUSION_UNAVAILABLE,
  deleteExclusion,
  exclusionsTablePresent,
  insertExclusion,
  isExclusionKind,
  isUuid,
  opportunityVisibleToStudent,
  studentHasApplication,
  studentHasDraft,
} from '@/lib/studentOpportunityExclusions';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function readBody(request) {
  const body = await request.json().catch(() => ({}));
  const kind = String(body?.kind || '');
  const opportunityId = String(body?.opportunityId || '');
  return { kind, opportunityId };
}

async function studentContext(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'student') {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  const userId = session.user.id || session.user.sub;
  if (!userId) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };

  const { kind, opportunityId } = await readBody(request);
  if (!isExclusionKind(kind) || !isUuid(opportunityId)) {
    return { error: NextResponse.json({ error: 'Choose one opportunity.' }, { status: 400 }) };
  }

  const isAlumni = await resolveAlumniStudentFlag(userId, session.user);
  if (kind === 'job' && !isAlumni) return { error: alumniJobsForbiddenResponse() };
  if (kind !== 'job' && isAlumni) return { error: campusProgramsForbiddenForAlumniResponse() };

  const studentId = await getOrCreateStudentProfileId(userId);
  if (!studentId) {
    return { error: NextResponse.json({ error: 'Student profile not found.' }, { status: 400 }) };
  }
  const tenantIds = await resolveStudentPlacementTenantIds(userId, session.user.tenantId || session.user.tenant_id);
  if (!tenantIds.length) {
    return { error: NextResponse.json({ error: 'Missing student context' }, { status: 400 }) };
  }
  const browseGate = await getStudentBrowseGate(studentId, tenantIds[0]);
  if (!browseGate.canBrowseListings) {
    return { error: NextResponse.json({ error: browseGate.browseGateMessage || 'Complete your profile before browsing.' }, { status: 403 }) };
  }
  if (!(await exclusionsTablePresent())) {
    return { error: NextResponse.json({ error: EXCLUSION_UNAVAILABLE }, { status: 503 }) };
  }
  return { studentId, tenantIds, kind, opportunityId };
}

async function __platform_POST(request) {
  const ctx = await studentContext(request);
  if (ctx.error) return ctx.error;

  const visible = await opportunityVisibleToStudent({
    kind: ctx.kind,
    opportunityId: ctx.opportunityId,
    tenantIds: ctx.tenantIds,
  });
  if (!visible) return NextResponse.json({ error: EXCLUSION_NOT_FOUND }, { status: 404 });

  const target = ctx.kind === 'drive' ? { driveId: ctx.opportunityId } : { jobId: ctx.opportunityId };
  const [hasApplication, hasDraft] = await Promise.all([
    studentHasApplication({ studentId: ctx.studentId, ...target }),
    studentHasDraft({ studentId: ctx.studentId, ...target }),
  ]);
  if (hasApplication || hasDraft) {
    return NextResponse.json({ error: EXCLUSION_BLOCKED }, { status: 409 });
  }

  await insertExclusion({ studentId: ctx.studentId, kind: ctx.kind, opportunityId: ctx.opportunityId });
  return NextResponse.json({ success: true });
}

async function __platform_DELETE(request) {
  const ctx = await studentContext(request);
  if (ctx.error) return ctx.error;
  await deleteExclusion({ studentId: ctx.studentId, kind: ctx.kind, opportunityId: ctx.opportunityId });
  return NextResponse.json({ success: true });
}

const handlers = withApiHandlers(
  { POST: __platform_POST, DELETE: __platform_DELETE },
  { context: 'api_student_opportunity_exclusions' },
);
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;
