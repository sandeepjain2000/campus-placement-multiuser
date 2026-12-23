const {
  AI_REASONS,
  DEFAULTS,
  DEFAULT_BASE_URL,
  DEFAULT_MODEL,
  SETTINGS_DEFAULTS,
  describeResumeReviewConfig,
  estimateCostUsd,
  isStoredAiVisible,
  isTestOverrideActive,
  parseApprovedNoticeVersions,
  readResumeReviewConfig,
  resolveResumeReviewConfig,
  sanitizeResumeReviewSettings,
} = require('../config');
const { CV_REVIEW_NOTICE_VERSION } = require('../notice');

const KEY = 'sk-test-0123456789abcdef';
const ON = { enabled: true, aiEnabled: true };
/** Everything an AI request needs from the environment. */
const AI_ENV = { DEEPSEEK_API_KEY: KEY, RESUME_REVIEW_AI_APPROVED_NOTICE: CV_REVIEW_NOTICE_VERSION };
const resolve = (env, settings, opts) => resolveResumeReviewConfig(readResumeReviewConfig(env), settings, opts);

describe('readResumeReviewConfig (environment layer)', () => {
  test('never switches anything on by itself, whatever the env says', () => {
    for (const env of [{}, { RESUME_REVIEW_ENABLED: 'true', RESUME_REVIEW_AI_ENABLED: 'true', ...AI_ENV }]) {
      const c = readResumeReviewConfig(env);
      expect(c.enabled).toBe(false);
      expect(c.aiEnabled).toBe(false);
      expect(c.apiKey).toBe('');
    }
  });

  test.each(['false', '0', 'off', 'no', 'disabled', ' OFF '])('%p is an emergency off value', (v) => {
    const c = readResumeReviewConfig({ RESUME_REVIEW_ENABLED: v, RESUME_REVIEW_AI_ENABLED: v });
    expect(c.env.featureEmergencyOff).toBe(true);
    expect(c.env.aiEmergencyOff).toBe(true);
  });

  test.each([undefined, '', 'true', '1', 'on', 'yes', 'maybe'])('%p is not an off value (control stays with the SuperAdmin)', (v) => {
    const c = readResumeReviewConfig(v === undefined ? {} : { RESUME_REVIEW_ENABLED: v });
    expect(c.env.featureEmergencyOff).toBe(false);
  });

  test('approved notice versions: comma-separated plain tokens, at most 10', () => {
    expect(parseApprovedNoticeVersions(' cvreview-v2-2026-12-16 , bad value;rm , cvreview-v1-2026-12-15 ')).toEqual([
      'cvreview-v2-2026-12-16',
      'cvreview-v1-2026-12-15',
    ]);
    expect(parseApprovedNoticeVersions(undefined)).toEqual([]);
    expect(parseApprovedNoticeVersions(Array.from({ length: 12 }, (_, i) => `v${i}`).join(','))).toHaveLength(10);
  });

  test('technical defaults are unchanged', () => {
    const c = readResumeReviewConfig({});
    // The in-memory result cache is retired (Stage C): its env values are no longer read.
    expect(c).not.toHaveProperty('cacheTtlMs');
    expect(readResumeReviewConfig({ RESUME_REVIEW_CACHE_TTL_MIN: '5' })).not.toHaveProperty('cacheTtlMs');
    expect(c.aiTimeoutMs).toBe(DEFAULTS.aiTimeoutMs);
    expect(c.extractTimeoutMs).toBe(8_000);
    expect(c.extractMaxWorkers).toBe(2);
    expect(c.extractMaxRssMb).toBe(512);
    expect(readResumeReviewConfig({ RESUME_REVIEW_EXTRACT_MAX_RSS_MB: '64' }).extractMaxRssMb).toBe(512);
    expect(readResumeReviewConfig({ RESUME_REVIEW_EXTRACT_MAX_RSS_MB: '384' }).extractMaxRssMb).toBe(384);
    expect(c.aiMaxConcurrent).toBe(4);
    expect(c.maxAiChars).toBe(12_000);
    expect(c.baseUrl).toBe(DEFAULT_BASE_URL);
    expect(c.model).toBe(DEFAULT_MODEL);
  });

  test('invalid or out-of-range technical values fall back to defaults', () => {
    const c = readResumeReviewConfig({
      RESUME_REVIEW_AI_TIMEOUT_MS: '100',
      RESUME_REVIEW_EXTRACT_TIMEOUT_MS: '1.5',
      RESUME_REVIEW_MODEL: 'bad model name; rm -rf',
      DEEPSEEK_API_BASE_URL: 'http://insecure.example.com',
      RESUME_REVIEW_PRICE_IN_PER_M: '-1',
    });
    expect(c.aiTimeoutMs).toBe(DEFAULTS.aiTimeoutMs);
    expect(c.extractTimeoutMs).toBe(DEFAULTS.extractTimeoutMs);
    expect(c.model).toBe(DEFAULT_MODEL);
    expect(c.baseUrl).toBe(DEFAULT_BASE_URL);
    expect(c.priceInPerM).toBe(DEFAULTS.priceInPerM);
  });

  test('base URL with credentials is refused', () => {
    expect(readResumeReviewConfig({ DEEPSEEK_API_BASE_URL: 'https://u:p@api.example.com' }).baseUrl).toBe(DEFAULT_BASE_URL);
    expect(readResumeReviewConfig({ DEEPSEEK_API_BASE_URL: 'https://api.example.com/v1/' }).baseUrl).toBe('https://api.example.com/v1');
  });

  test('the key can never be serialised or spread out of the env config', () => {
    const c = readResumeReviewConfig(AI_ENV);
    expect(JSON.stringify(c)).not.toContain(KEY);
    expect(JSON.stringify({ ...c })).not.toContain(KEY);
    expect(c.env.keyPlausible).toBe(true);
  });
});

