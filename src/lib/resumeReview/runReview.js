import { readResumeReviewConfig, estimateCostUsd } from '@/lib/resumeReview/config';
import { CV_REVIEW_NOTICE_VERSION } from '@/lib/resumeReview/notice';
import { extractCvText } from '@/lib/resumeReview/extractCvText';
import { normalizeCvText } from '@/lib/resumeReview/normalizeText';
import { runLocalChecks } from '@/lib/resumeReview/localChecks';
import { redact } from '@/lib/resumeReview/redact';
import { reviewWithDeepSeek } from '@/lib/resumeReview/deepseekReviewClient';
import { validateAiReview } from '@/lib/resumeReview/aiSchema';
import { assembleReview } from '@/lib/resumeReview/assembleReview';
import { acquireAiSlot, acquireReviewLock, allowanceFor, checkReviewLimits } from '@/lib/resumeReview/limits';
import { getResumeReviewMeter, recordReviewEvent } from '@/lib/resumeReview/usage';
import { loadOwnedActiveCv, loadRedactionIdentifiers } from '@/lib/resumeReview/loadReviewContext';

/**
 * One review stage, end to end (design §2, §8.3, Stage C §15.6). Called by the route after the session,
 * role, impersonation, archived-profile and feature-switch checks.
 *
 * Stages:
 *  - `local`: PlacementHub's own checks. Counts one LOCAL review. Nothing leaves PlacementHub.
 *  - `ai`:    re-reads and re-extracts the CV on the server (no CV text is held between stages), runs the
 *             local checks and the AI step. Needs every AI gate open and the current notice version, and
 *             counts one AI request only. Refused BEFORE the file is read when a gate is closed, the notice
 *             is outdated, the AI allowance is used up or the daily token budget is reached.
 *
 * Returns `{ review }` or `{ refusal: { status, reason, retryAfterSec? } }`. Never logs or returns CV text
 * outside the findings. The in-memory result cache is retired (design §15.2); the optional `persist`
 * dependency stores the latest review (Stage C5) and never affects the response.
 */

export const REVIEW_STAGES = Object.freeze(['local', 'ai']);

/** Cut the redacted text to `max` characters at a line boundary. */
function cutForAi(text, max) {
  if (text.length <= max) return { text, cut: false };
  const at = text.lastIndexOf('\n', max);
  return { text: text.slice(0, at > max * 0.8 ? at : max), cut: true };
}

/** Extraction metadata without text (safe to store and return). */
export function extractionMeta(extraction) {
  return {
    ok: true,
    kind: extraction.kind,
    pagesTotal: extraction.pagesTotal ?? null,
    pagesRead: extraction.pagesRead ?? null,
    truncated: Boolean(extraction.truncated),
    lowDensity: Boolean(extraction.lowDensity),
    partialReason: extraction.partialReason ?? null,
  };
}

/**
 * @param {{ userId: string, studentId: string, cvId: string, stage: 'local' | 'ai', noticeVersion?: string | null,
 *           now?: () => Date,
 *           deps?: { config?: object, loadCv?: Function, loadIds?: Function, extract?: Function, callAi?: Function,
 *                    persist?: (input: object) => unknown } }} input
 */
