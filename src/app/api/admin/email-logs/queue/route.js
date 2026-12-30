import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { runMailQueue } from '@/lib/mailer';
import { isBounceRiskOrDemoLoginAddress } from '@/lib/demoMailSafe';
import { cancelQueuedEmail, isMailQueueReady, listMailQueue, retryQueuedEmail } from '@/lib/mailQueue/queue';
import { PRIORITY_LABELS } from '@/lib/mailQueue/policy';
import { buildReconciliationReport } from '@/lib/mailQueue/reconcile';
import { auditNewValues, writeAuditLog } from '@/lib/auditLog';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function admin() {
  const session = await getServerSession(authOptions);
  return session?.user?.role === 'super_admin' ? session.user : null;
}
const denied = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

const audit = (user, action, entityId, summary) => writeAuditLog({
  userId: user.id, action, entityType: 'mail_queue', entityId, newValues: auditNewValues(summary),
});

async function handleGet(request) {
  if (!(await admin())) return denied();
  const p = new URL(request.url).searchParams;
  if (p.get('view') === 'reconciliation') {
    return NextResponse.json(await buildReconciliationReport(query, { isDemo: isBounceRiskOrDemoLoginAddress }));
  }
  const data = await listMailQueue({
    status: String(p.get('status') || ''),
    search: String(p.get('search') || '').trim().slice(0, 200),
    limit: p.get('limit'),
  });
  return NextResponse.json({ ...data, items: data.items.map((i) => ({ ...i, priority_label: PRIORITY_LABELS[i.priority] || 'Normal' })) });
}

async function handlePost(request) {
  const user = await admin();
  if (!user) return denied();
  if (!(await isMailQueueReady())) return NextResponse.json({ error: 'The email queue is not set up on this server.' }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  const { action, id } = body || {};

  if (action === 'run') {
    const result = await runMailQueue({ max: 50, budgetMs: 20_000 });
    await audit(user, 'RUN_MAIL_QUEUE', null, `Ran the email queue: ${result.sent} sent`);
    return NextResponse.json({ ok: true, result });
  }
  if (!['retry', 'cancel'].includes(action) || !UUID.test(String(id || ''))) {
    return NextResponse.json({ error: 'Choose a valid action and email.' }, { status: 400 });
  }
  const done = action === 'retry' ? await retryQueuedEmail(id) : await cancelQueuedEmail(id);
  if (!done) {
    return NextResponse.json({ error: 'This email can no longer be changed. Refresh to see its current status.' }, { status: 409 });
  }
  await audit(user, action === 'retry' ? 'RETRY_QUEUED_EMAIL' : 'CANCEL_QUEUED_EMAIL', id,
    action === 'retry' ? 'Retried a queued email' : 'Cancelled a queued email');
  return NextResponse.json({ ok: true });
}

export const { GET, POST } = withApiHandlers({ GET: handleGet, POST: handlePost }, { context: 'api_admin_email_queue' });
