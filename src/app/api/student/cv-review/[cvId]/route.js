import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { isImpersonating } from '@/lib/impersonation';
import { getOrCreateStudentProfileId, isStudentProfileArchived } from '@/lib/studentServer';
import { getResumeReviewEffectiveConfig } from '@/lib/resumeReview/effectiveConfig';
import { isUuid, loadOwnedActiveCv } from '@/lib/resumeReview/loadReviewContext';
import { CV_REVIEW_REFUSAL_MESSAGES } from '@/lib/resumeReview/messages';
import { runReview } from '@/lib/resumeReview/runReview';
import { readStoredReviewRow, reviewFromStoredRow, saveStoredReview } from '@/lib/resumeReview/storedReview';
import { recordReviewEvent } from '@/lib/resumeReview/usage';
import { isStoredAiVisible } from '@/lib/resumeReview/config';

/**
 * POST /api/student/cv-review/{cvId}
 * Body: { stage: 'local' | 'ai', noticeVersion?: string }   (legacy { useAi: boolean } is mapped)
 *
 * GET /api/student/cv-review/{cvId}
 * The student's latest stored review of this active CV (R15), or `review: null`. Read only: never re-runs
 * extraction or AI, never counts against an allowance. Reviews have no expiry; they are deleted with the CV.
 *
 * AI Resume Strength Review for one of the signed-in student's own active CVs (students and alumni).
 *
 * Logging rule: CV text, quotes and findings are data only. They are never logged and never placed in an
 * error. This route deliberately does NOT use `withApiHandlers`, whose failure logging records response
 * bodies. Expected refusals return fixed reason codes.
 *
 * POST order (each refusal returns before any file is read): session and role → impersonation → archived
 * profile → profile → feature switch → input → CV ownership and active status → AI gates, notice and
 * budget (AI stage) → allowance of the stage's kind → lock → review → store latest review.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 40;

/** Hard cap before parsing, so a huge body cannot cost CPU. */
const MAX_BODY_CHARS = 2_048;

/** `{ stage: 'local' | 'ai' }`; the earlier `{ useAi: boolean }` maps to the same stages. */
function parseStage(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  if (body.stage !== undefined) return body.stage === 'local' || body.stage === 'ai' ? body.stage : null;
  if (typeof body.useAi === 'boolean') return body.useAi ? 'ai' : 'local';
  return null;
}

function json(body, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function refuse(status, reason, extra = {}) {
  return json({ ok: false, reason, message: CV_REVIEW_REFUSAL_MESSAGES[reason] || CV_REVIEW_REFUSAL_MESSAGES.unavailable, ...extra }, status);
}

/** Shared checks for both methods. Returns `{ response }` or `{ userId, studentId, config, cvId }`. */
async function authorise(request, params) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'student') return { response: refuse(401, 'unauthorized') };
  const userId = session.user.id || session.user.sub;
  if (!userId) return { response: refuse(401, 'unauthorized') };
  if (isImpersonating(session)) return { response: refuse(403, 'forbidden') };
  if (await isStudentProfileArchived(userId)) return { response: refuse(403, 'archived') };
  const studentId = await getOrCreateStudentProfileId(userId);
  if (!studentId) return { response: refuse(404, 'not_found') };

  // Effective switches: SuperAdmin settings under the env emergency switches and privacy gate (design §15.3).
  // Feature off hides stored reviews too (G1/G2).
  const config = await getResumeReviewEffectiveConfig({ request });
  if (!config.enabled) return { response: refuse(404, 'disabled') };

  const { cvId } = await params;
  if (!isUuid(cvId)) return { response: refuse(400, 'invalid_input') };
  return { userId: String(userId), studentId, config, cvId };
}

export async function GET(request, { params }) {
  try {
    const ctx = await authorise(request, params);
    if (ctx.response) return ctx.response;
    const cv = await loadOwnedActiveCv(ctx.studentId, ctx.cvId);
    if (!cv) return refuse(404, 'not_found');
    const row = await readStoredReviewRow({ studentId: ctx.studentId, cvId: ctx.cvId });
    if (!row) return json({ ok: true, review: null });
    recordReviewEvent('stored_review_opened');
    const review = reviewFromStoredRow(row, { id: cv.id, label: cv.label, uploadedAt: cv.uploadedAt }, ctx.config);
    return json({ ok: true, review });
  } catch (error) {
    console.error('GET /api/student/cv-review failed:', error?.name || 'Error');
    return refuse(500, 'unavailable');
  }
}

export async function POST(request, { params }) {
  try {
    const ctx = await authorise(request, params);
    if (ctx.response) return ctx.response;

    let body;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY_CHARS) return refuse(400, 'invalid_input');
      body = raw ? JSON.parse(raw) : {};
    } catch {
      return refuse(400, 'invalid_input');
    }
    const stage = parseStage(body);
    if (!stage) return refuse(400, 'invalid_input');
    const noticeVersion = typeof body.noticeVersion === 'string' && body.noticeVersion.length <= 64 ? body.noticeVersion : null;

    const { config } = ctx;

    // One completed AI-assisted review per CV version: CV files are never changed in place (a replaced file is a
    // new CV row), so a visible stored AI part already covers this content. Refused before any file is read and
    // before any allowance is used. A hidden AI part (its notice version withdrawn) does not count.
    if (stage === 'ai') {
      const stored = await readStoredReviewRow({ studentId: ctx.studentId, cvId: ctx.cvId });
      if (stored?.ai_reviewed_at && isStoredAiVisible(config, stored.ai_notice_version)) {
        return refuse(409, 'ai_already_reviewed');
      }
    }

    const persist = async (input) => {
      const row = await saveStoredReview(input);
      if (!row) return null;
      if (input.stage === 'local') {
        // Fresh local part plus a completed AI part kept from earlier (if still approved, G7).
        return { ...reviewFromStoredRow(row, input.cv, config), stored: false };
      }
      return null;
    };

    const result = await runReview({
      userId: ctx.userId,
      studentId: ctx.studentId,
      cvId: ctx.cvId,
      stage,
      noticeVersion,
      deps: { config, persist },
    });
    if (result.refusal) {
      const { status, reason, retryAfterSec } = result.refusal;
      return refuse(status, reason, retryAfterSec ? { retryAfterSec } : {});
    }
    return json({ ok: true, review: result.review });
  } catch (error) {
    // Fixed text plus the error class only: never the message (it could contain CV data).
    console.error('POST /api/student/cv-review failed:', error?.name || 'Error');
    return refuse(500, 'unavailable');
  }
}
