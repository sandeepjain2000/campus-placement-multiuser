/**
 * Pure SuperAdmin CV review helpers: input validation, status view, usage aggregation (task C2.4).
 */
const {
  buildResumeReviewAdminStatus,
  RESUME_REVIEW_REASON_TEXT,
  validateResumeReviewSettingsInput,
} = require('@/lib/resumeReview/adminSettings');
const { readResumeReviewConfig, resolveResumeReviewConfig, SETTINGS_RANGES } = require('@/lib/resumeReview/config');
const { RESUME_REVIEW_SETTINGS_RANGES } = require('@/lib/resumeReview/adminSettings');
const { aggregateUsageRows } = require('@/lib/resumeReview/usageSummary');
const { CV_REVIEW_NOTICE_VERSION } = require('@/lib/resumeReview/notice');

const VALID = { enabled: true, aiEnabled: true, localPerHour: 10, localPerDay: 30, aiPerHour: 5, aiPerDay: 15, aiDailyTokenBudget: null };

describe('validateResumeReviewSettingsInput', () => {
  test('accepts a full valid body and numeric strings from the form', () => {
    const r = validateResumeReviewSettingsInput({ ...VALID, localPerHour: '12', aiDailyTokenBudget: ' 250000 ' });
    expect(r).toEqual({ ok: true, value: { ...VALID, localPerHour: 12, aiDailyTokenBudget: 250000 } });
  });

  test('blank budget means no cap', () => {
    expect(validateResumeReviewSettingsInput({ ...VALID, aiDailyTokenBudget: '' }).value.aiDailyTokenBudget).toBeNull();
  });

  test('ranges match the config sanitiser so a saved value is never silently changed on read', () => {
    expect(RESUME_REVIEW_SETTINGS_RANGES).toEqual(SETTINGS_RANGES);
  });

  test.each([
    [null, 'body'],
    [[], 'body'],
    [{ ...VALID, aiEnabled: 1 }, 'aiEnabled'],
    [{ ...VALID, localPerHour: 0 }, 'localPerHour'],
    [{ ...VALID, localPerDay: 501 }, 'localPerDay'],
    [{ ...VALID, localPerHour: 20, localPerDay: 19 }, 'localPerDay'],
    [{ ...VALID, aiDailyTokenBudget: 100_000_001 }, 'aiDailyTokenBudget'],
    [{ ...VALID, aiDailyTokenBudget: 'lots' }, 'aiDailyTokenBudget'],
  ])('rejects %p (%s)', (body, field) => {
    const r = validateResumeReviewSettingsInput(body);
    expect(r.ok).toBe(false);
    expect(r.errors).toHaveProperty(field);
  });
});

describe('buildResumeReviewAdminStatus', () => {
  test('reasons carry fixed text; restriction flags only; no key', () => {
    const env = readResumeReviewConfig({ DEEPSEEK_API_KEY: 'sk-test-0123456789abcdef0123456789abcdef' });
    const status = buildResumeReviewAdminStatus(resolveResumeReviewConfig(env, { enabled: true }));
    expect(status.local.on).toBe(true);
    expect(status.ai.on).toBe(false);
    expect(status.ai.reasons).toEqual([
      { code: 'ai_admin_off', text: RESUME_REVIEW_REASON_TEXT.ai_admin_off },
      { code: 'ai_notice_not_approved', text: RESUME_REVIEW_REASON_TEXT.ai_notice_not_approved },
    ]);
    expect(status.restrictions.keyPresent).toBe(true);
    expect(status.restrictions.currentNoticeVersion).toBe(CV_REVIEW_NOTICE_VERSION);
    expect(JSON.stringify(status)).not.toContain('sk-test');
  });

  test('every reason code produced by the resolver has a text', () => {
    const env = readResumeReviewConfig({ RESUME_REVIEW_ENABLED: 'false', RESUME_REVIEW_AI_ENABLED: 'false' });
    const status = buildResumeReviewAdminStatus(resolveResumeReviewConfig(env, {}));
    for (const r of [...status.local.reasons, ...status.ai.reasons]) expect(r.text).not.toBe(r.code);
  });
});

describe('aggregateUsageRows', () => {
  test('sums counts, tokens, refusals and extraction failures; tracks hour span', () => {
    const rows = [
      { details: { hour: '2026-12-15T11', calls: 1, outcomes: { ok: 1 }, promptTokens: 10, completionTokens: 5, estimatedCostUsd: 0.1, rateLimited: 2, budgetBlocked: 1, events: { review_local: 3, cache_hit: 1, refused_in_progress: 1, unreadable_scanned: 2 } } },
      { details: JSON.stringify({ hour: '2026-12-15T09', calls: 2, outcomes: { ok: 1, timeout: 1 }, promptTokens: 20, completionTokens: 5, estimatedCostUsd: 0.2, events: { review_ai: 2, ai_busy: 1, unreadable_scanned: 1 } }) },
      { details: 'not json' },
      { details: null },
    ];
    const s = aggregateUsageRows(rows);
    expect(s).toEqual(
      expect.objectContaining({
        rows: 2,
        truncated: false,
        reviewsLocal: 3,
        reviewsAi: 2,
        reused: 1,
        aiRequests: 3,
        promptTokens: 30,
        completionTokens: 10,
        estimatedCostUsd: 0.3,
        providerFailures: 1,
        firstHour: '2026-12-15T09',
        lastHour: '2026-12-15T11',
      }),
    );
    expect(s.refusals).toEqual({ rateLimited: 2, budget: 1, inProgress: 1, aiBusy: 1, aiInvalidOutput: 0 });
    expect(s.extractionFailures).toEqual({ scanned: 3 });
  });

  test('negative or non-numeric values count as zero; truncation flagged at the cap', () => {
    const s = aggregateUsageRows([{ details: { calls: -5, promptTokens: 'x' } }, { details: { calls: 1 } }], { maxRows: 2 });
    expect(s.aiRequests).toBe(1);
    expect(s.promptTokens).toBe(0);
    expect(s.truncated).toBe(true);
    expect(aggregateUsageRows(undefined).rows).toBe(0);
  });
});
