/**
 * Help Chat request limits for `/api/help/ask`. Server only.
 *
 * Help Chat stays public (the widget is on the login page). These limits only slow one caller down:
 *   - signed-in: per user
 *   - signed-out: per IP, more generous so a college behind one address is not blocked
 * There is no platform-wide daily cap.
 *
 * In memory, per process (see `src/lib/aiSearch/rateLimiter.js`).
 */

import { createRateLimiter } from '@/lib/aiSearch/rateLimiter';
import { clientIpFromHeaders } from '@/lib/loginThrottle';

export const HELP_CHAT_MIN_QUESTION_CHARS = 2;
export const HELP_CHAT_MAX_QUESTION_CHARS = 500;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

export const HELP_CHAT_USER_PER_MINUTE = 10;
export const HELP_CHAT_USER_PER_HOUR = 40;
export const HELP_CHAT_IP_PER_MINUTE = 40;
export const HELP_CHAT_IP_PER_HOUR = 200;

const userMinute = createRateLimiter({ limit: HELP_CHAT_USER_PER_MINUTE, windowMs: MINUTE_MS });
const userHour = createRateLimiter({ limit: HELP_CHAT_USER_PER_HOUR, windowMs: HOUR_MS });
const ipMinute = createRateLimiter({ limit: HELP_CHAT_IP_PER_MINUTE, windowMs: MINUTE_MS });
const ipHour = createRateLimiter({ limit: HELP_CHAT_IP_PER_HOUR, windowMs: HOUR_MS });

/**
 * @param {{ userId?: string | null, headers?: Headers | Record<string, string | string[] | undefined> }} caller
 * @returns {{ allowed: boolean, retryAfterSec: number }}
 */
export function checkHelpChatRateLimit({ userId, headers }, now = Date.now()) {
  const signedIn = Boolean(userId);
  const key = signedIn ? `u:${userId}` : `i:${clientIpFromHeaders(headers) || 'unknown'}`;
  const minute = signedIn ? userMinute : ipMinute;
  const hour = signedIn ? userHour : ipHour;

  const m = minute.check(key, now);
  if (!m.allowed) return { allowed: false, retryAfterSec: m.retryAfterSec };
  const h = hour.check(key, now);
  if (!h.allowed) return { allowed: false, retryAfterSec: h.retryAfterSec };
  return { allowed: true, retryAfterSec: 0 };
}

/** Tests only. */
export function __resetHelpChatLimitsForTests() {
  userMinute.reset();
  userHour.reset();
  ipMinute.reset();
  ipHour.reset();
}
