/**
 * Should an explicit submit call DeepSeek, or is the local interpreter enough?
 *
 * Local interpretation (searchSpec.js) already handles explicit supported criteria: pay amounts,
 * date windows, work and drive modes, "can apply now", keywords and the page's own type word.
 * DeepSeek is for what local rules cannot account for, so a constraint word alone never triggers a
 * call, and length alone never does either. A query goes to DeepSeek when, after removing what the
 * local interpreter consumes, it still carries one of these signals:
 *
 *  1. linking or relative wording ("who knows react", "something with figma", "using ...")
 *  2. a place phrase ("in bangalore") that local rules do not interpret
 *  3. an experience phrase ("3 years", "experience")
 *  4. a generic category noun that describes a kind of work rather than a title
 *     ("cloud roles", "visual analytics tool", "cyber security contest")
 *  5. a short unmatched abbreviation (at most 3 letters) that appears in no title, company or skill on
 *     the page ("ml") and may need expanding
 *
 * These rules are an initial technical approach tuned against the labelled golden queries (which are
 * hand-written), not a fixed product rule. They err towards the local path; a wrong "local" decision
 * only costs a less helpful keyword result, and a wrong "ai" costs about $0.0005.
 */

import { getPageAdapter } from '@/lib/aiSearch/pageAdapters';
import {
  CUE_TOKENS,
  STOPWORDS,
  cleanQueryText,
  extractLocalConstraints,
  isNumericLikeToken,
  normalizeText,
  stemToken,
  tokenMatches,
  tokenizeField,
} from '@/lib/aiSearch/localQuery';

const LINKING_WORDS = new Set([
  'who', 'whom', 'whose', 'which', 'using', 'uses', 'knows', 'know', 'something', 'someone', 'anything',
  'anyone', 'similar', 'like', 'about', 'around',
]);
const CATEGORY_NOUNS = new Set([
  'role', 'roles', 'position', 'positions', 'tool', 'tools', 'contest', 'contests', 'field', 'domain', 'area', 'kind', 'type',
]);
const MONTHS = new Set([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
]);
const PAGE_WORDS = {
  internship: ['internship'],
  drives: ['drive', 'placement'],
  project: ['project'],
  hackathon: ['hackathon'],
  job: [],
};

/** Remove phrases the local interpreter already consumes so they cannot raise a signal. */
function withoutConsumedPhrases(norm, local) {
  let t = ` ${norm} `;
  if (local.eligibleOnly) {
    t = t.replace(/\b(i am eligible|eligible for me|eligible to apply|that i can apply|i can apply|can i apply|eligible)\b( to| for)?/g, ' ');
  }
  if (local.date) {
    t = t
      .replace(/\b(?:in|within|next|in the next)\s+\d{1,3}\s+days?\b/g, ' ')
      .replace(/\b(?:in|during|by|before|of)\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\b/g, ' ')
      .replace(/\b(this|next)\s+(month|week)\b/g, ' ');
  }
  return t.replace(/\s+/g, ' ').trim();
}

/**
 * @param {{ text: string, page: string, items?: object[] }} input
 * @returns {{ route: 'local' | 'ai', reasons: string[] }}
 */
export function decideSearchRoute({ text, page, items = [] }) {
  const cleaned = cleanQueryText(text);
  if (cleaned.length < 3) return { route: 'local', reasons: [] };
  const norm = normalizeText(cleaned);
  const local = extractLocalConstraints(cleaned);
  const rest = withoutConsumedPhrases(norm, local);
  const words = rest.split(' ').filter(Boolean);
  const reasons = [];

  if (words.some((w) => LINKING_WORDS.has(w))) reasons.push('linking_words');

  // "in <place>" (not a month or a number, which local rules read as dates)
  for (let i = 0; i < words.length - 1; i += 1) {
    if (['in', 'near', 'around'].includes(words[i]) && /^[a-z]{3,}$/.test(words[i + 1]) && !MONTHS.has(words[i + 1]) && !['the', 'next', 'this', 'last'].includes(words[i + 1])) {
      reasons.push('place_phrase');
      break;
    }
  }

  if (/\b\d+\s*\+?\s*(years?|yrs?)\b|\bexperience(d)?\b|\bfreshers?\b/.test(rest)) reasons.push('experience_phrase');

  if (words.some((w) => CATEGORY_NOUNS.has(w)) && words.filter((w) => !STOPWORDS.has(w) && !CATEGORY_NOUNS.has(w)).length >= 1) {
    reasons.push('category_noun');
  }

  // Short unmatched abbreviation: appears in no title, company or skill on the page.
  const adapter = getPageAdapter(page);
  if (adapter && items.length) {
    const pageWords = PAGE_WORDS[page] || [];
    const candidates = words.filter(
      (w) => /^[a-z]{2,3}$/.test(w) && !STOPWORDS.has(w) && !['in', 'on', 'at', 'to', 'of', 'by', 'or', 'an', 'is', 'it', 'my', 'me'].includes(w) && !pageWords.includes(stemToken(w)) && !CUE_TOKENS.has(stemToken(w)) && !isNumericLikeToken(w),
    );
    for (const w of candidates) {
      const q = stemToken(w);
      const found = items.some((item) => {
        const fields = [adapter.title(item), adapter.company(item), ...(Array.isArray(adapter.skills(item)) ? adapter.skills(item) : [])];
        return fields.some((f) => tokenizeField(f).some((t) => tokenMatches(q, t)));
      });
      if (!found) {
        reasons.push('unmatched_abbreviation');
        break;
      }
    }
  }

  return { route: reasons.length ? 'ai' : 'local', reasons };
}
