/** @jest-environment node */

import {
  answerHelpWithDeepSeek,
  isHelpChatAiConfigured,
  isHelpChatAnyAiConfigured,
  isHelpChatOpenAiFallbackConfigured,
  readHelpChatConfig,
  HELP_CHAT_DEFAULT_MODEL,
} from '@/lib/helpChatDeepseek';

const KEY = 'sk-test-0123456789abcdef';
const okResponse = (payload) => ({ ok: true, status: 200, json: async () => payload });

describe('readHelpChatConfig', () => {
  it('is off without a plausible DeepSeek key, or when the kill switch is set', () => {
    expect(readHelpChatConfig({}).disabledReason).toBe('no_key');
    expect(readHelpChatConfig({ DEEPSEEK_API_KEY: 'short' }).enabled).toBe(false);
    expect(readHelpChatConfig({ DEEPSEEK_API_KEY: KEY, HELP_CHAT_AI_ENABLED: 'off' }).disabledReason).toBe('switch_off');
    expect(isHelpChatAiConfigured({ DEEPSEEK_API_KEY: KEY })).toBe(true);
  });

  it('defaults to deepseek-flash on the official https base URL with a bounded timeout', () => {
    const c = readHelpChatConfig({ DEEPSEEK_API_KEY: KEY });
    expect(c).toMatchObject({
      model: HELP_CHAT_DEFAULT_MODEL,
      baseUrl: 'https://api.deepseek.com',
      timeoutMs: 15000,
      maxTokens: 1200,
      temperature: 0.1,
    });
    expect(HELP_CHAT_DEFAULT_MODEL).toBe('deepseek-flash');
  });

  it('accepts safe overrides and rejects unsafe ones', () => {
    const c = readHelpChatConfig({
      DEEPSEEK_API_KEY: KEY,
      HELP_CHAT_MODEL: 'deepseek-v4-pro',
      DEEPSEEK_API_BASE_URL: 'https://proxy.example.com/v1/',
      HELP_CHAT_TIMEOUT_MS: '9000',
    });
    expect(c).toMatchObject({ model: 'deepseek-v4-pro', baseUrl: 'https://proxy.example.com/v1', timeoutMs: 9000 });
    const bad = readHelpChatConfig({
      DEEPSEEK_API_KEY: KEY,
      HELP_CHAT_MODEL: 'bad model; drop',
      DEEPSEEK_API_BASE_URL: 'http://insecure.example.com',
      HELP_CHAT_TIMEOUT_MS: '999999',
    });
    expect(bad).toMatchObject({ model: 'deepseek-flash', baseUrl: 'https://api.deepseek.com', timeoutMs: 15000 });
  });

  it('DeepSeek step ignores NVIDIA/OpenAI keys; any-AI flag counts DeepSeek or the OpenAI fallback only', () => {
    expect(readHelpChatConfig({ NVIDIA_API_KEY: KEY, OPENAI_API_KEY: KEY }).enabled).toBe(false);
    expect(isHelpChatOpenAiFallbackConfigured({ OPENAI_API_KEY: KEY })).toBe(true);
    expect(isHelpChatAnyAiConfigured({ OPENAI_API_KEY: KEY })).toBe(true);
    expect(isHelpChatAnyAiConfigured({ DEEPSEEK_API_KEY: KEY })).toBe(true);
    expect(isHelpChatAnyAiConfigured({ NVIDIA_API_KEY: KEY })).toBe(false);
  });
});

describe('answerHelpWithDeepSeek', () => {
  const config = readHelpChatConfig({ DEEPSEEK_API_KEY: KEY });

  it('sends one non-streaming request: fixed prompt, thinking off, bounded tokens, timeout signal', async () => {
    const fetchImpl = jest.fn(async () =>
      okResponse({
        model: 'deepseek-flash',
        choices: [{ message: { content: '  1. Open Students.  ' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 9000, completion_tokens: 40, prompt_cache_hit_tokens: 8000 },
      }),
    );
    const r = await answerHelpWithDeepSeek({ system: 'SYS', user: 'DOCS\nQ', config, fetchImpl });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.deepseek.com/chat/completions');
    expect(init.headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(init.body);
    expect(body).toEqual({
      model: 'deepseek-flash',
      messages: [
        { role: 'system', content: 'SYS' },
        { role: 'user', content: 'DOCS\nQ' },
      ],
      thinking: { type: 'disabled' },
      temperature: 0.1,
      max_tokens: 1200,
      stream: false,
    });
    expect(body.response_format).toBeUndefined();
    expect(r).toMatchObject({
      ok: true,
      text: '1. Open Students.',
      model: 'deepseek-flash',
      truncated: false,
      usage: { promptTokens: 9000, completionTokens: 40, cacheHitTokens: 8000 },
    });
  });

  it('keeps a long answer cut at the token limit (flagged), as before', async () => {
    const fetchImpl = async () => okResponse({ choices: [{ message: { content: 'Partial steps' }, finish_reason: 'length' }] });
    const r = await answerHelpWithDeepSeek({ system: 's', user: 'u', config, fetchImpl });
    expect(r).toMatchObject({ ok: true, text: 'Partial steps', truncated: true, model: 'deepseek-flash' });
  });

  it('does not call the provider when disabled', async () => {
    const fetchImpl = jest.fn();
    const r = await answerHelpWithDeepSeek({ system: 's', user: 'u', config: readHelpChatConfig({}), fetchImpl });
    expect(r).toEqual({ ok: false, outcome: 'disabled', latencyMs: 0 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ['timeout', async () => { const e = new Error('t'); e.name = 'TimeoutError'; throw e; }],
    ['network', async () => { throw new Error('fetch failed'); }],
  ])('maps a thrown fetch to outcome %s, no retry', async (outcome, impl) => {
    const fetchImpl = jest.fn(impl);
    const r = await answerHelpWithDeepSeek({ system: 's', user: 'u', config, fetchImpl });
    expect(r).toMatchObject({ ok: false, outcome });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('really aborts a hanging request at the timeout', async () => {
    const fast = { ...config, timeoutMs: 50 };
    const fetchImpl = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason));
      });
    const r = await answerHelpWithDeepSeek({ system: 's', user: 'u', config: fast, fetchImpl });
    expect(r).toMatchObject({ ok: false, outcome: 'timeout' });
  });

  it('returns only fixed outcome codes, never provider bodies or the key', async () => {
    const echo = `error echo: QUESTION TEXT and ${KEY}`;
    const results = [
      await answerHelpWithDeepSeek({ system: 's', user: 'u', config, fetchImpl: async () => ({ ok: false, status: 429, text: async () => echo, json: async () => ({ error: echo }) }) }),
      await answerHelpWithDeepSeek({ system: 's', user: 'u', config, fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error(echo); } }) }),
      await answerHelpWithDeepSeek({ system: 's', user: 'u', config, fetchImpl: async () => okResponse({ choices: [{ message: { content: '   ' } }] }) }),
    ];
    expect(results.map((r) => r.outcome)).toEqual(['http_error', 'invalid', 'empty']);
    expect(results[0].status).toBe(429);
    for (const r of results) {
      const s = JSON.stringify(r);
      expect(s).not.toContain(KEY);
      expect(s).not.toContain('QUESTION TEXT');
    }
  });
});
