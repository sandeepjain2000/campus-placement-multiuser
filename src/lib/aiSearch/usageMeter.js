/**
 * In-memory, METADATA-ONLY usage counters for AI search.
 *
 * Never stores query text, model output, user ids, tenant ids or IP addresses.
 * Once per hour (on the first activity after the hour changes) one `info` summary row is written to
 * the existing `platform_error_logs` table with context `api_ai_search_usage`, so admins can filter
 * it on the existing error-logs page. No table, migration or UI is added.
 *
 * These summaries are NOT complete or authoritative: counters live per process, reset on restart,
 * and each serverless instance keeps its own, so totals can undercount. DeepSeek's own console is the
 * authoritative view of spend.
 */

import { PLATFORM_ERROR_CONTEXT } from '@/lib/platformErrorContext';

export const USAGE_NOTE = 'Per-instance in-memory summary; not complete platform-wide usage. Metadata only.';

const hourKey = (ms) => new Date(ms).toISOString().slice(0, 13); // 2026-12-11T10
const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10); // 2026-12-11 (UTC)

function emptyBucket(key) {
  return {
    hour: key,
    calls: 0,
    outcomes: {},
    latencyTotalMs: 0,
    latencyMaxMs: 0,
    promptTokens: 0,
    completionTokens: 0,
    estimatedCostUsd: 0,
    rateLimited: 0,
    budgetBlocked: 0,
  };
}

/** Default writer: lazy import keeps this module free of DB code at load time (and testable). */
async function defaultWriter(payload) {
  const { writePlatformErrorLog } = await import('@/lib/platformErrorLog');
  return writePlatformErrorLog(payload);
}

/**
 * @param {{ writer?: Function, context?: string, summaryError?: string }} [options]
 *   `context` and `summaryError` default to the AI search values, so existing callers are unchanged.
 *   AI Resume Strength Review passes its own (owner decision B3, 2026-12-15).
 */
export function createUsageMeter({
  writer = defaultWriter,
  context = PLATFORM_ERROR_CONTEXT.AI_SEARCH_USAGE,
  summaryError = 'AI search hourly usage summary (metadata only)',
} = {}) {
  let bucket = null;
  let day = { key: null, tokens: 0 };

  function summaryPayload(b) {
    const round = (n, d) => Number(n.toFixed(d));
    const events = b.events && Object.keys(b.events).length ? { events: { ...b.events } } : {};
    return {
      context,
      severity: 'info',
      statusCode: null,
      error: summaryError,
      details: {
        ...events,
        hour: b.hour,
        calls: b.calls,
        outcomes: b.outcomes,
        avgLatencyMs: b.calls ? Math.round(b.latencyTotalMs / b.calls) : 0,
        maxLatencyMs: b.latencyMaxMs,
        promptTokens: b.promptTokens,
        completionTokens: b.completionTokens,
        estimatedCostUsd: round(b.estimatedCostUsd, 6),
        rateLimited: b.rateLimited,
        budgetBlocked: b.budgetBlocked,
        instanceOnly: true,
        note: USAGE_NOTE,
      },
    };
  }

  /** Flush a finished bucket if it had any activity. Never throws, never awaits the caller. */
  function flush(b) {
    const hasEvents = b && b.events && Object.keys(b.events).length > 0;
    if (!b || (b.calls === 0 && b.rateLimited === 0 && b.budgetBlocked === 0 && !hasEvents)) return;
    try {
      Promise.resolve(writer(summaryPayload(b))).catch(() => {});
    } catch {
      // swallowed on purpose: usage logging must never affect search
    }
  }

  function roll(now) {
    const hk = hourKey(now);
    if (!bucket) bucket = emptyBucket(hk);
    else if (bucket.hour !== hk) {
      flush(bucket);
      bucket = emptyBucket(hk);
    }
    const dk = dayKey(now);
    if (day.key !== dk) day = { key: dk, tokens: 0 };
    return bucket;
  }

  return {
    /** Record one finished DeepSeek call. */
    recordCall({ outcome, latencyMs = 0, promptTokens = 0, completionTokens = 0, estimatedCostUsd = 0 }, now = Date.now()) {
      const b = roll(now);
      b.calls += 1;
      b.outcomes[outcome] = (b.outcomes[outcome] || 0) + 1;
      b.latencyTotalMs += Math.max(0, latencyMs);
      b.latencyMaxMs = Math.max(b.latencyMaxMs, latencyMs);
      b.promptTokens += promptTokens;
      b.completionTokens += completionTokens;
      b.estimatedCostUsd += estimatedCostUsd;
      day.tokens += promptTokens + completionTokens;
    },
    recordRateLimited(now = Date.now()) {
      roll(now).rateLimited += 1;
    },
    recordBudgetBlocked(now = Date.now()) {
      roll(now).budgetBlocked += 1;
    },
    /**
     * Count a named metadata event (fixed code, never user content), e.g. "cache_hit". Not used by AI
     * search; an `events` field appears in the summary only when at least one event was recorded.
     */
    recordEvent(name, now = Date.now()) {
      const key = String(name || '').replace(/[^a-z0-9_]/gi, '').slice(0, 40);
      if (!key) return;
      const b = roll(now);
      if (!b.events) b.events = {};
      b.events[key] = (b.events[key] || 0) + 1;
    },
    /** Tokens used today (UTC day) by this process. */
    tokensToday(now = Date.now()) {
      roll(now);
      return day.tokens;
    },
    /** True when a configured daily budget has been reached. A null budget means no cap. */
    budgetReached(budget, now = Date.now()) {
      if (budget == null) return false;
      return this.tokensToday(now) >= budget;
    },
    /** Write the current bucket now (used by tests; production relies on the hourly roll). */
    flushNow() {
      flush(bucket);
      bucket = null;
    },
    snapshot() {
      return bucket ? { ...bucket, outcomes: { ...bucket.outcomes } } : null;
    },
    reset() {
      bucket = null;
      day = { key: null, tokens: 0 };
    },
  };
}

const sharedMeter = createUsageMeter();
export const getSharedUsageMeter = () => sharedMeter;
