/**
 * AI search configuration, read from environment variables only (server side).
 *
 * Nothing here edits an env file. The API key is never returned by `describeAiSearchConfig` and
 * must never be logged, sent to the client, or put in an error message.
 *
 * Env names (all optional except the key):
 *   DEEPSEEK_API_KEY               secret; absent or implausibly short => AI off, local search only
 *   DEEPSEEK_API_BASE_URL          default https://api.deepseek.com (https only)
 *   DEEPSEEK_SEARCH_MODEL          default deepseek-flash (model names have changed before)
 *   AI_SEARCH_ENABLED              kill switch; "false", "0", "off" or "no" turns AI off
 *   AI_SEARCH_RATE_LIMIT_PER_MIN   default 10 DeepSeek calls per user per minute (1 to 600)
 *   AI_SEARCH_DAILY_TOKEN_BUDGET   optional per-process daily token cap; unset means no cap
 *   AI_SEARCH_PRICE_IN_PER_M       USD per 1M input tokens, for spend estimates only (default 0.30)
 *   AI_SEARCH_PRICE_OUT_PER_M      USD per 1M output tokens, for spend estimates only (default 1.20)
 */

export const DEFAULT_BASE_URL = 'https://api.deepseek.com';
export const DEFAULT_MODEL = 'deepseek-flash';
export const DEFAULT_RATE_LIMIT_PER_MIN = 10;
export const REQUEST_TIMEOUT_MS = 8000;
export const MAX_COMPLETION_TOKENS = 400;
/** Shorter than any real key; guards against an empty or placeholder value. */
export const MIN_PLAUSIBLE_KEY_LENGTH = 10;

const OFF_VALUES = new Set(['false', '0', 'off', 'no', 'disabled']);

export function intInRange(raw, min, max, fallback) {
  if (raw == null || String(raw).trim() === '') return fallback;
  const n = Number(String(raw).trim());
  if (!Number.isInteger(n) || n < min || n > max) return fallback;
  return n;
}

function nonNegativeNumber(raw, fallback) {
  if (raw == null || String(raw).trim() === '') return fallback;
  const n = Number(String(raw).trim());
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** https URL without trailing slash, or the default. Shared with Help Chat (`src/lib/helpChatDeepseek.js`). */
export function safeBaseUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return DEFAULT_BASE_URL;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' || !u.hostname || u.username || u.password) return DEFAULT_BASE_URL;
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return DEFAULT_BASE_URL;
  }
}

/** Model names are plain tokens such as "deepseek-flash". Shared with Help Chat. */
export function safeModel(raw) {
  const s = String(raw ?? '').trim();
  return /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/.test(s) ? s : DEFAULT_MODEL;
}

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {{
 *   enabled: boolean,
 *   disabledReason: null | 'switch_off' | 'no_key',
 *   apiKey: string,
 *   baseUrl: string,
 *   model: string,
 *   rateLimitPerMin: number,
 *   dailyTokenBudget: number | null,
 *   priceInPerM: number,
 *   priceOutPerM: number,
 *   timeoutMs: number,
 *   maxTokens: number,
 * }}
 */
export function readAiSearchConfig(env = process.env) {
  const apiKey = String(env.DEEPSEEK_API_KEY ?? '').trim();
  const keyPlausible = apiKey.length >= MIN_PLAUSIBLE_KEY_LENGTH && !/\s/.test(apiKey);
  const switchOff = OFF_VALUES.has(String(env.AI_SEARCH_ENABLED ?? '').trim().toLowerCase());
  const budget = intInRange(env.AI_SEARCH_DAILY_TOKEN_BUDGET, 1, 2_000_000_000, null);

  let disabledReason = null;
  if (switchOff) disabledReason = 'switch_off';
  else if (!keyPlausible) disabledReason = 'no_key';

  return {
    enabled: disabledReason === null,
    disabledReason,
    apiKey: keyPlausible ? apiKey : '',
    baseUrl: safeBaseUrl(env.DEEPSEEK_API_BASE_URL),
    model: safeModel(env.DEEPSEEK_SEARCH_MODEL),
    rateLimitPerMin: intInRange(env.AI_SEARCH_RATE_LIMIT_PER_MIN, 1, 600, DEFAULT_RATE_LIMIT_PER_MIN),
    dailyTokenBudget: budget,
    priceInPerM: nonNegativeNumber(env.AI_SEARCH_PRICE_IN_PER_M, 0.3),
    priceOutPerM: nonNegativeNumber(env.AI_SEARCH_PRICE_OUT_PER_M, 1.2),
    timeoutMs: REQUEST_TIMEOUT_MS,
    maxTokens: MAX_COMPLETION_TOKENS,
  };
}

/** Safe-to-log view: never includes the key, only whether a usable one exists. */
export function describeAiSearchConfig(config) {
  const { apiKey, ...rest } = config;
  return { ...rest, keyPresent: Boolean(apiKey) };
}

/** Estimated USD cost of one call from token counts and the configured prices. */
export function estimateCostUsd(config, promptTokens, completionTokens) {
  const inCost = (Math.max(0, promptTokens) / 1_000_000) * config.priceInPerM;
  const outCost = (Math.max(0, completionTokens) / 1_000_000) * config.priceOutPerM;
  return inCost + outCost;
}
