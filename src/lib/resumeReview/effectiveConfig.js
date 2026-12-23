/**
 * Effective AI Resume Strength Review config for one request (design §15.3): env gates plus the SuperAdmin
 * settings read through the existing platform settings cache (30 s per instance), so this adds no database
 * query per request beyond the cache refresh.
 *
 * Used only by the review routes and the SuperAdmin status endpoint; nothing else imports it.
 */
import { getPlatformSettings } from '@/lib/platformSettings';
import { readResumeReviewConfig, resolveResumeReviewConfig } from '@/lib/resumeReview/config';

let overrideWarned = false;

/** Host from a request (Next Request or plain object with headers.get). */
export function requestHost(request) {
  try {
    return request?.headers?.get?.('host') || null;
  } catch {
    return null;
  }
}

/**
 * @param {{ request?: Request | null, env?: Record<string, string | undefined> }} [opts]
 */
export async function getResumeReviewEffectiveConfig({ request = null, env = process.env } = {}) {
  const envConfig = readResumeReviewConfig(env);
  let stored = null;
  try {
    const settings = await getPlatformSettings();
    stored = settings?.resumeReview ?? null;
  } catch {
    stored = null; // settings unreadable: defaults apply, which keep everything off
  }
  const effective = resolveResumeReviewConfig(envConfig, stored, { host: requestHost(request) });
  if (effective.testOverrideActive && !overrideWarned) {
    overrideWarned = true;
    // Fixed text only: no user, request or CV data.
    console.warn('[resume-review] local test override active (localhost only, not on Vercel)');
  }
  return effective;
}
