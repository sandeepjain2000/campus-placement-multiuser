import { createUsageMeter, USAGE_NOTE } from '@/lib/aiSearch/usageMeter';
import { PLATFORM_ERROR_CONTEXT } from '@/lib/platformErrorContext';

const H = (hour, min = 0) => Date.UTC(2026, 11, 11, hour, min, 0);

describe('usageMeter', () => {
  it('writes ONE metadata-only info summary when the hour rolls over, with the dedicated context', async () => {
    const writer = jest.fn(async () => null);
    const m = createUsageMeter({ writer });
    m.recordCall({ outcome: 'ok', latencyMs: 800, promptTokens: 1000, completionTokens: 150, estimatedCostUsd: 0.00048 }, H(10, 5));
    m.recordCall({ outcome: 'timeout', latencyMs: 8000 }, H(10, 40));
    m.recordRateLimited(H(10, 41));
    expect(writer).not.toHaveBeenCalled(); // same hour: nothing yet
    m.recordCall({ outcome: 'ok', latencyMs: 500, promptTokens: 900, completionTokens: 100, estimatedCostUsd: 0.0004 }, H(11, 1));
    expect(writer).toHaveBeenCalledTimes(1);
    const p = writer.mock.calls[0][0];
    expect(p.context).toBe(PLATFORM_ERROR_CONTEXT.AI_SEARCH_USAGE);
    expect(p.context).toBe('api_ai_search_usage');
    expect(p.severity).toBe('info');
    expect(p.details).toMatchObject({
      hour: '2026-12-11T10', calls: 2, outcomes: { ok: 1, timeout: 1 }, avgLatencyMs: 4400, maxLatencyMs: 8000,
      promptTokens: 1000, completionTokens: 150, rateLimited: 1, budgetBlocked: 0, instanceOnly: true, note: USAGE_NOTE,
    });
    expect(p.details.estimatedCostUsd).toBeCloseTo(0.00048, 6);
  });

  it('contains no query text, user, tenant or IP fields, and says it is not authoritative', async () => {
    const writer = jest.fn(async () => null);
    const m = createUsageMeter({ writer });
    m.recordCall({ outcome: 'ok', latencyMs: 1 }, H(1));
    m.flushNow();
    const p = writer.mock.calls[0][0];
    const text = JSON.stringify(p);
    for (const forbidden of ['query', 'text', 'userId', 'user_id', 'tenant', 'ip', 'email', 'prompt"']) {
      expect(Object.keys(p)).not.toContain(forbidden);
    }
    expect(p.userId).toBeUndefined();
    expect(p.tenantId).toBeUndefined();
    expect(p.ipAddress).toBeUndefined();
    expect(text).toMatch(/not complete platform-wide usage/);
  });

  it('writes nothing for an hour with no activity, and never throws when the writer fails', async () => {
    const writer = jest.fn(() => { throw new Error('db down'); });
    const m = createUsageMeter({ writer });
    m.flushNow();
    expect(writer).not.toHaveBeenCalled();
    m.recordCall({ outcome: 'ok' }, H(3));
    expect(() => m.recordCall({ outcome: 'ok' }, H(4))).not.toThrow();
    const rejecting = createUsageMeter({ writer: () => Promise.reject(new Error('x')) });
    rejecting.recordCall({ outcome: 'ok' }, H(3));
    expect(() => rejecting.recordCall({ outcome: 'ok' }, H(4))).not.toThrow();
  });

  it('tracks tokens per UTC day for the optional budget; no budget means never reached', () => {
    const m = createUsageMeter({ writer: async () => null });
    m.recordCall({ outcome: 'ok', promptTokens: 700, completionTokens: 100 }, H(9));
    expect(m.tokensToday(H(10))).toBe(800);
    expect(m.budgetReached(null, H(10))).toBe(false);
    expect(m.budgetReached(1000, H(10))).toBe(false);
    expect(m.budgetReached(800, H(10))).toBe(true);
    // next UTC day resets
    expect(m.tokensToday(Date.UTC(2026, 11, 12, 0, 1))).toBe(0);
  });

  it('counts budget blocks and includes them in the summary', () => {
    const writer = jest.fn(async () => null);
    const m = createUsageMeter({ writer });
    m.recordBudgetBlocked(H(5));
    m.flushNow();
    expect(writer.mock.calls[0][0].details.budgetBlocked).toBe(1);
    expect(writer.mock.calls[0][0].details.calls).toBe(0);
  });
});

describe('the new context is listed for the admin error-logs filter', () => {
  it('is part of PLATFORM_ERROR_CONTEXT values', () => {
    expect(Object.values(PLATFORM_ERROR_CONTEXT)).toContain('api_ai_search_usage');
  });
});