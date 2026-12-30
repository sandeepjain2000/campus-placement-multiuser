import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { runMailQueue } from '@/lib/mailer';
import { isMailQueueWorkerEnabled } from '@/lib/mailQueue/queue';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Fails closed when CRON_SECRET is not set. */
function authorizeCron(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = request.headers.get('authorization') || '';
  const given = Buffer.from(auth.startsWith('Bearer ') ? auth.slice(7) : '');
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called by Vercel Cron daily and by the AWS crontab every few minutes. Safe to call concurrently. */
async function handle(request) {
  if (!authorizeCron(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!isMailQueueWorkerEnabled()) return NextResponse.json({ ok: true, stopped: 'disabled' });
  const result = await runMailQueue({ budgetMs: 25_000 });
  console.info('[mail-queue] scheduled run', JSON.stringify(result));
  return NextResponse.json({ ok: true, ...result });
}

export const { GET, POST } = withApiHandlers({ GET: handle, POST: handle }, { context: 'api_cron_mail_queue' });
