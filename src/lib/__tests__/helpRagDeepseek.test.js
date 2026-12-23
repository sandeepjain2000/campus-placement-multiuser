/** @jest-environment node */

// helpKnowledgeExport uses import.meta (not loadable in this jest setup); the formatter is stubbed.
jest.mock('@/lib/helpKnowledgeExport', () => ({
  AI_HELP_SOURCES: new Set(['help', 'markdown']),
  buildFullAiCorpus: () => [],
  formatCorpusForPrompt: (chunks) => (chunks || []).map((c) => `## ${c.itemTitle}\n${c.content}`).join('\n\n'),
}));
jest.mock('@/lib/db', () => ({ query: jest.fn() }));
jest.mock('@/lib/helpKnowledgeBuild', () => ({ scoreChunksByKeywords: () => [] }));
// The shared chain is only allowed as the OpenAI fallback; each test sets what it returns.
jest.mock('@/lib/llmChatConfig', () => ({ fetchLlmChatCompletion: jest.fn() }));

import { generateHelpAnswer } from '@/lib/helpRag';
import { fetchLlmChatCompletion } from '@/lib/llmChatConfig';

const DS_KEY = 'sk-test-0123456789abcdef';
const OA_KEY = 'sk-openai-0123456789abc';
const bothKeys = { DEEPSEEK_API_KEY: DS_KEY, OPENAI_API_KEY: OA_KEY, NVIDIA_API_KEY: 'nvapi-not-for-help-chat-1' };
const corpus = [
  { itemTitle: 'Adding students', sectionTitle: 'College', content: 'Go to Students, then Add student.' },
  { itemTitle: 'Uploading CSV', sectionTitle: 'College', content: 'Use Students → Import CSV.' },
];
const retrieved = [corpus[1]];
const EXCERPT = { answer: 'Use Students → Import CSV.', model: 'excerpt_fallback' };

const deepseekReply = (content) => async () => ({
  ok: true,
  status: 200,
  json: async () => ({ model: 'deepseek-flash', choices: [{ message: { content }, finish_reason: 'stop' }] }),
});
const deepseekDown = async () => ({ ok: false, status: 503, json: async () => ({}) });
const openAiOk = (content) => ({
  ok: true,
  status: 200,
  provider: 'openai',
  label: 'OpenAI',
  data: { model: 'gpt-4o-mini-2024-07-18', choices: [{ message: { content } }] },
});

beforeEach(() => {
  fetchLlmChatCompletion.mockReset();
});

describe('generateHelpAnswer: 1. DeepSeek  2. OpenAI  3. excerpt (no NVIDIA)', () => {
  it('1. answers with DeepSeek, grounded in the full library, question last; OpenAI not called', async () => {
    const fetchImpl = jest.fn(deepseekReply('1. Open Students.\n2. Choose Import CSV.'));
    const r = await generateHelpAnswer('How do I upload a CSV?', retrieved, corpus, { env: bothKeys, fetchImpl });

    expect(r).toEqual({ answer: '1. Open Students.\n2. Choose Import CSV.', model: 'deepseek-flash' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.deepseek.com/chat/completions');
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.thinking).toEqual({ type: 'disabled' });
    const [sys, user] = body.messages;
    expect(sys.content).toMatch(/Answer ONLY from COMPLETE DOCUMENTATION/);
    expect(user.content.startsWith('COMPLETE DOCUMENTATION (docs/help — 2 articles):')).toBe(true);
    expect(user.content.indexOf('Go to Students')).toBeLessThan(user.content.indexOf('USER QUESTION:'));
    expect(user.content.trim().endsWith('How do I upload a CSV?')).toBe(true);
    expect(fetchLlmChatCompletion).not.toHaveBeenCalled();
  });

  it('2. falls back to OpenAI only (NVIDIA excluded), same prompt, bounded tokens and a timeout', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = jest.fn(deepseekDown);
    fetchLlmChatCompletion.mockResolvedValue(openAiOk('Use Students → Import CSV, then upload.'));
    const r = await generateHelpAnswer('SECRET QUESTION TEXT', retrieved, corpus, { env: bothKeys, fetchImpl });

    expect(r).toEqual({ answer: 'Use Students → Import CSV, then upload.', model: 'gpt-4o-mini-2024-07-18' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchLlmChatCompletion).toHaveBeenCalledTimes(1);
    const opts = fetchLlmChatCompletion.mock.calls[0][0];
    expect(opts).toMatchObject({ providers: ['openai'], timeoutMs: 10000, max_tokens: 1200, temperature: 0.1 });
    const dsBody = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(opts.messages).toEqual(dsBody.messages);
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).toContain('http_error');
    expect(logged).not.toContain('SECRET QUESTION TEXT');
    expect(logged).not.toContain(DS_KEY);
    spy.mockRestore();
  });

  it('2. goes straight to OpenAI when DeepSeek has no key (or is switched off)', async () => {
    const fetchImpl = jest.fn();
    fetchLlmChatCompletion.mockResolvedValue(openAiOk('OpenAI answer'));
    for (const env of [{ OPENAI_API_KEY: OA_KEY }, { ...bothKeys, HELP_CHAT_AI_ENABLED: 'off' }]) {
      const r = await generateHelpAnswer('How?', retrieved, corpus, { env, fetchImpl });
      expect(r.answer).toBe('OpenAI answer');
    }
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(fetchLlmChatCompletion).toHaveBeenCalledTimes(2);
    expect(fetchLlmChatCompletion.mock.calls.every(([o]) => o.providers.length === 1 && o.providers[0] === 'openai')).toBe(true);
  });

  it('3. shows the excerpt when DeepSeek and OpenAI both fail or return nothing', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = jest.fn(deepseekDown);
    for (const oa of [
      { ok: false, status: 429, error: 'OpenAI failed (429). All keys exhausted.' },
      { ok: false, error: 'The operation was aborted due to timeout' },
      openAiOk('   '),
    ]) {
      fetchLlmChatCompletion.mockResolvedValueOnce(oa);
      expect(await generateHelpAnswer('How?', retrieved, corpus, { env: bothKeys, fetchImpl })).toEqual(EXCERPT);
    }
    spy.mockRestore();
  });

  it('3. shows the excerpt with no provider call when neither DeepSeek nor OpenAI is configured (NVIDIA alone is not used)', async () => {
    const fetchImpl = jest.fn();
    const r = await generateHelpAnswer('How?', retrieved, corpus, { env: { NVIDIA_API_KEY: 'nvapi-not-for-help-chat-1' }, fetchImpl });
    expect(r).toEqual(EXCERPT);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(fetchLlmChatCompletion).not.toHaveBeenCalled();
  });

  it('keeps the empty-library message unchanged', async () => {
    const fetchImpl = jest.fn();
    const r = await generateHelpAnswer('How?', [], [], { env: bothKeys, fetchImpl });
    expect(r.answer).toMatch(/^Help library is empty/);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(fetchLlmChatCompletion).not.toHaveBeenCalled();
  });
});
