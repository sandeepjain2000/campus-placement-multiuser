import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { auditNewValues, getRequestClientIp, writeAuditLog } from '@/lib/auditLog';
import { applyAction, getOverview } from '@/lib/jobAlerts/adminControl';
import { withApiHandlers } from '@/lib/platformErrorRoute';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function superAdmin() {
  const session = await getServerSession(authOptions);
  return session?.user?.role === 'super_admin' ? session.user : null;
}

/** Campus modes, the platform email switch, readiness, pilot recipients and what the cutover rule skipped. */
async function __platform_GET() {
  const user = await superAdmin();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await getOverview());
  } catch (error) {
    console.error('GET /api/admin/job-alerts', error);
    return NextResponse.json({ error: 'Failed to load job alert settings' }, { status: 500 });
  }
}

/** One action per request: set_mode, set_email_switch, confirm_pilot, remove_pilot. Audited. */
async function __platform_PATCH(request) {
  const user = await superAdmin();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  try {
    const result = await applyAction(body, user);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    void writeAuditLog({
      userId: user.id,
      tenantId: result.audit.tenantId || null,
      action: result.audit.action,
      entityType: 'job_alerts',
      entityId: result.audit.entityId || null,
      newValues: auditNewValues(result.audit.summary, result.audit.extra || null),
      ipAddress: getRequestClientIp(request),
    });
    return NextResponse.json({ success: true, ...(await getOverview()) });
  } catch (error) {
    console.error('PATCH /api/admin/job-alerts', error);
    return NextResponse.json({ error: 'Could not save the change.' }, { status: 500 });
  }
}

const __platformApiHandlers = withApiHandlers({ GET: __platform_GET, PATCH: __platform_PATCH }, { context: 'api_admin_job_alerts' });
export const GET = __platformApiHandlers.GET;
export const PATCH = __platformApiHandlers.PATCH;
