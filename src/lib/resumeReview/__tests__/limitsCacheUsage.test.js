const {
  __internals,
  __resetReviewLimitsForTests,
  acquireAiSlot,
  acquireReviewLock,
  allowanceFor,
  checkReviewLimits,
  createReviewLimiter,
} = require('../limits');
const { createUsageMeter } = require('../../aiSearch/usageMeter');
const { PLATFORM_ERROR_CONTEXT } = require('../../platformErrorContext');
const { getResumeReviewMeter, recordReviewEvent } = require('../usage');

const H = 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 15, 10, 0, 0);

afterEach(() => {
  __resetReviewLimitsForTests();
});

describe('review limits (D12)', () => {
  test('5 per hour, then refused with a retry time', () => {
    const l = createReviewLimiter({ hourlyLimit: 5, dailyLimit: 15 });
    for (let i = 0; i < 5; i += 1) expect(l.check('u', T0 + i).allowed).toBe(true);
    const r = l.check('u', T0 + 10);
    expect(r).toMatchObject({ allowed: false, window: 'hour' });
    expect(r.retryAfterSec).toBeGreaterThan(3500);
    expect(l.check('u', T0 + H + 1).allowed).toBe(true);
  });

  test('15 per day across hours; a daily refusal does not use an hourly slot', () => {
    const l = createReviewLimiter({ hourlyLimit: 5, dailyLimit: 15 });
    let t = T0;
    for (let h = 0; h < 3; h += 1) {
      for (let i = 0; i < 5; i += 1) expect(l.check('u', t + i).allowed).toBe(true);
      t += H + 10;
    }
    expect(l.check('u', t)).toMatchObject({ allowed: false, window: 'day' });
    expect(l.check('u', t + 1)).toMatchObject({ allowed: false, window: 'day' });
    expect(l.check('u', T0 + 24 * H + 100).allowed).toBe(true);
  });

  test('students are counted separately', () => {
    const l = createReviewLimiter({ hourlyLimit: 1, dailyLimit: 1 });
    expect(l.check('a', T0).allowed).toBe(true);
    expect(l.check('b', T0).allowed).toBe(true);
    expect(l.check('a', T0 + 1).allowed).toBe(false);
  });

  test('shared limiter follows configured values', () => {
    expect(checkReviewLimits('u1', { hourlyLimit: 1, dailyLimit: 5 }, T0).allowed).toBe(true);
    expect(checkReviewLimits('u1', { hourlyLimit: 1, dailyLimit: 5 }, T0 + 1).allowed).toBe(false);
    expect(checkReviewLimits('u1', { hourlyLimit: 2, dailyLimit: 5 }, T0 + 2).allowed).toBe(true); // rebuilt on change
  });

  test('keys are bounded', () => {
    const l = createReviewLimiter({ hourlyLimit: 5, dailyLimit: 15, maxKeys: 10 });
    for (let i = 0; i < 50; i += 1) l.check(`u${i}`, T0 + i);
    expect(l.size()).toBeLessThanOrEqual(10);
  });
});

describe('locks and AI concurrency', () => {
  test('one review per student and CV at a time', () => {
    const release = acquireReviewLock('u', 'cv1');
    expect(release).toEqual(expect.any(Function));
    expect(acquireReviewLock('u', 'cv1')).toBeNull();
    expect(acquireReviewLock('u', 'cv2')).toEqual(expect.any(Function));
    release();
    release(); // second call is harmless
    expect(acquireReviewLock('u', 'cv1')).toEqual(expect.any(Function));
  });

  test('AI slots are capped and released once', () => {
    const a = acquireAiSlot(2);
    const b = acquireAiSlot(2);
    expect(acquireAiSlot(2)).toBeNull();
    a();
    a();
    expect(__internals.activeAi()).toBe(1);
    expect(acquireAiSlot(2)).toEqual(expect.any(Function));
    b();
  });
});

describe('separate local and AI allowances (Stage C, N3.1)', () => {
  test('using up the local allowance leaves the AI allowance untouched, and the other way round', () => {
    const lim = { hourlyLimit: 1, dailyLimit: 5 };
    expect(checkReviewLimits('u1', lim, T0, 'local').allowed).toBe(true);
    expect(checkReviewLimits('u1', lim, T0 + 1, 'local').allowed).toBe(false);
    expect(checkReviewLimits('u1', lim, T0 + 2, 'ai').allowed).toBe(true);
    expect(checkReviewLimits('u1', lim, T0 + 3, 'ai').allowed).toBe(false);
  });

  test('the default kind is local; an unknown kind is a programming error', () => {
    const lim = { hourlyLimit: 1, dailyLimit: 1 };
    expect(checkReviewLimits('u2', lim, T0).allowed).toBe(true);
    expect(checkReviewLimits('u2', lim, T0 + 1, 'local').allowed).toBe(false);
    expect(() => checkReviewLimits('u2', lim, T0, 'other')).toThrow();
  });

  test('allowanceFor maps the effective config', () => {
    const config = { hourlyLimit: 10, dailyLimit: 30, aiPerHour: 5, aiPerDay: 15 };
    expect(allowanceFor(config, 'local')).toEqual({ hourlyLimit: 10, dailyLimit: 30 });
    expect(allowanceFor(config, 'ai')).toEqual({ hourlyLimit: 5, dailyLimit: 15 });
  });
});

describe('usage meter (B3)', () => {
  test('defaults are unchanged for AI search: same context, same message, no events field', () => {
    const writer = jest.fn();
    const m = createUsageMeter({ writer });
    m.recordCall({ outcome: 'ok', latencyMs: 10, promptTokens: 5, completionTokens: 5, estimatedCostUsd: 0.001 }, T0);
    m.flushNow();
    const payload = writer.mock.calls[0][0];
    expect(payload.context).toBe(PLATFORM_ERROR_CONTEXT.AI_SEARCH_USAGE);
    expect(payload.error).toBe('AI search hourly usage summary (metadata only)');
    expect(payload.details.events).toBeUndefined();
  });

  test('the CV review meter uses its own context and records events (metadata only)', () => {
    const writer = jest.fn();
    const m = createUsageMeter({ writer, context: PLATFORM_ERROR_CONTEXT.RESUME_REVIEW_USAGE, summaryError: 'CV review hourly usage summary (metadata only)' });
    m.recordEvent('cache_hit', T0);
    m.recordEvent('cache_hit', T0);
    m.recordEvent('bad name!<script>', T0);
    m.flushNow();
    const payload = writer.mock.calls[0][0];
    expect(payload.context).toBe('api_resume_review_usage');
    expect(payload.details.events).toEqual({ cache_hit: 2, badnamescript: 1 });
  });

  test('recordReviewEvent only accepts known event names', () => {
    const meter = getResumeReviewMeter();
    meter.reset();
    recordReviewEvent('review_local');
    recordReviewEvent('Aarav Synthetic CV text');
    expect(meter.snapshot().events).toEqual({ review_local: 1 });
    meter.reset();
  });
});
