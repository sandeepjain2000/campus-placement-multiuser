/**
 * DeepSeek client for Help Chat answers (`/api/help/ask`). Server only.
 *
 * Provider strategy: DeepSeek for real-time, user-facing AI; NVIDIA for scheduled/background work.
 * Help Chat order (see `generateHelpAnswer` in `src/lib/helpRag.js`):
 *   1. DeepSeek (this client)
 *   2. OpenAI, via the existing shared `fetchLlmChatCompletion` limited to its OpenAI entry (NVIDIA is not used
 *      by Help Chat; it stays in the shared chain for FAQ ranking, screen search and skill suggestions)
 *   3. the non-AI help-document excerpt
 *
 * Env names (all optional except the key):
 *   DEEPSEEK_API_KEY        secret, shared with AI search and CV review; absent or implausible => skip to OpenAI
 *   DEEPSEEK_API_BASE_URL   shared; default https://api.deepseek.com (https only)
 *   HELP_CHAT_MODEL         default deepseek-flash (DeepSeek-V4.1-Flash: 1M context, fast, low cost)
 *   HELP_CHAT_AI_ENABLED    kill switch for the DeepSeek step only; "false", "0", "off", "no" or "disabled"
 *   HELP_CHAT_TIMEOUT_MS    default 15000 (3000 to 30000); the OpenAI fallback has its own 10 s limit
 *
 * Safety rules enforced here:
 *  - only the fixed system prompt and the caller's user message are sent; no user id, email, session or tenant;
 *  - thinking mode is disabled (DeepSeek enables it by default; it adds latency and cost a help answer does not need);
 *  - bounded tokens, hard timeout, no retry, non-streaming (same response shape the widget already handles);
 *  - the API key is used only in the Authorization header and never appears in a returned value;
 *  - provider response bodies and error messages are never returned or logged (they could echo the question),
 *    only fixed outcome codes and the HTTP status.
 */

import { DEFAULT_BASE_URL, MIN_PLAUSIBLE_KEY_LENGTH, intInRange, safeBaseUrl, safeModel } from '@/lib/aiSearch/config';

export const HELP_CHAT_DEFAULT_MODEL = 'deepseek-flash';
export const HELP_CHAT_DEFAULT_TIMEOUT_MS = 15_000;
/** OpenAI fallback limit; with the DeepSeek limit, the worst case before the excerpt is about 25 s. */
export const HELP_CHAT_OPENAI_TIMEOUT_MS = 10_000;
/** Same answer budget Help Chat used before the provider change. */
export const HELP_CHAT_MAX_TOKENS = 1200;
export const HELP_CHAT_TEMPERATURE = 0.1;

const OFF_VALUES = new Set(['false', '0', 'off', 'no', 'disabled']);

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {{ enabled: boolean, disabledReason: null | 'switch_off' | 'no_key', apiKey: string, baseUrl: string,
 *   model: string, timeoutMs: number, maxTokens: number, temperature: number }}
 */
export function readHelpChatConfig(env = process.env) {
  const apiKey = String(env.DEEPSEEK_API_KEY ?? '').trim();
  const keyPlausible = apiKey.length >= MIN_PLAUSIBLE_KEY_LENGTH && !/\s/.test(apiKey);
  const switchOff = OFF_VALUES.has(String(env.HELP_CHAT_AI_ENABLED ?? '').trim().toLowerCase());

  let disabledReason = null;
  if (switchOff) disabledReason = 'switch_off';
  else if (!keyPlausible) disabledReason = 'no_key';

  const rawModel = String(env.HELP_CHAT_MODEL ?? '').trim();
  return {
    enabled: disabledReason === null,
    disabledReason,
    apiKey: keyPlausible ? apiKey : '',
    baseUrl: safeBaseUrl(env.DEEPSEEK_API_BASE_URL) || DEFAULT_BASE_URL,
    model: rawModel ? safeModel(rawModel) : HELP_CHAT_DEFAULT_MODEL,
    timeoutMs: intInRange(env.HELP_CHAT_TIMEOUT_MS, 3_000, 30_000, HELP_CHAT_DEFAULT_TIMEOUT_MS),
    maxTokens: HELP_CHAT_MAX_TOKENS,
    temperature: HELP_CHAT_TEMPERATURE,
  };
}

/** True when Help Chat will try DeepSeek (key present and kill switch not set). */
export function isHelpChatAiConfigured(env = process.env) {
  return readHelpChatConfig(env).enabled;
}

/** True when the OpenAI fallback has a key (same key the shared chain uses). */
export function isHelpChatOpenAiFallbackConfigured(env = process.env) {
  return Boolean(String(env.OPENAI_API_KEY ?? '').trim());
}

/** True when Help Chat can give an AI answer at all (DeepSeek or the OpenAI fallback). */
export function isHelpChatAnyAiConfigured(env = process.env) {
  return isHelpChatAiConfigured(env) || isHelpChatOpenAiFallbackConfigured(env);
}

/**
 * One non-streaming chat completion for a help answer.
 * @param {{ system: string, user: string, config: ReturnType<typeof readHelpChatConfig>, fetchImpl?: typeof fetch }} input
 * @returns {Promise<
 *   | { ok: true, text: string, model: string, truncated: boolean,
 *       usage: { promptTokens: number, completionTokens: number, cacheHitTokens: number }, latencyMs: number }
 *   | { ok: false, outcome: 'disabled' | 'timeout' | 'network' | 'http_error' | 'invalid' | 'empty', status?: number,
 *       latencyMs: number }>}
 */
export async function answerHelpWithDeepSeek({ system, user, config, fetchImpl = globalThis.fetch }) {
  const started = Date.now();
  const elapsed = () => Date.now() - started;
  if (!config?.enabled || !config.apiKey) return { ok: false, outcome: 'disabled', latencyMs: 0 };

  const body = {
    model: config.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    thinking: { type: 'disabled' },
    temperature: config.temperature,
    max_tokens: config.maxTokens,
    stream: false,
  };

  let res;
  try {
    res = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs),
      cache: 'no-store',
    });
  } catch (e) {
    const name = e?.name;
    const outcome = name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network';
    return { ok: false, outcome, latencyMs: elapsed() };
  }

  if (!res || !res.ok) {
    return { ok: false, outcome: 'http_error', status: Number(res?.status) || 0, latencyMs: elapsed() };
  }

  let data;
  try {
    data = await res.json();
  } catch {
    return { ok: false, outcome: 'invalid', latencyMs: elapsed() };
  }

  const choice = data?.choices?.[0];
  const text = typeof choice?.message?.content === 'string' ? choice.message.content.trim() : '';
  if (!text) return { ok: false, outcome: 'empty', latencyMs: elapsed() };

  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
  return {
    ok: true,
    text,
    model: typeof data?.model === 'string' && data.model ? data.model : config.model,
    // Same as before the change: a long answer cut at the token limit is still shown.
    truncated: choice?.finish_reason === 'length',
    usage: {
      promptTokens: num(data?.usage?.prompt_tokens),
      completionTokens: num(data?.usage?.completion_tokens),
      cacheHitTokens: num(data?.usage?.prompt_cache_hit_tokens),
    },
    latencyMs: elapsed(),
  };
}
