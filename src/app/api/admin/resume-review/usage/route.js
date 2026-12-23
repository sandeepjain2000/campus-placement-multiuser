import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/adminAuth';
import { query } from '@/lib/db';
import { impersonationForbiddenResponse, isImpersonating } from '@/lib/impersonation';
import { PLATFORM_ERROR_CONTEXT } from '@/lib/platformErrorContext';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { aggregateUsageRows, USAGE_SUMMARY_DAYS, USAGE_SUMMARY_MAX_ROWS } from '@/lib/resumeReview/usageSummary';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * SuperAdmin CV review activity (requirements AC12.5, design §15.4): totals of the metadata-only hourly
 * usage rows. Bounded by context, severity, date and row count. Selects only `created_at` and `details`
 * (counts, tokens, cost estimate; no CV text, user ids, emails or IP addresses).
 */
async function __platform_GET(request) {
  const auth = await requireSuperAdmin();
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (isImpersonating(auth.session)) return impersonationForbiddenResponse();

  const requested = Number(new URL(request.url).searchParams.get('days'));
  const days = USAGE_SUMMARY_DAYS.includes(requested) ? requested : USAGE_SUMMARY_DAYS[0];

  const res = await query(
    `SELECT created_at, details
       FROM platform_error_logs
      WHERE context = $1
        AND severity = 'info'
        AND created_at >= NOW() - ($2::int * INTERVAL '1 day')
      ORDER BY created_at DESC
      LIMIT $3`,
    [PLATFORM_ERROR_CONTEXT.RESUME_REVIEW_USAGE, days, USAGE_SUMMARY_MAX_ROWS],
  );

  return NextResponse.json(
    {
      days,
      summary: aggregateUsageRows(res.rows),
      perInstance: true,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

const handlers = withApiHandlers({ GET: __platform_GET }, { context: 'api_admin_resume_review_usage' });
export const GET = handlers.GET;