export async function runReview({ userId, studentId, cvId, stage, noticeVersion = null, now = () => new Date(), deps = {} }) {
  if (!REVIEW_STAGES.includes(stage)) return { refusal: { status: 400, reason: 'invalid_input' } };
  const config = deps.config || readResumeReviewConfig();
  const loadCv = deps.loadCv || loadOwnedActiveCv;
  const loadIds = deps.loadIds || loadRedactionIdentifiers;
  const extract = deps.extract || extractCvText;
  const callAi = deps.callAi || reviewWithDeepSeek;
  const meter = getResumeReviewMeter();

  // Ownership and active status are checked on every request (AC8.3).
  const cv = await loadCv(studentId, cvId);
  if (!cv) return { refusal: { status: 404, reason: 'not_found' } };

  if (stage === 'ai') {
    if (!config.aiEnabled) return { refusal: { status: 409, reason: 'ai_unavailable' } };
    if (noticeVersion !== CV_REVIEW_NOTICE_VERSION) return { refusal: { status: 409, reason: 'notice_outdated' } };
    if (meter.budgetReached(config.dailyTokenBudget)) {
      meter.recordBudgetBlocked();
      recordReviewEvent('ai_budget');
      return { refusal: { status: 429, reason: 'ai_budget' } };
    }
  }

  const limit = checkReviewLimits(userId, allowanceFor(config, stage), Date.now(), stage);
  if (!limit.allowed) {
    recordReviewEvent(stage === 'ai' ? 'refused_ai_rate_limited' : 'refused_rate_limited');
    meter.recordRateLimited();
    return {
      refusal: { status: 429, reason: stage === 'ai' ? 'ai_rate_limited' : 'rate_limited', retryAfterSec: limit.retryAfterSec },
    };
  }

  const release = acquireReviewLock(userId, cvId);
  if (!release) {
    recordReviewEvent('refused_in_progress');
    return { refusal: { status: 409, reason: 'in_progress' } };
  }

  let releaseAi = null;
  try {
    const reviewedAt = now().toISOString();
    const cvInfo = { id: cv.id, label: cv.label, uploadedAt: cv.uploadedAt };

    const extraction = await extract({ row: cv, config });
    if (!extraction.ok) {
      recordReviewEvent(`unreadable_${extraction.reason}`);
      // Not stored: some reasons are temporary (storage, busy, timeout).
      return { review: assembleReview({ cv: cvInfo, reviewedAt, extraction, ai: { status: 'not_requested' } }) };
    }

    const { identifiers, isAlumni } = await loadIds(studentId);
    const text = normalizeCvText(extraction.text);
    const local = runLocalChecks({ text, extraction, isAlumni });

    // Local stage: say whether the AI checks could be added now; nothing is sent.
    let ai = { status: config.aiEnabled ? 'not_requested' : 'disabled', findings: [] };
    if (stage === 'ai') {
      // Re-checked after extraction: concurrent calls can reach the budget meanwhile.
      const overBudget = meter.budgetReached(config.dailyTokenBudget);
      if (!overBudget) releaseAi = acquireAiSlot(config.aiMaxConcurrent);
      if (overBudget) {
        meter.recordBudgetBlocked();
        recordReviewEvent('ai_budget');
        ai = { status: 'budget', findings: [] };
      } else if (!releaseAi) {
        recordReviewEvent('ai_busy');
        ai = { status: 'busy', findings: [] };
      } else {
        const red = redact(text, identifiers);
        const sent = cutForAi(red.redacted, config.maxAiChars);
        const result = await callAi({ cvText: sent.text, audience: isAlumni ? 'alumni' : 'student', config });
        meter.recordCall({
          outcome: result.ok ? 'ok' : result.outcome,
          latencyMs: result.latencyMs,
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          estimatedCostUsd: estimateCostUsd(config, result.usage.promptTokens, result.usage.completionTokens),
        });
        if (!result.ok) {
          ai = { status: result.outcome === 'timeout' ? 'timeout' : 'unavailable', findings: [] };
        } else {
          const validated = validateAiReview(result.raw, { redactedText: sent.text, originalText: text, mapRange: red.mapRange });
          if (!validated.ok) {
            recordReviewEvent('ai_invalid_output');
            ai = { status: 'unavailable', findings: [] };
          } else {
            ai = { status: sent.cut ? 'partial' : 'done', findings: validated.findings };
          }
        }
      }
    }

    const aiDone = ai.status === 'done';
    const review = {
      ...assembleReview({ cv: cvInfo, reviewedAt, extraction, local, ai }),
      stored: false,
      localReviewedAt: reviewedAt,
      aiReviewedAt: aiDone ? reviewedAt : null,
      aiNoticeVersion: aiDone ? CV_REVIEW_NOTICE_VERSION : null,
      aiPreviouslyGenerated: false,
    };
    recordReviewEvent(ai.status === 'done' || ai.status === 'partial' ? 'review_ai' : 'review_local');

    if (deps.persist) {
      // Store the local part always; the AI part only when the AI step fully completed (C6 principle).
      // `persist` may return the review to show instead (e.g. the stored row after a local re-review, which
      // keeps a completed AI part). A storage failure only loses reuse; the student still gets the review.
      try {
        const replaced = await deps.persist({
          studentId,
          cvId,
          stage,
          cv: cvInfo,
          reviewedAt,
          extraction: extractionMeta(extraction),
          local: { findings: local.findings, ran: local.ran, skipped: local.skipped },
          ai: aiDone ? { status: 'done', findings: ai.findings } : null,
          aiNoticeVersion: aiDone ? CV_REVIEW_NOTICE_VERSION : null,
          review,
        });
        if (replaced && typeof replaced === 'object') return { review: replaced };
      } catch {
        // swallowed on purpose (see above)
      }
    }
    return { review };
  } finally {
    if (releaseAi) releaseAi();
    release();
  }
}
