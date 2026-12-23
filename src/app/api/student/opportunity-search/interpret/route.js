import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { getOrCreateStudentProfileId, isStudentProfileArchived } from '@/lib/studentServer';
import { resolveStudentPlacementTenantIds } from '@/lib/sessionTenant';
import { getStudentBrowseGate } from '@/lib/studentBrowseGate';
import { resolveAlumniStudentFlag } from '@/lib/studentAlumniServer';
import { alumniJobsForbiddenResponse, campusProgramsForbiddenForAlumniResponse } from '@/lib/studentAlumni';
import { PAGES, validateIntent } from '@/lib/aiSearch/intentSchema';
import { cleanQueryText } from '@/lib/aiSearch/localQuery';
import { estimateCostUsd, readAiSearchConfig } from '@/lib/aiSearch/config';
import { getSharedRateLimiter } from '@/lib/aiSearch/rateLimiter';
import { getSharedUsageMeter } from '@/lib/aiSearch/usageMeter';
import { interpretWithDeepSeek } from '@/lib/deepseekClient';

/**
 * POST /api/student/opportunity-search/interpret
 * Body: { page: 'drives'|'internship'|'job'|'project'|'hackathon', text: string }
 *
 * Turns what the student typed into validated search criteria. It never touches postings, never
 * returns postings, and never sends anything to DeepSeek except the typed text.
 *
 * Logging rule: the typed text is data only. It is never logged, never echoed in any response, and
 * never placed in an error. This route deliberately does NOT use `withApiHandlers`, whose failure
 * logging records request details. Expected refusals return fixed reason codes.
 *
 * Permission order (each failure returns BEFORE any DeepSeek call, and none relies on the client):
 *  1 session and role  2 archived profile  3 alumni vs campus audience  4 browse gate
 *  then: kill switch and key, input validation, rate limit, token budget, DeepSeek.
 */

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MIN_QUERY_LENGTH = 3;
const MAX_QUERY_LENGTH = 300;
/** Hard cap before any processing, so a huge body cannot cost CPU. */
const MAX_RAW_LENGTH = 2000;

function json(body, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

const refuse = (reason, extra = {}) => json({ ok: false, reason, ...extra });

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'student') {
      return json({ error: 'Unauthorized' }, 401);
    }
    const userId = session.user.id || session.user.sub;
    if (!userId) return json({ error: 'Unauthorized' }, 401);

    // Archived profiles have no portal access.
    if (await isStudentProfileArchived(userId)) return json({ error: 'Forbidden' }, 403);
    const profileId = await getOrCreateStudentProfileId(userId);
    if (!profileId) return json({ error: 'Forbidden' }, 403);

    // Input shape. The page is checked against a whitelist; the text is not validated yet because the
    // audience and browse-gate checks come first.
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, reason: 'invalid_input' }, 400);
    }
    const page = typeof body?.page === 'string' ? body.page : '';
    if (!PAGES.includes(page) || typeof body?.text !== 'string' || body.text.length > MAX_RAW_LENGTH) {
      return json({ ok: false, reason: 'invalid_input' }, 400);
    }

    // Audience: database-backed alumni check, same rule as the browse APIs.
    const isAlumni = await resolveAlumniStudentFlag(userId, session.user);
    if (page === 'job' && !isAlumni) return alumniJobsForbiddenResponse();
    if (page !== 'job' && isAlumni) return campusProgramsForbiddenForAlumniResponse();

    // Browse gate: a student who cannot browse has no list to rank, so there is nothing to interpret.
    const sessionTenant = session.user.tenantId || session.user.tenant_id;
    const tenantIds = await resolveStudentPlacementTenantIds(userId, sessionTenant);
    if (!tenantIds?.length) return refuse('browse_blocked');
    const gate = await getStudentBrowseGate(profileId, tenantIds[0]);
    if (!gate?.canBrowseListings) return refuse('browse_blocked');

    const config = readAiSearchConfig();
    if (!config.enabled) return refuse('disabled');

    // Input validation for AI requests only (keyword search is never restricted by these limits).
    const text = cleanQueryText(body.text);
    if (text.length < MIN_QUERY_LENGTH || text.length > MAX_QUERY_LENGTH || !/[\p{L}\p{N}]/u.test(text)) {
      return json({ ok: false, reason: 'invalid_input' }, 400);
    }

    const meter = getSharedUsageMeter();

    const limit = getSharedRateLimiter(config.rateLimitPerMin).check(`user:${userId}`);
    if (!limit.allowed) {
      meter.recordRateLimited();
      return refuse('rate_limited', { retryAfterSec: limit.retryAfterSec });
    }

    if (meter.budgetReached(config.dailyTokenBudget)) {
      meter.recordBudgetBlocked();
      return refuse('budget');
    }

    const result = await interpretWithDeepSeek({ text, page, config });
    meter.recordCall({
      outcome: result.ok ? 'ok' : result.outcome,
      latencyMs: result.latencyMs,
      promptTokens: result.usage.promptTokens,
      completionTokens: result.usage.completionTokens,
      estimatedCostUsd: estimateCostUsd(config, result.usage.promptTokens, result.usage.completionTokens),
    });
    if (!result.ok) return refuse('unavailable');

    const validated = validateIntent(result.raw, { page });
    if (!validated.ok) return refuse('unavailable');

    return json({ ok: true, intent: validated.intent });
  } catch (error) {
    // Fixed text plus the error class only: never the message (it could contain request data).
    console.error('POST /api/student/opportunity-search/interpret failed:', error?.name || 'Error');
    return json({ ok: false, reason: 'unavailable' }, 500);
  }
}
