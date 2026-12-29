import {
  canonicalSkillName,
  knownSkillName,
  normaliseSkillName,
  skillKey,
} from '@/lib/suggestSkillsFromResume';
import { LIMITS, PLACEHOLDER_SKILLS } from '@/lib/skillInsights/config';
import { cleanText } from '@/lib/skillInsights/filters';

/**
 * Per-request resolver from a raw tag to `{ key, label, known }` or null. Stored text is never changed.
 * @param {object} dictionary compiled dictionary from getSkillDictionary()
 */
export function createSkillResolver(dictionary) {
  const memo = new Map();

  function resolveUncached(raw) {
    const label = cleanText(raw);
    if (!label) return null;
    const normalised = normaliseSkillName(label);
    if (!normalised || PLACEHOLDER_SKILLS.has(normalised) || !/[\p{L}\p{N}]/u.test(normalised)) return null;
    const known = Boolean(knownSkillName(label, dictionary));
    if (!known && label.length > LIMITS.maxUnknownSkillLength) return null;
    return {
      key: skillKey(label, dictionary),
      label: known ? canonicalSkillName(label, dictionary) : label,
      known,
    };
  }

  return function resolve(raw) {
    if (typeof raw !== 'string') return null;
    if (memo.has(raw)) return memo.get(raw);
    const result = resolveUncached(raw);
    memo.set(raw, result);
    return result;
  };
}

/** Distinct skill keys in a tag list. */
export function skillKeySet(tags, resolve) {
  const keys = new Set();
  if (!Array.isArray(tags)) return keys;
  for (const tag of tags) {
    const skill = resolve(tag);
    if (skill) keys.add(skill.key);
  }
  return keys;
}

/** Most frequent spelling; ties go to the lower code-unit value. */
export function pickSpelling(counts) {
  let best = null;
  let bestCount = -1;
  for (const [spelling, count] of counts) {
    if (count > bestCount || (count === bestCount && spelling < best)) {
      best = spelling;
      bestCount = count;
    }
  }
  return best;
}