describe('sanitizeResumeReviewSettings', () => {
  test('missing settings give the approved defaults, both switches off', () => {
    expect(sanitizeResumeReviewSettings(undefined)).toEqual(SETTINGS_DEFAULTS);
    expect(SETTINGS_DEFAULTS).toMatchObject({ enabled: false, aiEnabled: false, localPerHour: 10, localPerDay: 30, aiPerHour: 5, aiPerDay: 15, aiDailyTokenBudget: null });
  });

  test('switches must be exactly true; invalid numbers fall back; day ≥ hour; blank budget = no cap', () => {
    const s = sanitizeResumeReviewSettings({
      enabled: 'true',
      aiEnabled: 1,
      localPerHour: 0,
      localPerDay: 999,
      aiPerHour: 8,
      aiPerDay: 3,
      aiDailyTokenBudget: '',
    });
    expect(s.enabled).toBe(false);
    expect(s.aiEnabled).toBe(false);
    expect(s.localPerHour).toBe(10);
    expect(s.localPerDay).toBe(30);
    expect(s.aiPerHour).toBe(8);
    expect(s.aiPerDay).toBe(8);
    expect(s.aiDailyTokenBudget).toBeNull();
    expect(sanitizeResumeReviewSettings({ aiDailyTokenBudget: 250_000 }).aiDailyTokenBudget).toBe(250_000);
    expect(sanitizeResumeReviewSettings({ aiDailyTokenBudget: 50 }).aiDailyTokenBudget).toBeNull();
  });
});

describe('resolveResumeReviewConfig — precedence (R13, design §15.3)', () => {
  test('defaults: everything off, with the SuperAdmin reason', () => {
    const c = resolve(AI_ENV, undefined);
    expect(c.enabled).toBe(false);
    expect(c.aiEnabled).toBe(false);
    expect(c.aiDisabledReason).toBe('feature_admin_off');
    expect(c.apiKey).toBe('');
  });

  test('SuperAdmin on + every env gate open: local and AI on, key available to the server only', () => {
    const c = resolve(AI_ENV, ON);
    expect(c.enabled).toBe(true);
    expect(c.aiEnabled).toBe(true);
    expect(c.aiDisabledReason).toBeNull();
    expect(c.apiKey).toBe(KEY);
    expect(describeResumeReviewConfig(c).apiKey).toBeUndefined();
    expect(JSON.stringify(describeResumeReviewConfig(c))).not.toContain(KEY);
  });

  test('the feature emergency switch beats the SuperAdmin toggle', () => {
    const c = resolve({ ...AI_ENV, RESUME_REVIEW_ENABLED: 'false' }, ON);
    expect(c.enabled).toBe(false);
    expect(c.aiEnabled).toBe(false);
    expect(c.reasons.feature).toEqual(['feature_emergency_off']);
  });

  test.each([
    ['AI emergency switch', { RESUME_REVIEW_AI_ENABLED: 'off' }, ON, 'ai_emergency_off'],
    ['SuperAdmin AI toggle off', {}, { enabled: true, aiEnabled: false }, 'ai_admin_off'],
    ['no key', { DEEPSEEK_API_KEY: '' }, ON, 'ai_no_key'],
    ['implausible key', { DEEPSEEK_API_KEY: 'short' }, ON, 'ai_no_key'],
    ['privacy gate: notice not approved', { RESUME_REVIEW_AI_APPROVED_NOTICE: '' }, ON, 'ai_notice_not_approved'],
    ['privacy gate: only an older version approved', { RESUME_REVIEW_AI_APPROVED_NOTICE: 'cvreview-v0-old' }, ON, 'ai_notice_not_approved'],
  ])('%s keeps new AI off while local review stays on', (_n, envDelta, settings, reason) => {
    const c = resolve({ ...AI_ENV, ...envDelta }, settings);
    expect(c.enabled).toBe(true);
    expect(c.aiEnabled).toBe(false);
    expect(c.apiKey).toBe('');
    expect(c.aiDisabledReason).toBe(reason);
    expect(c.reasons.ai).toContain(reason);
  });

  test('every applicable AI reason is reported, in the documented order', () => {
    const c = resolve({ RESUME_REVIEW_AI_ENABLED: 'no' }, { enabled: true, aiEnabled: false });
    expect(c.reasons.ai).toEqual(['ai_emergency_off', 'ai_admin_off', 'ai_no_key', 'ai_notice_not_approved']);
    expect(c.reasons.ai.every((r) => AI_REASONS.includes(r))).toBe(true);
  });

  test('allowances and budget come from the SuperAdmin settings', () => {
    const c = resolve({}, { enabled: true, localPerHour: 7, localPerDay: 20, aiPerHour: 3, aiPerDay: 9, aiDailyTokenBudget: 250_000 });
    expect(c.hourlyLimit).toBe(7);
    expect(c.dailyLimit).toBe(20);
    expect(c.aiPerHour).toBe(3);
    expect(c.aiPerDay).toBe(9);
    expect(c.dailyTokenBudget).toBe(250_000);
  });
});

