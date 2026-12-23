/**
 * Suggest Skills configuration (PH-SEC-02), read from environment variables only (server side).
 *
 * Same pattern as AI Resume Strength Review: env switches only ever switch AI OFF, and new AI requests need the
 * current notice version listed in the approval gate. Keyword matching never needs any of these.
 *
 * Env names (all optional; nothing here edits an env file):
 *   SKILL_SUGGEST_AI_ENABLED            emergency OFF for AI: false/0/off/no/disabled (keywords keep working)
 *   SKILL_SUGGEST_AI_APPROVED_NOTICE    privacy release gate: comma-separated approved notice versions; AI requests
 *                                       need the CURRENT version (SKILL_SUGGEST_NOTICE_VERSION) listed
 *   DEEPSEEK_API_KEY                    shared with AI search and CV review; absent or implausible => no AI
 *   DEEPSEEK_API_BASE_URL               shared; default https://api.deepseek.com (https only)
 *   SKILL_SUGGEST_MODEL                 default deepseek-flash
 *   SKILL_SUGGEST_AI_TIMEOUT_MS         default 10000 (3000 to 20000)
 *   SKILL_SUGGEST_MAX_AI_CHARS          default 8000 (2000 to 12000) characters of redacted text sent
 *   SKILL_SUGGEST_PER_HOUR / _PER_DAY   default 20 / 60 suggestion requests per student (any mode)
 *   SKILL_SUGGEST_AI_PER_HOUR / _PER_DAY default 5 / 15 AI requests per student
 * CV text extraction reuses the CV review limits (RESUME_REVIEW_EXTRACT_TIMEOUT_MS, _MAX_WORKERS, _MAX_RSS_MB).
 *
 * Limits are per server process (exact on AWS, per instance on Vercel), like the CV review. The key is kept in a
 * non-enumerable slot: it is never returned by `describeSkillSuggestConfig`, never logged and never sent to clients.
 */
import { intInRange, safeBaseUrl, safeModel } from '@/lib/aiSearch/config';
import {
  MIN_PLAUSIBLE_KEY_LENGTH,
  mergeApprovedNoticeVersions,
  parseApprovedNoticeVersions,
  readResumeReviewConfig,
  storedApprovedNoticeVersions,
} from '@/lib/resumeReview/config';
import { SKILL_SUGGEST_NOTICE_VERSION } from '@/lib/skillSuggest/notice';

export const SKILL_SUGGEST_DEFAULT_MODEL = 'deepseek-flash';
export const SKILL_SUGGEST_DEFAULTS = Object.freeze({
  aiTimeoutMs: 10_000,
  // Room for 12 found skills (name + quote) and 8 recommendations (name + kind + one-line reason).
  aiMaxTokens: 1_600,
  maxAiChars: 8_000,
  perHour: 20,
  perDay: 60,
  aiPerHour: 5,
  aiPerDay: 15,
});

const OFF_VALUES = new Set(['false', '0', 'off', 'no', 'disabled']);
const KEY_SLOT = Symbol('skillSuggestApiKey');

/**
 * @param {Record<string, string | undefined>} [env]
 */
export function readSkillSuggestConfig(env = process.env, storedSettings = null) {
  const apiKey = String(env.DEEPSEEK_API_KEY ?? '').trim();
  const keyPlausible = apiKey.length >= MIN_PLAUSIBLE_KEY_LENGTH && !/\s/.test(apiKey);
  const emergencyOff = OFF_VALUES.has(String(env.SKILL_SUGGEST_AI_ENABLED ?? '').trim().toLowerCase());
  const envNoticeVersions = parseApprovedNoticeVersions(env.SKILL_SUGGEST_AI_APPROVED_NOTICE);
  const adminNoticeVersions = storedApprovedNoticeVersions(storedSettings);
  const approvedNoticeVersions = mergeApprovedNoticeVersions(envNoticeVersions, adminNoticeVersions);
  const noticeApproved = approvedNoticeVersions.includes(SKILL_SUGGEST_NOTICE_VERSION);

  let aiDisabledReason = null;
  if (emergencyOff) aiDisabledReason = 'ai_emergency_off';
  else if (!keyPlausible) aiDisabledReason = 'ai_no_key';
  else if (!noticeApproved) aiDisabledReason = 'ai_notice_not_approved';

  const review = readResumeReviewConfig(env);
  const rawModel = String(env.SKILL_SUGGEST_MODEL ?? '').trim();
  const config = {
    aiAvailable: aiDisabledReason === null,
    aiDisabledReason,
    noticeVersion: SKILL_SUGGEST_NOTICE_VERSION,
    approvedNoticeVersions,
    adminNoticeVersions,
    envNoticeVersions,
    baseUrl: safeBaseUrl(env.DEEPSEEK_API_BASE_URL),
    model: rawModel ? safeModel(rawModel) : SKILL_SUGGEST_DEFAULT_MODEL,
    aiTimeoutMs: intInRange(env.SKILL_SUGGEST_AI_TIMEOUT_MS, 3_000, 20_000, SKILL_SUGGEST_DEFAULTS.aiTimeoutMs),
    aiMaxTokens: SKILL_SUGGEST_DEFAULTS.aiMaxTokens,
    maxAiChars: intInRange(env.SKILL_SUGGEST_MAX_AI_CHARS, 2_000, 12_000, SKILL_SUGGEST_DEFAULTS.maxAiChars),
    perHour: intInRange(env.SKILL_SUGGEST_PER_HOUR, 1, 200, SKILL_SUGGEST_DEFAULTS.perHour),
    perDay: intInRange(env.SKILL_SUGGEST_PER_DAY, 1, 1_000, SKILL_SUGGEST_DEFAULTS.perDay),
    aiPerHour: intInRange(env.SKILL_SUGGEST_AI_PER_HOUR, 1, 100, SKILL_SUGGEST_DEFAULTS.aiPerHour),
    aiPerDay: intInRange(env.SKILL_SUGGEST_AI_PER_DAY, 1, 500, SKILL_SUGGEST_DEFAULTS.aiPerDay),
    extract: {
      extractTimeoutMs: review.extractTimeoutMs,
      extractMaxWorkers: review.extractMaxWorkers,
      extractMaxRssMb: review.extractMaxRssMb,
    },
  };
  Object.defineProperty(config, KEY_SLOT, { value: keyPlausible ? apiKey : '', enumerable: false });
  return config;
}

/** The DeepSeek key, only for the request itself. */
export function skillSuggestApiKey(config) {
  return (config && config[KEY_SLOT]) || '';
}

/** Safe-to-log / safe-to-return view: never includes the key. */
export function describeSkillSuggestConfig(config) {
  return { ...config, keyPresent: Boolean(skillSuggestApiKey(config)) };
}
