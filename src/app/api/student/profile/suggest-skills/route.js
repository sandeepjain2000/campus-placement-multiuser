import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { getOrCreateStudentProfileId } from '@/lib/studentServer';
import { getSkillSuggestEffectiveConfig } from '@/lib/skillSuggest/effectiveConfig';
import { SKILL_SUGGEST_MESSAGES } from '@/lib/skillSuggest/notice';
import { suggestSkillsForStudent } from '@/lib/skillSuggest/service';
import { withApiHandlers } from '@/lib/platformErrorRoute';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Suggest Skills (PH-SEC-02).
 *
 * GET  → { aiAvailable, noticeVersion }   what the choice panel needs. No key, no limits, no user data.
 * POST { mode: 'keywords' | 'ai', noticeVersion? }   (legacy `{}` = keywords only)
 *   → { ok: true, suggestions, source: 'cv' | 'profile', aiUsed, message, notes }
 *   | { ok: false, failure: { code, message }, notes?, retryAfterSec? }
 * Messages are fixed text; raw errors, provider details and key counts are never returned.
 */

async function studentContext() {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'student') return { error: 401 };
  const studentId = await getOrCreateStudentProfileId(session.user.id);
  if (!studentId) return { error: 404 };
  return { userId: String(session.user.id), studentId };
}

const fail = (status, code) =>
  NextResponse.json({ ok: false, failure: { code, message: SKILL_SUGGEST_MESSAGES[code] } }, { status });

async function __platform_GET() {
  const ctx = await studentContext();
  if (ctx.error) return fail(ctx.error, ctx.error === 401 ? 'unauthorized' : 'not_found');
  const config = await getSkillSuggestEffectiveConfig();
  return NextResponse.json({ ok: true, aiAvailable: config.aiAvailable, noticeVersion: config.noticeVersion });
}

async function __platform_POST(req) {
  try {
    const ctx = await studentContext();
    if (ctx.error) return fail(ctx.error, ctx.error === 401 ? 'unauthorized' : 'not_found');
    const body = await req.json().catch(() => null);
    const result = await suggestSkillsForStudent({ studentId: ctx.studentId, userId: ctx.userId, body });
    return NextResponse.json(result.body, { status: result.status });
  } catch (e) {
    // Fixed message to the student; the error class only in the server log (never CV text or provider output).
    console.error('POST /api/student/profile/suggest-skills failed:', e?.name || 'Error');
    return fail(500, 'server_error');
  }
}

const __platformApiHandlers = withApiHandlers(
  { GET: __platform_GET, POST: __platform_POST },
  { context: 'api_student_profile_suggest_skills' },
);
export const GET = __platformApiHandlers.GET;
export const POST = __platformApiHandlers.POST;
