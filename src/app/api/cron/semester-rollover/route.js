import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { runSemesterRolloverAllTenants } from '@/lib/studentSemesterRollover';

export const dynamic = 'force-dynamic';

/** Fails closed: without CRON_SECRET or SEMESTER_ROLLOVER_CRON_SECRET, no request is accepted in any environment. */
function authorizeCron(request) {
  const secret = process.env.CRON_SECRET || process.env.SEMESTER_ROLLOVER_CRON_SECRET;
  if (!secret) return false;
  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const given = Buffer.from(token);
  const expected = Buffer.from(secret);
  if (given.length !== expected.length) return false;
  return timingSafeEqual(given, expected);
}

async function __platform_POST(request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const force = Boolean(body?.force);
  const dryRun = Boolean(body?.dryRun);
  const asOfDate = body?.asOfDate ? new Date(body.asOfDate) : new Date();
  const tenantId = body?.tenantId ? String(body.tenantId).trim() : null;

  if (tenantId) {
    const { runSemesterRolloverForTenant } = await import('@/lib/studentSemesterRollover');
    const result = await runSemesterRolloverForTenant(tenantId, {
      force,
      dryRun,
      asOfDate,
      triggeredBy: 'cron',
    });
    return NextResponse.json({ ok: true, ...result });
  }

  const result = await runSemesterRolloverAllTenants({ force, asOfDate, dryRun });

  return NextResponse.json({ ok: true, ...result });
}

/**
 * Vercel Cron (vercel.json) calls the path with GET and `Authorization: Bearer $CRON_SECRET` (PH-OPS-01).
 * Same check and default run as POST without a body: all colleges, today's date, no force, no dry run.
 * Outside the May–June window the library skips the run. The semester is computed from the date and batch year,
 * so a second scheduled call in the same window changes nothing further.
 */
async function __platform_GET(request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const result = await runSemesterRolloverAllTenants({ asOfDate: new Date() });
  return NextResponse.json({ ok: true, ...result });
}

export const { GET, POST } = withApiHandlers({ GET: __platform_GET, POST: __platform_POST });
