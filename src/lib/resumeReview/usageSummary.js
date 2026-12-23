/**
 * Aggregate the metadata-only hourly CV review usage rows (`platform_error_logs`, context
 * `api_resume_review_usage`, severity `info`) for the SuperAdmin tab (requirements AC12.5, design §15.4).
 * Rows are per server instance and only written when the hour rolls over AND another request reaches that
 * instance, so totals may be incomplete. Estimated cost uses the configured prices, not the provider's bill.
 * Pure: no database access. Contains no CV text, quotes, findings, user ids or emails (none are in the rows).
 */

export const USAGE_SUMMARY_MAX_ROWS = 5_000;
export const USAGE_SUMMARY_DAYS = Object.freeze([7, 30]);

const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/**
 * @param {{ created_at?: string | Date, details?: object | string | null }[]} rows  newest first
 * @param {{ maxRows?: number }} [opts]
 */
export function aggregateUsageRows(rows, { maxRows = USAGE_SUMMARY_MAX_ROWS } = {}) {
  const out = {
    rows: 0,
    truncated: false,
    reviewsLocal: 0,
    reviewsAi: 0,
    reused: 0,
    aiRequests: 0,
    aiOutcomes: {},
    promptTokens: 0,
    completionTokens: 0,
    estimatedCostUsd: 0,
    refusals: { rateLimited: 0, budget: 0, inProgress: 0, aiBusy: 0, aiInvalidOutput: 0 },
    extractionFailures: {},
    firstHour: null,
    lastHour: null,
  };
  const list = Array.isArray(rows) ? rows : [];
  out.truncated = list.length >= maxRows;
  for (const row of list.slice(0, maxRows)) {
    let d = row?.details;
    if (typeof d === 'string') {
      try {
        d = JSON.parse(d);
      } catch {
        d = null;
      }
    }
    if (!d || typeof d !== 'object') continue;
    out.rows += 1;
    out.aiRequests += num(d.calls);
    for (const [k, v] of Object.entries(d.outcomes || {})) out.aiOutcomes[k] = (out.aiOutcomes[k] || 0) + num(v);
    out.promptTokens += num(d.promptTokens);
    out.completionTokens += num(d.completionTokens);
    out.estimatedCostUsd += num(d.estimatedCostUsd);
    out.refusals.rateLimited += num(d.rateLimited);
    out.refusals.budget += num(d.budgetBlocked);
    const ev = d.events && typeof d.events === 'object' ? d.events : {};
    out.reviewsLocal += num(ev.review_local);
    out.reviewsAi += num(ev.review_ai);
    out.reused += num(ev.cache_hit) + num(ev.stored_review_opened);
    out.refusals.inProgress += num(ev.refused_in_progress);
    out.refusals.aiBusy += num(ev.ai_busy);
    out.refusals.aiInvalidOutput += num(ev.ai_invalid_output);
    for (const [k, v] of Object.entries(ev)) {
      if (k.startsWith('unreadable_')) {
        const reason = k.slice('unreadable_'.length);
        out.extractionFailures[reason] = (out.extractionFailures[reason] || 0) + num(v);
      }
    }
    const hour = typeof d.hour === 'string' ? d.hour : null;
    if (hour) {
      if (!out.lastHour || hour > out.lastHour) out.lastHour = hour;
      if (!out.firstHour || hour < out.firstHour) out.firstHour = hour;
    }
  }
  out.estimatedCostUsd = Math.round(out.estimatedCostUsd * 1e6) / 1e6;
  const failed = Object.entries(out.aiOutcomes).filter(([k]) => k !== 'ok').reduce((n, [, v]) => n + v, 0);
  out.providerFailures = failed;
  return out;
}
