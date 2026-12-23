/**
 * In-memory sliding-window limiter for ACTUAL DeepSeek calls (keyword search, filters, sorting and
 * local fallback are never limited).
 *
 * Limits of an in-memory design, stated plainly:
 *  - state is per process and is lost on restart;
 *  - on serverless hosting (Vercel) each instance has its own map, so the effective limit there is
 *    looser than the configured number;
 *  - on a single long-lived process (the AWS PM2 setup) it is exact.
 * The pattern follows `src/lib/loginThrottle.js`.
 */

export const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_KEYS = 5_000;

/**
 * @param {{ limit: number, windowMs?: number, maxKeys?: number }} options
 */
export function createRateLimiter({ limit, windowMs = DEFAULT_WINDOW_MS, maxKeys = DEFAULT_MAX_KEYS }) {
  /** @type {Map<string, number[]>} */
  const hits = new Map();

  function recent(key, now) {
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length) hits.set(key, list);
    else hits.delete(key);
    return list;
  }

  function prune(now) {
    if (hits.size <= maxKeys) return;
    for (const key of [...hits.keys()]) {
      recent(key, now);
    }
    // Still too big (many distinct active keys): drop the oldest keys first.
    if (hits.size > maxKeys) {
      const byOldest = [...hits.entries()].sort((a, b) => (a[1][0] ?? 0) - (b[1][0] ?? 0));
      for (const [key] of byOldest.slice(0, hits.size - maxKeys)) hits.delete(key);
    }
  }

  return {
    limit,
    /**
     * Ask to make one call. When allowed the call is recorded immediately (a call that later fails
     * still counts, so retries cannot bypass the limit).
     * @returns {{ allowed: boolean, retryAfterSec: number, remaining: number }}
     */
    check(key, now = Date.now()) {
      const list = recent(key, now);
      if (list.length >= limit) {
        const retryAfterMs = Math.max(0, windowMs - (now - list[0]));
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)), remaining: 0 };
      }
      list.push(now);
      hits.set(key, list);
      prune(now);
      return { allowed: true, retryAfterSec: 0, remaining: limit - list.length };
    },
    size: () => hits.size,
    reset: () => hits.clear(),
  };
}

let shared = null;

/** One limiter per process; rebuilt only if the configured limit changes. */
export function getSharedRateLimiter(limit) {
  if (!shared || shared.limit !== limit) shared = createRateLimiter({ limit });
  return shared;
}

export function __resetSharedRateLimiterForTests() {
  shared = null;
}
