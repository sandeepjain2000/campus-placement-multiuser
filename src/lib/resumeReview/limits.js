/**
 * Per-student review limits, in-flight lock and AI concurrency cap (design §10, D12, N3).
 *
 * In memory, per server process: exact on the single AWS process, looser on Vercel where each
 * instance keeps its own counters. Not a billing control on its own (see N3.6).
 *
 * The hourly and daily limits share one record per student and are checked together BEFORE anything is
 * recorded, so a request refused by the daily limit does not use up an hourly slot. (The AI search
 * `createRateLimiter` records on every allowed check, which cannot express that, so it is not used here.)
 * Only fresh work is counted: a local stage counts one local review, an AI stage one AI request; opening a
 * stored review counts neither (Stage C, design §15.6).
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MAX_KEYS = 5_000;

export function createReviewLimiter({ hourlyLimit, dailyLimit, maxKeys = MAX_KEYS }) {
  /** @type {Map<string, number[]>} */
  const hits = new Map();

  function recent(key, now) {
    const list = (hits.get(key) || []).filter((t) => now - t < DAY_MS);
    if (list.length) hits.set(key, list);
    else hits.delete(key);
    return list;
  }

  function prune(now) {
    if (hits.size <= maxKeys) return;
    for (const key of [...hits.keys()]) recent(key, now);
    if (hits.size > maxKeys) {
      const byOldest = [...hits.entries()].sort((a, b) => (a[1][a[1].length - 1] ?? 0) - (b[1][b[1].length - 1] ?? 0));
      for (const [key] of byOldest.slice(0, hits.size - maxKeys)) hits.delete(key);
    }
  }

  return {
    hourlyLimit,
    dailyLimit,
    /** @returns {{ allowed: true } | { allowed: false, window: 'hour' | 'day', retryAfterSec: number }} */
    check(key, now = Date.now()) {
      const list = recent(key, now);
      const inHour = list.filter((t) => now - t < HOUR_MS);
      if (list.length >= dailyLimit) {
        return { allowed: false, window: 'day', retryAfterSec: Math.max(1, Math.ceil((DAY_MS - (now - list[0])) / 1000)) };
      }
      if (inHour.length >= hourlyLimit) {
        return { allowed: false, window: 'hour', retryAfterSec: Math.max(1, Math.ceil((HOUR_MS - (now - inHour[0])) / 1000)) };
      }
      list.push(now);
      hits.set(key, list);
      prune(now);
      return { allowed: true };
    },
    size: () => hits.size,
    reset: () => hits.clear(),
  };
}

/** Separate allowances per kind (requirements RA3, N3.1, FD4): local reviews and AI requests. */
export const ALLOWANCE_KINDS = Object.freeze(['local', 'ai']);
const sharedLimiters = new Map();

/**
 * One limiter per kind and process; rebuilt only if that kind's configured limits change (SuperAdmin
 * settings, 30 s cache). Opening a stored review never calls this.
 * @param {'local' | 'ai'} [kind]
 */
export function checkReviewLimits(userId, { hourlyLimit, dailyLimit }, now = Date.now(), kind = 'local') {
  if (!ALLOWANCE_KINDS.includes(kind)) throw new Error('unknown allowance kind');
  let limiter = sharedLimiters.get(kind);
  if (!limiter || limiter.hourlyLimit !== hourlyLimit || limiter.dailyLimit !== dailyLimit) {
    limiter = createReviewLimiter({ hourlyLimit, dailyLimit });
    sharedLimiters.set(kind, limiter);
  }
  return limiter.check(`user:${userId}`, now);
}

/** Allowance of one kind from the effective config (resolveResumeReviewConfig). */
export function allowanceFor(config, kind) {
  return kind === 'ai'
    ? { hourlyLimit: config.aiPerHour, dailyLimit: config.aiPerDay }
    : { hourlyLimit: config.hourlyLimit, dailyLimit: config.dailyLimit };
}

// ---- One review per student and CV at a time ----

const inFlight = new Set();

/** @returns {(() => void) | null} release function, or null when this CV is already being reviewed */
export function acquireReviewLock(userId, cvId) {
  const key = `${userId}:${cvId}`;
  if (inFlight.has(key)) return null;
  inFlight.add(key);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    inFlight.delete(key);
  };
}

// ---- AI concurrency per process ----

let aiActive = 0;

/** @returns {(() => void) | null} release function, or null when the AI concurrency cap is reached */
export function acquireAiSlot(maxConcurrent) {
  if (aiActive >= maxConcurrent) return null;
  aiActive += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    aiActive -= 1;
  };
}

export function __resetReviewLimitsForTests() {
  sharedLimiters.clear();
  inFlight.clear();
  aiActive = 0;
}

export const __internals = { activeAi: () => aiActive, inFlightCount: () => inFlight.size };
