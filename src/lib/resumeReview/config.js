/**
 * AI Resume Strength Review configuration (server side). Stage C (design §15.3, §15.11).
 *
 * Two layers:
 *  1. `readResumeReviewConfig(env)` — environment only: technical values (timeouts, workers, memory, prices,
 *     model) plus the env GATES. On its own it never switches anything on.
 *  2. `resolveResumeReviewConfig(envConfig, settings, opts)` — applies the SuperAdmin settings
 *     (`platform_settings.settings.resumeReview`) under the env gates and returns the effective config.
 *     `getResumeReviewEffectiveConfig()` in `effectiveConfig.js` does the database/cache part.
 *
 * Precedence (requirements R13): a SuperAdmin setting never overrides an env emergency switch or the env
 * privacy release gate. Unset env values never switch anything on.
 *
 * Env names (all optional; nothing here edits an env file):
 *   RESUME_REVIEW_ENABLED              emergency OFF only: false/0/off/no/disabled turns the whole feature off
 *   RESUME_REVIEW_AI_ENABLED           emergency OFF only for NEW AI requests (stored AI findings stay visible)
 *   RESUME_REVIEW_AI_APPROVED_NOTICE   privacy release gate: comma-separated approved notice versions. New AI
 *                                      requests need the CURRENT version listed; stored AI findings are shown
 *                                      only if the version they were produced under is listed
 *   RESUME_REVIEW_LOCAL_TEST_OVERRIDE  "local" or "local+ai": substitutes ONLY the SuperAdmin toggles, and only
 *                                      off Vercel for requests to localhost/127.0.0.1 (authorised local testing)
 *   DEEPSEEK_API_KEY                   shared with AI search; absent or implausible => no new AI requests
 *   DEEPSEEK_API_BASE_URL              shared; default https://api.deepseek.com (https only)
 *   RESUME_REVIEW_MODEL                default deepseek-flash
 *   RESUME_REVIEW_AI_TIMEOUT_MS        default 15000 (3000 to 30000)
 *   RESUME_REVIEW_AI_MAX_TOKENS        default 2000 (500 to 4000)
 *   RESUME_REVIEW_MAX_AI_CHARS         default 12000 (2000 to 20000)
 *   RESUME_REVIEW_AI_MAX_CONCURRENT    default 4 AI calls per process (1 to 50)
 *   RESUME_REVIEW_EXTRACT_TIMEOUT_MS   default 8000 (2000 to 20000); the extraction child is killed then
 *   RESUME_REVIEW_EXTRACT_MAX_WORKERS  default 2 extraction child processes per server process (1 to 8)
 *   RESUME_REVIEW_EXTRACT_MAX_RSS_MB   default 512 (128 to 2048); monitored child memory limit, not a hard cap
 *   RESUME_REVIEW_PRICE_IN_PER_M       USD per 1M input tokens, estimates only (default 0.30)
 *   RESUME_REVIEW_PRICE_OUT_PER_M      USD per 1M output tokens, estimates only (default 1.20)
 * Per-student allowances and the daily token budget are SuperAdmin settings (no longer env values).
 * Retired in Stage C: RESUME_REVIEW_CACHE_TTL_MIN / RESUME_REVIEW_CACHE_MAX_ENTRIES (the in-memory result
 * cache is replaced by the stored latest review and page memory, design §15.2).
 *
 * Limits and counters are per process: exact on the single AWS process, looser on Vercel where each
 * instance keeps its own. The DeepSeek key is never returned by `describeResumeReviewConfig`, never logged,
 * never sent to the client and never put in an error.
 */
import { CV_REVIEW_NOTICE_VERSION } from '@/lib/resumeReview/notice';

export const DEFAULT_BASE_URL = 'https://api.deepseek.com';
export const DEFAULT_MODEL = 'deepseek-flash';
/** Shorter than any real key; guards against an empty or placeholder value. */
export const MIN_PLAUSIBLE_KEY_LENGTH = 10;

