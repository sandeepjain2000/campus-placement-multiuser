/**
 * Shared DeepSeek JSON-mode transport (server only). Used by AI Resume Strength Review
 * (`resumeReview/deepseekReviewClient.js`) and Suggest Skills (`skillSuggest/aiSuggest.js`).
 *
 * Rules, the same for every caller:
 *  - the caller supplies a fixed system prompt and an already-minimised user message (no ids, no `user` field);
 *  - thinking off, JSON mode, temperature 0, bounded tokens, hard timeout, no retry, non-streaming;
 *  - the key is used only in the Authorization header and never returned or logged;
 *  - provider bodies and error messages are never returned, logged or thrown, only fixed outcome codes.
 * The reply is untrusted; each caller validates the parsed object itself.
 */

/**
 * @param {{ system: string, user: string,
 *           config: { apiKey: string, baseUrl: string, model: string, timeoutMs: number, maxTokens: number },
 *           fetchImpl?: typeof fetch }} input
 * @returns {Promise<{ ok: true, raw: object, usage: { promptTokens: number, completionTokens: number }, latencyMs: number }
 *   | { ok: false, outcome: 'timeout' | 'network' | 'http_error' | 'invalid' | 'empty', status?: number,
 *       usage: { promptTokens: number, completionTokens: number }, latencyMs: number }>}
 */
export async function deepseekJsonChat({ system, user, config, fetchImpl = globalThis.fetch }) {
  const started = Date.now();
  const noUsage = { promptTokens: 0, completionTokens: 0 };
  const elapsed = () => Date.now() - started;

  const body = {
    model: config.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    response_format: { type: 'json_object' },
    thinking: { type: 'disabled' },
    temperature: 0,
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
    return { ok: false, outcome, usage: noUsage, latencyMs: elapsed() };
  }

  if (!res || !res.ok) {
    return { ok: false, outcome: 'http_error', status: Number(res?.status) || 0, usage: noUsage, latencyMs: elapsed() };
  }

  let data;
  try {
    data = await res.json();
  } catch {
    return { ok: false, outcome: 'invalid', usage: noUsage, latencyMs: elapsed() };
  }

  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
  const usage = { promptTokens: num(data?.usage?.prompt_tokens), completionTokens: num(data?.usage?.completion_tokens) };
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;

  if (choice?.finish_reason === 'length') return { ok: false, outcome: 'invalid', usage, latencyMs: elapsed() };
  if (typeof content !== 'string' || content.trim() === '') return { ok: false, outcome: 'empty', usage, latencyMs: elapsed() };

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    return { ok: false, outcome: 'invalid', usage, latencyMs: elapsed() };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, outcome: 'invalid', usage, latencyMs: elapsed() };
  }
  return { ok: true, raw: parsed, usage, latencyMs: elapsed() };
}
