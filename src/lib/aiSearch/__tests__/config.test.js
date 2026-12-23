import { describeAiSearchConfig, estimateCostUsd, readAiSearchConfig } from '@/lib/aiSearch/config';

const KEY = 'test-key-0123456789abcdef';

describe('readAiSearchConfig', () => {
  it('defaults: 10 calls per minute, official base URL, flash model, no budget, 8 second timeout', () => {
    const c = readAiSearchConfig({ DEEPSEEK_API_KEY: KEY });
    expect(c).toMatchObject({
      enabled: true, disabledReason: null, baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash',
      rateLimitPerMin: 10, dailyTokenBudget: null, timeoutMs: 8000, maxTokens: 400, priceInPerM: 0.3, priceOutPerM: 1.2,
    });
    expect(c.apiKey).toBe(KEY);
  });

  it('is off, with a reason, when the key is missing, empty, whitespace, a placeholder or has spaces', () => {
    for (const bad of [undefined, '', '   ', 'x', 'short', 'has space inside key']) {
      const c = readAiSearchConfig({ DEEPSEEK_API_KEY: bad });
      expect(c.enabled).toBe(false);
      expect(c.disabledReason).toBe('no_key');
      expect(c.apiKey).toBe('');
    }
  });

  it('the kill switch wins even when a key exists', () => {
    for (const off of ['false', 'FALSE', '0', 'off', 'No', 'disabled']) {
      const c = readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, AI_SEARCH_ENABLED: off });
      expect(c).toMatchObject({ enabled: false, disabledReason: 'switch_off' });
    }
    expect(readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, AI_SEARCH_ENABLED: 'true' }).enabled).toBe(true);
  });

  it('rate limit is configurable and bad values fall back to 10', () => {
    expect(readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, AI_SEARCH_RATE_LIMIT_PER_MIN: '25' }).rateLimitPerMin).toBe(25);
    for (const bad of ['0', '-3', '1.5', 'abc', '601', '']) {
      expect(readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, AI_SEARCH_RATE_LIMIT_PER_MIN: bad }).rateLimitPerMin).toBe(10);
    }
  });

  it('daily token budget is optional; invalid values mean no cap, never a zero cap', () => {
    expect(readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, AI_SEARCH_DAILY_TOKEN_BUDGET: '50000' }).dailyTokenBudget).toBe(50000);
    for (const bad of ['0', '-1', 'x', '']) expect(readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, AI_SEARCH_DAILY_TOKEN_BUDGET: bad }).dailyTokenBudget).toBeNull();
  });

  it('only https base URLs without credentials are accepted; trailing slashes are removed', () => {
    expect(readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, DEEPSEEK_API_BASE_URL: 'https://proxy.example.test/v1/' }).baseUrl).toBe('https://proxy.example.test/v1');
    for (const bad of ['http://api.deepseek.com', 'ftp://x.test', 'https://user:pw@evil.test', 'not a url', '//x.test']) {
      expect(readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, DEEPSEEK_API_BASE_URL: bad }).baseUrl).toBe('https://api.deepseek.com');
    }
  });

  it('model names are plain tokens; anything odd falls back to the default', () => {
    expect(readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, DEEPSEEK_SEARCH_MODEL: 'deepseek-v4-pro' }).model).toBe('deepseek-v4-pro');
    expect(readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, DEEPSEEK_SEARCH_MODEL: 'bad model; drop' }).model).toBe('deepseek-flash');
  });

  it('prices accept zero and reject negatives', () => {
    const c = readAiSearchConfig({ DEEPSEEK_API_KEY: KEY, AI_SEARCH_PRICE_IN_PER_M: '0', AI_SEARCH_PRICE_OUT_PER_M: '-4' });
    expect(c.priceInPerM).toBe(0);
    expect(c.priceOutPerM).toBe(1.2);
  });
});

describe('describeAiSearchConfig never exposes the key', () => {
  it('omits the key and reports only whether one exists', () => {
    const d = describeAiSearchConfig(readAiSearchConfig({ DEEPSEEK_API_KEY: KEY }));
    expect(JSON.stringify(d)).not.toContain(KEY);
    expect(d).not.toHaveProperty('apiKey');
    expect(d.keyPresent).toBe(true);
    expect(describeAiSearchConfig(readAiSearchConfig({})).keyPresent).toBe(false);
  });
});

describe('estimateCostUsd', () => {
  it('uses the configured per-million prices', () => {
    const c = readAiSearchConfig({ DEEPSEEK_API_KEY: KEY });
    expect(estimateCostUsd(c, 1000, 150)).toBeCloseTo(0.0003 + 0.00018, 8);
    expect(estimateCostUsd(c, -5, -5)).toBe(0);
  });
});