export const DEFAULTS = Object.freeze({
  aiTimeoutMs: 15_000,
  aiMaxTokens: 2_000,
  maxAiChars: 12_000,
  aiMaxConcurrent: 4,
  extractTimeoutMs: 8_000,
  extractMaxWorkers: 2,
  extractMaxRssMb: 512,
  priceInPerM: 0.3,
  priceOutPerM: 1.2,
});

/** SuperAdmin setting defaults and validated ranges (design §15.4). Both switches OFF. */
export const SETTINGS_DEFAULTS = Object.freeze({
  enabled: false,
  aiEnabled: false,
  localPerHour: 10,
  localPerDay: 30,
  aiPerHour: 5,
  aiPerDay: 15,
  aiDailyTokenBudget: null,
});
export const SETTINGS_RANGES = Object.freeze({
  perHour: [1, 100],
  perDay: [1, 500],
  tokenBudget: [1_000, 100_000_000],
});

/** Fixed reason codes (design §15.3). Order = precedence; the first one is the main reason. */
export const FEATURE_REASONS = Object.freeze(['feature_emergency_off', 'feature_admin_off']);
export const AI_REASONS = Object.freeze(['ai_emergency_off', 'ai_admin_off', 'ai_no_key', 'ai_notice_not_approved']);

const OFF_VALUES = new Set(['false', '0', 'off', 'no', 'disabled']);
const TEST_OVERRIDE_VALUES = new Set(['local', 'local+ai']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
/** Non-enumerable slot for the key, so spreading or serialising an env config can never carry it. */
const KEY_SLOT = Symbol('resumeReviewApiKey');

/** Env switches only ever switch OFF. */
function isOffSwitch(raw) {
  return OFF_VALUES.has(String(raw ?? '').trim().toLowerCase());
}

function intInRange(raw, min, max, fallback) {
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

/** https URL without trailing slash, or the default. */
function safeBaseUrl(raw) {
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

/** Model names are plain tokens such as "deepseek-flash". */
function safeModel(raw) {
  const s = String(raw ?? '').trim();
  return /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/.test(s) ? s : DEFAULT_MODEL;
}

/** Approved notice versions: comma-separated plain tokens, at most 10. */
export function parseApprovedNoticeVersions(raw) {
  return String(raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(s))
    .slice(0, 10);
}

/** Notice versions SuperAdmin approved on the settings screen. */
export function storedApprovedNoticeVersions(raw) {
  const list = Array.isArray(raw?.approvedNoticeVersions) ? raw.approvedNoticeVersions : [];
  return parseApprovedNoticeVersions(list.join(','));
}

/** Env approval and SuperAdmin approval together. Either one releases that notice version. */
export function mergeApprovedNoticeVersions(envVersions, adminVersions) {
  const merged = [];
  for (const version of [...(envVersions || []), ...(adminVersions || [])]) {
    if (!merged.includes(version)) merged.push(version);
  }
  return merged.slice(0, 10);
}

/**
 * Next SuperAdmin approval list for the current notice version.
 * Earlier SuperAdmin approvals stay, so saved AI findings from those versions stay visible.
 */
export function nextAdminNoticeApprovals(rawSettings, currentVersion, action) {
  const current = storedApprovedNoticeVersions(rawSettings);
  if (action === 'approve') {
    return mergeApprovedNoticeVersions(current, [currentVersion]);
  }
  return current.filter((version) => version !== currentVersion);
}

/**
 * Environment layer. Never switches anything on by itself: `enabled` and `aiEnabled` are always false here.
 * @param {Record<string, string | undefined>} [env]
 */
export function readResumeReviewConfig(env = process.env) {
  const apiKey = String(env.DEEPSEEK_API_KEY ?? '').trim();
  const keyPlausible = apiKey.length >= MIN_PLAUSIBLE_KEY_LENGTH && !/\s/.test(apiKey);
  const override = String(env.RESUME_REVIEW_LOCAL_TEST_OVERRIDE ?? '').trim();

  const config = {
    enabled: false,
    aiEnabled: false,
    aiDisabledReason: 'feature_admin_off',
    apiKey: '',
    env: {
      featureEmergencyOff: isOffSwitch(env.RESUME_REVIEW_ENABLED),
      aiEmergencyOff: isOffSwitch(env.RESUME_REVIEW_AI_ENABLED),
      keyPlausible,
      approvedNoticeVersions: parseApprovedNoticeVersions(env.RESUME_REVIEW_AI_APPROVED_NOTICE),
      testOverride: TEST_OVERRIDE_VALUES.has(override) ? override : null,
      onVercel: Boolean(String(env.VERCEL ?? '').trim()),
    },
    baseUrl: safeBaseUrl(env.DEEPSEEK_API_BASE_URL),
    model: safeModel(env.RESUME_REVIEW_MODEL),
    aiTimeoutMs: intInRange(env.RESUME_REVIEW_AI_TIMEOUT_MS, 3_000, 30_000, DEFAULTS.aiTimeoutMs),
    aiMaxTokens: intInRange(env.RESUME_REVIEW_AI_MAX_TOKENS, 500, 4_000, DEFAULTS.aiMaxTokens),
    maxAiChars: intInRange(env.RESUME_REVIEW_MAX_AI_CHARS, 2_000, 20_000, DEFAULTS.maxAiChars),
    aiMaxConcurrent: intInRange(env.RESUME_REVIEW_AI_MAX_CONCURRENT, 1, 50, DEFAULTS.aiMaxConcurrent),
    extractTimeoutMs: intInRange(env.RESUME_REVIEW_EXTRACT_TIMEOUT_MS, 2_000, 20_000, DEFAULTS.extractTimeoutMs),
    extractMaxWorkers: intInRange(env.RESUME_REVIEW_EXTRACT_MAX_WORKERS, 1, 8, DEFAULTS.extractMaxWorkers),
    extractMaxRssMb: intInRange(env.RESUME_REVIEW_EXTRACT_MAX_RSS_MB, 128, 2_048, DEFAULTS.extractMaxRssMb),
    priceInPerM: nonNegativeNumber(env.RESUME_REVIEW_PRICE_IN_PER_M, DEFAULTS.priceInPerM),
    priceOutPerM: nonNegativeNumber(env.RESUME_REVIEW_PRICE_OUT_PER_M, DEFAULTS.priceOutPerM),
  };
  Object.defineProperty(config, KEY_SLOT, { value: keyPlausible ? apiKey : '', enumerable: false });
  return config;
}

function settingInt(raw, [min, max], fallback) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

/**
 * Stored SuperAdmin settings, validated; anything missing or invalid falls back to the default.
 * Booleans must be exactly `true` to switch on. A day allowance below its hour allowance is raised to it.
 * @param {unknown} raw  `platform_settings.settings.resumeReview`
 */
export function sanitizeResumeReviewSettings(raw) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const d = SETTINGS_DEFAULTS;
  const localPerHour = settingInt(s.localPerHour, SETTINGS_RANGES.perHour, d.localPerHour);
  const aiPerHour = settingInt(s.aiPerHour, SETTINGS_RANGES.perHour, d.aiPerHour);
  const budget =
    s.aiDailyTokenBudget == null || s.aiDailyTokenBudget === ''
      ? null
      : settingInt(s.aiDailyTokenBudget, SETTINGS_RANGES.tokenBudget, null);
  return {
    enabled: s.enabled === true,
    aiEnabled: s.aiEnabled === true,
    localPerHour,
    localPerDay: Math.max(localPerHour, settingInt(s.localPerDay, SETTINGS_RANGES.perDay, d.localPerDay)),
    aiPerHour,
    aiPerDay: Math.max(aiPerHour, settingInt(s.aiPerDay, SETTINGS_RANGES.perDay, d.aiPerDay)),
    aiDailyTokenBudget: budget,
  };
}

/** The local test override applies only off Vercel and only to requests addressed to localhost. */
export function isTestOverrideActive(envConfig, host) {
  if (!envConfig?.env?.testOverride || envConfig.env.onVercel) return false;
  const hostname = String(host ?? '').trim().toLowerCase().replace(/:\d+$/, '');
  return LOCAL_HOSTS.has(hostname);
}

/**
 * Effective config: env gates + SuperAdmin settings (requirements R13, design §15.3).
 * @param {ReturnType<typeof readResumeReviewConfig>} envConfig
 * @param {unknown} rawSettings  `platform_settings.settings.resumeReview`
 * @param {{ host?: string | null, currentNoticeVersion?: string }} [opts]
 */
export function resolveResumeReviewConfig(envConfig, rawSettings, opts = {}) {
  const settings = sanitizeResumeReviewSettings(rawSettings);
  const gates = envConfig.env;
  const currentNoticeVersion = opts.currentNoticeVersion || CV_REVIEW_NOTICE_VERSION;
  const adminNoticeVersions = storedApprovedNoticeVersions(rawSettings);
  const approvedNoticeVersions = mergeApprovedNoticeVersions(gates.approvedNoticeVersions, adminNoticeVersions);
  const override = isTestOverrideActive(envConfig, opts.host) ? gates.testOverride : null;

  // G1, G2: the feature (local checks and viewing stored reviews).
  const featureReasons = [];
  if (gates.featureEmergencyOff) featureReasons.push('feature_emergency_off');
  if (!(override || settings.enabled)) featureReasons.push('feature_admin_off');
  const enabled = featureReasons.length === 0;

  // G3–G6: NEW AI requests. Every applicable reason is reported, the first is the main one.
  const aiReasons = [];
  if (gates.aiEmergencyOff) aiReasons.push('ai_emergency_off');
  if (!(override === 'local+ai' || settings.aiEnabled)) aiReasons.push('ai_admin_off');
  if (!gates.keyPlausible) aiReasons.push('ai_no_key');
  if (!approvedNoticeVersions.includes(currentNoticeVersion)) aiReasons.push('ai_notice_not_approved');
  const aiEnabled = enabled && aiReasons.length === 0;

  return {
    ...envConfig,
    enabled,
    aiEnabled,
    aiDisabledReason: !enabled ? featureReasons[0] : aiReasons[0] || null,
    reasons: { feature: featureReasons, ai: enabled ? aiReasons : ['feature_off', ...aiReasons] },
    apiKey: aiEnabled ? envConfig[KEY_SLOT] : '',
    settings,
    currentNoticeVersion,
    approvedNoticeVersions,
    adminNoticeVersions,
    envNoticeVersions: [...gates.approvedNoticeVersions],
    testOverrideActive: Boolean(override),
    // Allowances (design §15.4). Until the stages split (C3) the local allowance is the general one.
    hourlyLimit: settings.localPerHour,
    dailyLimit: settings.localPerDay,
    aiPerHour: settings.aiPerHour,
    aiPerDay: settings.aiPerDay,
    dailyTokenBudget: settings.aiDailyTokenBudget,
  };
}

/**
 * G7: may a STORED AI part be shown? Only while the feature is on and only if the notice version it was
 * produced under is still approved. Independent of the AI toggles and the AI emergency switch (FD3).
 */
export function isStoredAiVisible(effectiveConfig, aiNoticeVersion) {
  return Boolean(
    effectiveConfig?.enabled && aiNoticeVersion && effectiveConfig.approvedNoticeVersions?.includes(aiNoticeVersion),
  );
}

/** Safe-to-log view: never includes the key, only whether a usable one is configured. */
export function describeResumeReviewConfig(config) {
  const { apiKey, ...rest } = config;
  return { ...rest, keyPresent: Boolean(apiKey) || Boolean(config?.env?.keyPlausible) };
}

/** Estimated USD cost of one call from token counts and the configured prices. */
export function estimateCostUsd(config, promptTokens, completionTokens) {
  const inCost = (Math.max(0, promptTokens) / 1_000_000) * config.priceInPerM;
  const outCost = (Math.max(0, completionTokens) / 1_000_000) * config.priceOutPerM;
  return inCost + outCost;
}
