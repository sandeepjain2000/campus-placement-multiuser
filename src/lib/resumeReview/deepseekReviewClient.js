/**
 * DeepSeek transport for the CV review (design §7). Server only.
 *
 * Separate from `src/lib/deepseekClient.js` (AI search), which is not changed. The request itself is made by
 * the shared `deepseekJsonChat` (also used by Suggest Skills), with the same rules:
 *  - the ONLY user content sent is the already-redacted CV text, JSON-encoded in the user message;
 *  - no user id, email, name, tenant, CV id or profile data; no `user` field;
 *  - thinking off, JSON mode, temperature 0, bounded tokens, hard timeout, no retry;
 *  - the key is used only in the Authorization header and never returned or logged;
 *  - provider bodies and error messages are never returned, logged or thrown, only fixed outcomes.
 * The reply is untrusted; the caller validates it with `validateAiReview`.
 */
import { deepseekJsonChat } from '@/lib/deepseekJsonChat';
import { buildReviewPrompt } from '@/lib/resumeReview/aiPrompt';

/**
 * @param {{ cvText: string, audience: 'student' | 'alumni', config: { apiKey: string, baseUrl: string, model: string,
 *           aiTimeoutMs: number, aiMaxTokens: number }, fetchImpl?: typeof fetch }} input
 * @returns {Promise<{ ok: true, raw: object, usage: { promptTokens: number, completionTokens: number }, latencyMs: number }
 *   | { ok: false, outcome: 'timeout' | 'network' | 'http_error' | 'invalid' | 'empty', status?: number,
 *       usage: { promptTokens: number, completionTokens: number }, latencyMs: number }>}
 */
export async function reviewWithDeepSeek({ cvText, audience, config, fetchImpl = globalThis.fetch }) {
  return deepseekJsonChat({
    system: buildReviewPrompt({ audience: audience === 'alumni' ? 'alumni' : 'student' }),
    user: JSON.stringify({ cv: String(cvText ?? '') }),
    config: {
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      model: config.model,
      timeoutMs: config.aiTimeoutMs,
      maxTokens: config.aiMaxTokens,
    },
    fetchImpl,
  });
}
