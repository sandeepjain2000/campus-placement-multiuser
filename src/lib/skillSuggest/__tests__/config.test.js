/** @jest-environment node */
const { describeSkillSuggestConfig, readSkillSuggestConfig, skillSuggestApiKey } = require('@/lib/skillSuggest/config');
const { SKILL_SUGGEST_NOTICE_VERSION: V } = require('@/lib/skillSuggest/notice');

const KEY = 'sk-test-0123456789abcdef';

describe('readSkillSuggestConfig', () => {
  test('AI needs a key AND the current notice approved; env switches only turn AI off', () => {
    expect(readSkillSuggestConfig({}).aiDisabledReason).toBe('ai_no_key');
    expect(readSkillSuggestConfig({ DEEPSEEK_API_KEY: 'short' }).aiDisabledReason).toBe('ai_no_key');
    expect(readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY }).aiDisabledReason).toBe('ai_notice_not_approved');
    expect(readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY, SKILL_SUGGEST_AI_APPROVED_NOTICE: 'skills-v0-old' }).aiAvailable).toBe(false);
    const on = readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY, SKILL_SUGGEST_AI_APPROVED_NOTICE: `old,${V}` });
    expect(on).toMatchObject({ aiAvailable: true, aiDisabledReason: null, noticeVersion: V });
    for (const off of ['false', '0', 'off', 'no', 'disabled', ' OFF ']) {
      expect(readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY, SKILL_SUGGEST_AI_APPROVED_NOTICE: V, SKILL_SUGGEST_AI_ENABLED: off }).aiDisabledReason).toBe('ai_emergency_off');
    }
    expect(readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY, SKILL_SUGGEST_AI_APPROVED_NOTICE: V, SKILL_SUGGEST_AI_ENABLED: 'true' }).aiAvailable).toBe(true);
  });

  test('a SuperAdmin approval of the current notice opens AI without an env change', () => {
    const on = readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY }, { approvedNoticeVersions: [V] });
    expect(on).toMatchObject({ aiAvailable: true, aiDisabledReason: null, adminNoticeVersions: [V] });
    const off = readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY, SKILL_SUGGEST_AI_ENABLED: 'off' }, { approvedNoticeVersions: [V] });
    expect(off.aiDisabledReason).toBe('ai_emergency_off');
  });

  test('ignores the CV review notice gate and the NVIDIA/OpenAI keys', () => {
    const c = readSkillSuggestConfig({ RESUME_REVIEW_AI_APPROVED_NOTICE: V, NVIDIA_API_KEY: KEY, OPENAI_API_KEY: KEY });
    expect(c.aiAvailable).toBe(false);
  });

  test('defaults and safe ranges', () => {
    const c = readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY });
    expect(c).toMatchObject({
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      aiTimeoutMs: 10000,
      aiMaxTokens: 1600,
      maxAiChars: 8000,
      perHour: 20,
      perDay: 60,
      aiPerHour: 5,
      aiPerDay: 15,
      extract: { extractTimeoutMs: 8000, extractMaxWorkers: 2, extractMaxRssMb: 512 },
    });
    const bad = readSkillSuggestConfig({
      DEEPSEEK_API_KEY: KEY,
      DEEPSEEK_API_BASE_URL: 'http://insecure.example.com',
      SKILL_SUGGEST_MODEL: 'bad model;',
      SKILL_SUGGEST_AI_TIMEOUT_MS: '999999',
      SKILL_SUGGEST_AI_PER_HOUR: '0',
    });
    expect(bad).toMatchObject({ baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', aiTimeoutMs: 10000, aiPerHour: 5 });
    const ok = readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY, SKILL_SUGGEST_AI_TIMEOUT_MS: '6000', SKILL_SUGGEST_AI_PER_DAY: '30' });
    expect(ok).toMatchObject({ aiTimeoutMs: 6000, aiPerDay: 30 });
  });

  test('the key never appears when the config is spread, serialised or described', () => {
    const c = readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY, SKILL_SUGGEST_AI_APPROVED_NOTICE: V });
    expect(skillSuggestApiKey(c)).toBe(KEY);
    expect(JSON.stringify(c)).not.toContain(KEY);
    expect(JSON.stringify({ ...c })).not.toContain(KEY);
    expect(JSON.stringify(describeSkillSuggestConfig(c))).not.toContain(KEY);
    expect(describeSkillSuggestConfig(c).keyPresent).toBe(true);
  });
});
