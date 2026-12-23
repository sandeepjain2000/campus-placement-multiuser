/**
 * Metadata-only usage counters for AI Resume Strength Review (design §10, N3.2).
 * Reuses the AI search usage meter with its own context (owner decision B3).
 *
 * Counted separately: fresh local-only reviews, fresh AI reviews, cache hits, AI calls (with outcome,
 * tokens, latency, estimated cost), refusals, and extraction failures by fixed reason code.
 * Never counts or stores CV text, quotes, findings, user ids, CV ids or IPs. Per process; not a complete
 * platform-wide total.
 */
import { createUsageMeter } from '@/lib/aiSearch/usageMeter';
import { PLATFORM_ERROR_CONTEXT } from '@/lib/platformErrorContext';

const meter = createUsageMeter({
  context: PLATFORM_ERROR_CONTEXT.RESUME_REVIEW_USAGE,
  summaryError: 'CV review hourly usage summary (metadata only)',
});

export const getResumeReviewMeter = () => meter;

/** Allowed event names, so nothing else can be recorded by mistake. */
export const REVIEW_EVENTS = Object.freeze([
  'review_local',
  'review_ai',
  'cache_hit',
  'stored_review_opened',
  'refused_rate_limited',
  'refused_ai_rate_limited',
  'refused_in_progress',
  'ai_busy',
  'ai_budget',
  'ai_invalid_output',
  'unreadable_unsupported_format',
  'unreadable_no_text',
  'unreadable_password_protected',
  'unreadable_file_too_large',
  'unreadable_file_missing',
  'unreadable_storage_unavailable',
  'unreadable_extract_failed',
  'unreadable_extract_timeout',
  'unreadable_busy',
]);

const ALLOWED = new Set(REVIEW_EVENTS);

export function recordReviewEvent(name) {
  if (ALLOWED.has(name)) meter.recordEvent(name);
}
