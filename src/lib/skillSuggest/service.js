/**
 * Suggest Skills (PH-SEC-02): keyword matching on PlacementHub's servers, plus optional AI-assisted suggestions from
 * DeepSeek after the student chose "Use AI" under the current notice. Server only.
 *
 * Order (each refusal returns before any file is read): input → notice (AI only) → per-student allowance → one run
 * per student at a time → read CV/profile → keyword matching → AI (own allowance, redaction, evidence check) → merge.
 * DeepSeek gives the broad coverage; the keyword list is the precise fallback. Posting skills and other students'
 * skills are deliberately not used as keyword terms (unreliable employer/student-entered text, feedback loops).
 * AI unavailable, refused by its allowance, slow or failing always falls back to the keyword result.
 *
 * Nothing here logs, stores or returns CV text, provider output or key details. Suggestions are not saved: the page
 * adds them to the skill tags and the student saves the profile as usual.
 */
import { query } from '@/lib/db';
import { acquireReviewLock, createReviewLimiter } from '@/lib/resumeReview/limits';
import { loadRedactionIdentifiers } from '@/lib/resumeReview/loadReviewContext';
import { redact } from '@/lib/resumeReview/redact';
import { suggestSkillsWithDeepSeek } from '@/lib/skillSuggest/aiSuggest';
import { getSkillSuggestEffectiveConfig } from '@/lib/skillSuggest/effectiveConfig';
import { SKILL_SUGGEST_MESSAGES as M, SKILL_SUGGEST_UNREADABLE_MESSAGES } from '@/lib/skillSuggest/notice';
import { loadStudentResumeSkillContext } from '@/lib/studentResumeSkillContext';
import { getSkillDictionary } from '@/lib/skillDictionary/store';
import { BUILT_IN_SKILL_DICTIONARY, skillKey, suggestSkillsFromResumeText } from '@/lib/suggestSkillsFromResume';

export const MAX_SUGGESTIONS = 12;
/** "Suggested for you" (AI only), beyond the skills found in the CV. */
export const MAX_RECOMMENDATIONS = 8;
export const MODES = Object.freeze(['keywords', 'ai']);

// ---- Per-student allowances (independent of CV review): all requests, and AI requests ----
const limiters = { all: null, ai: null };
function limiterFor(kind, hourlyLimit, dailyLimit) {
  const cur = limiters[kind];
  if (!cur || cur.hourlyLimit !== hourlyLimit || cur.dailyLimit !== dailyLimit) {
    limiters[kind] = createReviewLimiter({ hourlyLimit, dailyLimit });
  }
  return limiters[kind];
}
export function __resetSkillSuggestLimitsForTests() {
  limiters.all = null;
  limiters.ai = null;
}

const LOCK_KEY = 'suggest-skills';

const refuse = (status, code, extra = {}) => ({ status, body: { ok: false, failure: { code, message: M[code] || M.server_error }, ...extra } });

/** Legacy clients send `{}`: that means keyword matching only (never AI). */
export function parseMode(body) {
  if (body == null || typeof body !== 'object' || Array.isArray(body)) return null;
  if (body.mode == null) return 'keywords';
  return MODES.includes(body.mode) ? body.mode : null;
}

/** Lists in priority order; one entry per skill (aliases count as the same skill); never one the student has. */
export function mergeSuggestions(existing, ...lists) {
  return mergeSuggestionsWith(BUILT_IN_SKILL_DICTIONARY, existing, ...lists);
}

/** `mergeSuggestions` with a given skill dictionary (the one in use for this request). */
export function mergeSuggestionsWith(dictionary, existing, ...lists) {
  const have = new Set((existing || []).map((s) => skillKey(s, dictionary)));
  const out = [];
  for (const list of lists) {
    for (const skill of list || []) {
      const name = String(skill || '').trim();
      const key = skillKey(name, dictionary);
      if (!name || have.has(key)) continue;
      have.add(key);
      out.push(name);
      if (out.length >= MAX_SUGGESTIONS) return out;
    }
  }
  return out;
}

/**
 * @param {{ studentId: string, userId: string, body: unknown,
 *           deps?: { config?: object, q?: typeof query, extract?: Function, fetchImpl?: typeof fetch,
 *                    loadContext?: Function, loadIdentifiers?: Function, loadDictionary?: Function, now?: number } }} input
 * @returns {Promise<{ status: number, body: object }>}
 */
