/** @jest-environment node */

/**
 * Shared NVIDIA → OpenAI chain (FAQ ranking, screen search, skill suggestions, and Help Chat's OpenAI fallback).
 * The optional `providers` / `timeoutMs` settings must leave every existing caller unchanged.
 */
const ENV_KEYS = ['NVIDIA_API_KEY', 'NVIDIA_API_KEY_2', 'NVIDIA_KEY_FILE', 'NVIDIA_KEYS_DIR', 'NVIDIA_API_BASE_URL',
  'NVIDIA_CHAT_MODEL', 'OPENAI_HELP_MODEL', 'OPENAI_API_KEY'];
const saved = {};

beforeEach(() => {
  for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
  process.env.NVIDIA_API_KEY = 'nvapi-test-111111111';
  process.env.NVIDIA_API_KEY_2 = 'nvapi-test-222222222';
  process.env.OPENAI_API_KEY = 'sk-openai-test-3333333';
});
afterEach(() => {
  for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  jest.restoreAllMocks();
});

const ok = (model) => ({ ok: true, status: 200, json: async () => ({ model, choices: [{ message: { content: 'x' } }] }) });
const fail = (status) => ({ ok: false, status, text: async () => 'err' });
const silence = () => jest.spyOn(console, 'warn').mockImplementation(() => {});

describe('fetchLlmChatCompletion', () => {
  it('default (no new options): NVIDIA keys first, then OpenAI, no timeout signal — unchanged', async () => {
    silence();
    const { fetchLlmChatCompletion } = require('@/lib/llmChatConfig');
    const fetchMock = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(fail(429))
      .mockResolvedValueOnce(fail(500))
      .mockResolvedValueOnce(ok('gpt-4o-mini'));
    const r = await fetchLlmChatCompletion({ messages: [{ role: 'user', content: 'q' }] });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'https://integrate.api.nvidia.com/v1/chat/completions',
      'https://integrate.api.nvidia.com/v1/chat/completions',
      'https://api.openai.com/v1/chat/completions',
    ]);
    expect(fetchMock.mock.calls.every(([, init]) => init.signal === undefined)).toBe(true);
    expect(r).toMatchObject({ ok: true, provider: 'openai', keysTried: 3 });
  });

  it("providers: ['openai'] skips NVIDIA entirely and uses the existing OpenAI model default", async () => {
    const { fetchLlmChatCompletion } = require('@/lib/llmChatConfig');
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(ok('gpt-4o-mini'));
    const r = await fetchLlmChatCompletion({ messages: [{ role: 'user', content: 'q' }], providers: ['openai'] });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(init.headers.Authorization).toBe('Bearer sk-openai-test-3333333');
    expect(JSON.parse(init.body).model).toBe('gpt-4o-mini');
    expect(r).toMatchObject({ ok: true, provider: 'openai', keysTried: 1 });
  });

  it("providers: ['openai'] with no OpenAI key does not fall back to NVIDIA", async () => {
    delete process.env.OPENAI_API_KEY;
    const { fetchLlmChatCompletion } = require('@/lib/llmChatConfig');
    const fetchMock = jest.spyOn(globalThis, 'fetch');
    const r = await fetchLlmChatCompletion({ messages: [{ role: 'user', content: 'q' }], providers: ['openai'] });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(r.ok).toBe(false);
  });

  it('timeoutMs adds an abort signal and a timed-out attempt is a failure, not a hang', async () => {
    silence();
    const { fetchLlmChatCompletion } = require('@/lib/llmChatConfig');
    jest.spyOn(globalThis, 'fetch').mockImplementation(
      (_url, init) => new Promise((_res, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))),
    );
    const started = Date.now();
    const r = await fetchLlmChatCompletion({ messages: [{ role: 'user', content: 'q' }], providers: ['openai'], timeoutMs: 50 });
    expect(r.ok).toBe(false);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