describe('local test override (design §15.11)', () => {
  const local = { RESUME_REVIEW_LOCAL_TEST_OVERRIDE: 'local' };
  const localAi = { RESUME_REVIEW_LOCAL_TEST_OVERRIDE: 'local+ai' };

  test('substitutes the SuperAdmin feature toggle only for localhost, off Vercel', () => {
    expect(resolve(local, undefined, { host: 'localhost:3000' }).enabled).toBe(true);
    expect(resolve(local, undefined, { host: '127.0.0.1:3000' }).enabled).toBe(true);
    expect(resolve(local, undefined, { host: 'app.placementhub.online' }).enabled).toBe(false);
    expect(resolve(local, undefined, { host: null }).enabled).toBe(false);
    expect(resolve({ ...local, VERCEL: '1' }, undefined, { host: 'localhost' }).enabled).toBe(false);
    expect(resolve({ RESUME_REVIEW_LOCAL_TEST_OVERRIDE: 'yes' }, undefined, { host: 'localhost' }).enabled).toBe(false);
  });

  test('cannot open the emergency switches, the key check or the privacy gate', () => {
    expect(resolve({ ...localAi, ...AI_ENV, RESUME_REVIEW_ENABLED: 'false' }, undefined, { host: 'localhost' }).enabled).toBe(false);
    const ai = (envDelta) => resolve({ ...localAi, ...AI_ENV, ...envDelta }, undefined, { host: 'localhost' });
    expect(ai({}).aiEnabled).toBe(true);
    expect(ai({ RESUME_REVIEW_AI_ENABLED: 'false' }).aiEnabled).toBe(false);
    expect(ai({ DEEPSEEK_API_KEY: '' }).aiEnabled).toBe(false);
    expect(ai({ RESUME_REVIEW_AI_APPROVED_NOTICE: '' }).aiEnabled).toBe(false);
    expect(resolve({ ...local, ...AI_ENV }, undefined, { host: 'localhost' }).aiEnabled).toBe(false);
  });

  test('isTestOverrideActive guards', () => {
    expect(isTestOverrideActive(readResumeReviewConfig(local), 'LOCALHOST:3000')).toBe(true);
    expect(isTestOverrideActive(readResumeReviewConfig({}), 'localhost')).toBe(false);
    expect(resolve(local, undefined, { host: 'localhost' }).testOverrideActive).toBe(true);
  });
});

describe('isStoredAiVisible (G7, FD3)', () => {
  const v1 = CV_REVIEW_NOTICE_VERSION;
  test('shown while the feature is on and the version is still approved, even if new AI is off', () => {
    const c = resolve({ ...AI_ENV, RESUME_REVIEW_AI_ENABLED: 'false' }, { enabled: true, aiEnabled: false });
    expect(c.aiEnabled).toBe(false);
    expect(isStoredAiVisible(c, v1)).toBe(true);
  });
  test('hidden when the feature is off, the version is withdrawn, or no version is recorded', () => {
    expect(isStoredAiVisible(resolve(AI_ENV, { enabled: false }), v1)).toBe(false);
    expect(isStoredAiVisible(resolve({ ...AI_ENV, RESUME_REVIEW_AI_APPROVED_NOTICE: 'other' }, ON), v1)).toBe(false);
    expect(isStoredAiVisible(resolve(AI_ENV, ON), null)).toBe(false);
  });
});

describe('estimateCostUsd', () => {
  test('uses configured prices and ignores negatives', () => {
    const c = readResumeReviewConfig({});
    expect(estimateCostUsd(c, 1_000_000, 1_000_000)).toBeCloseTo(1.5, 6);
    expect(estimateCostUsd(c, -5, -5)).toBe(0);
  });
});