export async function suggestSkillsForStudent({ studentId, userId, body, deps = {} }) {
  const config = deps.config || (await getSkillSuggestEffectiveConfig());
  const q = deps.q || query;
  const now = deps.now ?? Date.now();

  // 1. Input.
  const mode = parseMode(body);
  if (!mode) return refuse(400, 'invalid_input');
  const noticeVersion = typeof body?.noticeVersion === 'string' && body.noticeVersion.length <= 64 ? body.noticeVersion : null;

  // 2. Consent: AI needs the notice the student was shown to be the current one. Checked before anything is read.
  const wantsAi = mode === 'ai';
  const aiAllowed = wantsAi && config.aiAvailable;
  if (aiAllowed && noticeVersion !== config.noticeVersion) return refuse(409, 'notice_outdated');

  // 3. Per-student allowance for all suggestion requests (extraction work), then one run at a time.
  const all = limiterFor('all', config.perHour, config.perDay).check(`user:${userId}`, now);
  if (!all.allowed) return refuse(429, 'rate_limited', { retryAfterSec: all.retryAfterSec });
  const release = acquireReviewLock(userId, LOCK_KEY);
  if (!release) return refuse(409, 'in_progress');

  try {
    // 4. Read the default CV (or profile).
    const ctx = await (deps.loadContext || loadStudentResumeSkillContext)(studentId, {
      config: config.extract,
      q,
      extract: deps.extract,
    });

    const notes = [];
    let text = '';
    let source = null;
    if (ctx.cvText) {
      text = ctx.cvText;
      source = 'cv';
      if (ctx.cvExtract?.partialReason) notes.push(M.cv_partial);
    } else if (ctx.profileText) {
      text = ctx.profileText;
      source = 'profile';
      if (ctx.hasCv) {
        const why = SKILL_SUGGEST_UNREADABLE_MESSAGES[ctx.cvExtract?.reason] || SKILL_SUGGEST_UNREADABLE_MESSAGES.extract_failed;
        notes.push(`${M.used_profile_cv_unreadable} ${why}`);
      } else {
        notes.push(M.used_profile_no_cv);
      }
    }
    if (!text) {
      const why = ctx.hasCv ? SKILL_SUGGEST_UNREADABLE_MESSAGES[ctx.cvExtract?.reason] : null;
      return refuse(200, 'no_text', why ? { notes: [why] } : {});
    }

    // 5. Keyword matching (always; nothing leaves PlacementHub), with the dictionary in use now (SuperAdmin-managed
    //    copy or the built-in list; read through the 30 s settings cache, never failing).
    let dictionary = BUILT_IN_SKILL_DICTIONARY;
    try {
      dictionary = (await (deps.loadDictionary || getSkillDictionary)()) || BUILT_IN_SKILL_DICTIONARY;
    } catch {
      dictionary = BUILT_IN_SKILL_DICTIONARY;
    }
    const keyword = suggestSkillsFromResumeText(text, ctx.skills, MAX_SUGGESTIONS, dictionary);

    // 6. AI-assisted suggestions (only after consent, within the AI allowance).
    let aiSkills = [];
    let aiRecommendations = [];
    let aiUsed = false;
    if (wantsAi && !config.aiAvailable) {
      notes.push(M.ai_unavailable);
    } else if (aiAllowed) {
      const aiLimit = limiterFor('ai', config.aiPerHour, config.aiPerDay).check(`user:${userId}`, now);
      if (!aiLimit.allowed) {
        notes.push(M.ai_rate_limited);
      } else {
        const { identifiers } = await (deps.loadIdentifiers || loadRedactionIdentifiers)(studentId, q);
        const { redacted } = redact(text, identifiers);
        const ai = await suggestSkillsWithDeepSeek({
          redactedText: redacted,
          exclude: ctx.skills,
          config,
          fetchImpl: deps.fetchImpl,
          dictionary,
        });
        if (ai.ok) {
          aiSkills = ai.skills;
          aiRecommendations = Array.isArray(ai.recommendations) ? ai.recommendations : [];
          aiUsed = true;
        } else {
          notes.push(M.ai_failed);
          // Fixed outcome code, HTTP status and time only: no user, CV or provider data.
          console.warn(`[suggest-skills] AI failed: ${ai.outcome}${ai.status ? ` ${ai.status}` : ''} after ${ai.latencyMs} ms`);
        }
      }
    }

    // Keyword-only results are less complete than AI ones: say so whenever AI did not contribute.
    if (!aiUsed) notes.push(M.keywords_less_comprehensive);

    // 7. "Found in your CV": AI first when it ran (primary source), keyword results fill remaining places; one entry
    //    per skill (aliases count as one), never a skill the student already has, at most MAX_SUGGESTIONS.
    const suggestions = mergeSuggestionsWith(dictionary, ctx.skills, aiSkills, keyword);
    // 8. "Suggested for you" (AI only): never a skill already found or already on the profile.
    const taken = new Set([...ctx.skills, ...suggestions].map((s) => skillKey(s, dictionary)));
    const recommendations = aiRecommendations.filter((r) => !taken.has(skillKey(r.name, dictionary))).slice(0, MAX_RECOMMENDATIONS);
    if (!suggestions.length && !recommendations.length) return refuse(200, 'no_matches', { source, aiUsed, notes });

    const where = source === 'cv' ? 'your CV' : 'your profile';
    const how = aiUsed ? ' (AI)' : ' (extracted)';
    const found = `Found ${suggestions.length} skill${suggestions.length === 1 ? '' : 's'} in ${where}${how}`;
    const more = recommendations.length
      ? ` and ${recommendations.length} AI-recommended skill${recommendations.length === 1 ? '' : 's'}`
      : '';
    return {
      status: 200,
      body: {
        ok: true,
        // Options only: nothing is added until the student selects skills and clicks "Add selected".
        suggestions,
        recommendations,
        source,
        aiUsed,
        message: `${found}${more}. Add the ones that apply.`,
        notes: [...notes, M.review_before_saving],
      },
    };
  } finally {
    release();
  }
}
