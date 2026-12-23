/**
 * Deterministic filter and ranker over the list a page already holds. No network, no randomness:
 * the same spec and list always give the same order, and ties keep the page's existing order.
 *
 * Rules (requirements R5, R6, R8, R8a):
 *  - Hard constraints exclude an item that fails them OR has no data for them. Items excluded only
 *    for missing data are counted so the UI can offer to include them. Missing data never counts as
 *    satisfying a constraint, and nothing is inferred.
 *  - Text criteria: AI mustGroups are AND of any-of groups; keyword mode needs coverage of the
 *    query tokens. `General` skills and empty fields are never a signal and never a penalty.
 *  - Baseline protection: an item the page's REAL existing search returns is never dropped by text
 *    criteria. Only a hard constraint can exclude it.
 *  - No padding: items that match nothing are not shown.
 */

import { applyCapabilities, getPageAdapter } from '@/lib/aiSearch/pageAdapters';
import { buildSearchSpec, hasHardConstraints } from '@/lib/aiSearch/searchSpec';
import { dateInWindow, isDeadlineOpen } from '@/lib/aiSearch/dates';
import { isNumericLikeToken, normalizeText, stemToken, tokenMatches, tokenizeField } from '@/lib/aiSearch/localQuery';

export const WEIGHTS = { title: 10, company: 8, skills: 6, category: 4, description: 2, additionalInfo: 1 };
/** A legacy match ranks at least as high as a description-only match. */
export const LEGACY_BONUS = 12;

export const CONSTRAINT_LABELS = {
  types: 'job type',
  driveModes: 'drive mode',
  workModes: 'work mode',
  locations: 'location',
  seniority: 'seniority',
  experience: 'experience',
  stipend: 'stipend',
  annualPay: 'pay',
  annualPayUnit: 'pay unit unclear',
  deadline: 'application deadline',
  start: 'start date',
  end: 'end date',
  drive: 'drive date',
  eligible: 'eligibility',
};

function skillText(skills) {
  const list = Array.isArray(skills) ? skills : [];
  return list
    .map((s) => String(s ?? '').trim())
    .filter((s) => s && s.toLowerCase() !== 'general')
    .join(' ');
}

function buildFields(adapter, item) {
  const raw = [
    ['title', adapter.title(item)],
    ['company', adapter.company(item)],
    ['skills', skillText(adapter.skills(item))],
    ['category', adapter.category(item)],
    ['description', adapter.description(item)],
    ['additionalInfo', adapter.additionalInfo(item)],
  ];
  return raw
    .map(([key, value]) => ({ key, weight: WEIGHTS[key], text: String(value ?? ''), tokens: tokenizeField(value) }))
    .filter((f) => f.tokens.length > 0);
}

/** Best weight at which every token of `term` matches some token of one field; 0 if none. */
function termWeight(term, fields, onlyKey = null) {
  const qTokens = tokenizeField(term);
  if (!qTokens.length) return 0;
  let best = 0;
  for (const f of fields) {
    if (onlyKey && f.key !== onlyKey) continue;
    if (qTokens.every((q) => f.tokens.some((t) => tokenMatches(q, t)))) best = Math.max(best, f.weight);
  }
  return best;
}

function tokenWeight(token, fields) {
  let best = 0;
  for (const f of fields) {
    if (f.tokens.some((t) => tokenMatches(token, t))) best = Math.max(best, f.weight);
  }
  return best;
}

/** @returns {{ pass: boolean, requiredPass: boolean, score: number, matched: string[] }} text evaluation */
function evaluateText(spec, fields) {
  let score = 0;
  const matched = [];
  let pass = true;

  if (spec.companies.length) {
    let best = 0;
    let which = null;
    for (const c of spec.companies) {
      const w = termWeight(c, fields, 'company');
      if (w > best) {
        best = w;
        which = c;
      }
    }
    if (best === 0) pass = false;
    else {
      score += best;
      matched.push(which);
    }
  }

  const groupBest = (group) => {
    let best = 0;
    let which = null;
    for (const term of group) {
      const w = termWeight(term, fields);
      if (w > best) {
        best = w;
        which = term;
      }
    }
    return { best, which };
  };
  for (const group of spec.mustGroups) {
    const { best, which } = groupBest(group);
    if (best === 0) pass = false;
    else {
      score += best;
      matched.push(which);
    }
  }
  // Groups added by refinement chips are the user's explicit narrowing, so legacy protection
  // does not exempt an item from them.
  let requiredPass = true;
  for (const group of spec.requireGroups) {
    const { best, which } = groupBest(group);
    if (best === 0) requiredPass = false;
    else {
      score += best;
      matched.push(which);
    }
  }
  if (!spec.mustGroups.length && spec.source !== 'ai' && spec.literalTokens.length) {
    const tokens = spec.literalTokens;
    // A bare number (\"3\" in \"3 years\") scores if it matches but never makes the query stricter.
    const wordCount = tokens.filter((t) => !isNumericLikeToken(t)).length || tokens.length;
    const required = wordCount <= 2 ? wordCount : Math.ceil(wordCount / 2);
    let covered = 0;
    for (const t of tokens) {
      const w = tokenWeight(t, fields);
      if (w > 0) {
        covered += 1;
        score += w;
        matched.push(t);
      }
    }
    if (covered < required) pass = false;
  }

  for (const term of spec.shouldTerms) {
    const w = termWeight(term, fields);
    if (w > 0) {
      score += w * 0.5;
      matched.push(term);
    }
  }
  return { pass, requiredPass, score, matched: [...new Set(matched)] };
}

function hasTextCriteria(spec) {
  return Boolean(
    spec.companies.length ||
      spec.mustGroups.length ||
      spec.requireGroups.length ||
      (spec.source !== 'ai' && spec.literalTokens.length),
  );
}

const norm = (v) => (v == null ? '' : String(v).toLowerCase().replace(/[\s-]+/g, '_'));

function locationMatches(terms, locations) {
  return terms.some((term) => {
    const q = tokenizeField(term);
    return (
      q.length > 0 &&
      locations.some((loc) => {
        const lt = tokenizeField(loc);
        return q.every((qt) => lt.some((t) => tokenMatches(qt, t)));
      })
    );
  });
}

/**
 * Overlap rule: a posting's pay band matches when any part of it meets the criterion (its top reaches
 * the minimum, its bottom is within the maximum). Strict bounds exclude equality.
 */
function payCheck(range, min, max, { minExclusive = false, maxExclusive = false } = {}) {
  if (!range) return null;
  const best = range.max ?? range.min;
  const lowest = range.min ?? range.max;
  if (min != null && !(minExclusive ? best > min : best >= min)) return false;
  if (max != null && !(maxExclusive ? lowest < max : lowest <= max)) return false;
  return true;
}

/**
 * Evaluate hard constraints for one item.
 * @returns {{ fails: string[], missing: string[] }}
 */
function evaluateHard(spec, adapter, item, now, eligibility) {
  const fails = [];
  const missing = [];
  const record = (name, result) => {
    if (result === false) fails.push(name);
    else if (result == null) missing.push(name);
  };

  if (spec.types.length) {
    const t = norm(adapter.type(item));
    record('types', t ? spec.types.includes(t) : null);
  }
  if (spec.driveModes.length) {
    const m = adapter.driveMode(item);
    record('driveModes', m ? spec.driveModes.includes(m) : null);
  }
  if (spec.workModes.length) {
    const m = norm(adapter.workMode(item));
    record('workModes', m ? spec.workModes.includes(m) : null);
  }
  if (spec.locations.length) {
    const locs = adapter.locations(item).filter((l) => String(l ?? '').trim());
    record('locations', locs.length ? locationMatches(spec.locations, locs) : null);
  }
  if (spec.seniority.length) {
    const s = norm(adapter.seniority(item));
    record('seniority', s ? spec.seniority.includes(s) : null);
  }
  if (spec.experience) {
    const r = adapter.experience(item);
    if (!r) record('experience', null);
    else {
      const itemMin = r.min ?? 0;
      const itemMax = r.max ?? Number.POSITIVE_INFINITY;
      const cMin = spec.experience.min ?? 0;
      const cMax = spec.experience.max ?? Number.POSITIVE_INFINITY;
      record('experience', itemMin <= cMax && cMin <= itemMax);
    }
  }
  const payBounds = { minExclusive: Boolean(spec.payMinExclusive), maxExclusive: Boolean(spec.payMaxExclusive) };
  if (spec.stipendMonthlyMin != null || spec.stipendMonthlyMax != null) {
    record('stipend', payCheck(adapter.payMonthly(item), spec.stipendMonthlyMin, spec.stipendMonthlyMax, payBounds));
  }
  if (spec.annualPayMin != null || spec.annualPayMax != null) {
    // Items whose pay unit cannot be trusted are never matched and are reported separately.
    if (adapter.payAnnualApplicable && !adapter.payAnnualApplicable(item)) {
      record('annualPayUnit', null);
    } else {
      record('annualPay', payCheck(adapter.payAnnual(item), spec.annualPayMin, spec.annualPayMax, payBounds));
    }
  }
  if (spec.windows.deadline) {
    const d = adapter.deadline(item);
    const inWindow = dateInWindow(d, spec.windows.deadline, now);
    // "Closing in <window>" means still open now AND closing inside the window.
    record('deadline', inWindow == null ? null : inWindow && isDeadlineOpen(d, now));
  }
  if (spec.windows.start) record('start', dateInWindow(adapter.start(item), spec.windows.start, now));
  if (spec.windows.end) record('end', dateInWindow(adapter.end(item), spec.windows.end, now));
  if (spec.windows.drive) record('drive', dateInWindow(adapter.driveDate(item), spec.windows.drive, now));
  if (spec.eligibleOnly) record('eligible', Boolean(eligibility) && adapter.canApplyNow(item, eligibility));

  return { fails, missing };
}

/**
 * Filter and rank `items`.
 *
 * @param {{
 *   items: object[],
 *   adapter: ReturnType<typeof getPageAdapter>,
 *   spec: import('./searchSpec').SearchSpec,   // already passed through applyCapabilities
 *   now?: Date,
 *   eligibility?: { currentStudent: object, applyOptions?: object, driveApplyOptions?: object, globalBlockedReason?: string | null, now?: Date } | null,
 *   includeMissing?: string[],
 * }} input
 * @returns {{
 *   results: Array<{ item: object, score: number, matched: string[], legacy: boolean }>,
 *   excludedForMissingData: Array<{ constraint: string, label: string, count: number }>,
 *   globalBlockedReason: string | null,
 * }}
 */
export function rankOpportunities({ items, adapter, spec, now = new Date(), eligibility = null, includeMissing = [] }) {
  const list = Array.isArray(items) ? items : [];
  const raw = String(spec.rawQuery ?? '');
  const textActive = hasTextCriteria(spec);
  const hardActive = hasHardConstraints(spec);

  // Nothing to filter or rank: the page's list, unchanged.
  if (!textActive && !hardActive) {
    return {
      results: list.map((item) => ({ item, score: 0, matched: [], legacy: false })),
      excludedForMissingData: [],
      globalBlockedReason: null,
    };
  }

  if (spec.eligibleOnly && eligibility?.globalBlockedReason) {
    return { results: [], excludedForMissingData: [], globalBlockedReason: eligibility.globalBlockedReason };
  }

  const allow = new Set(includeMissing);
  const missingCounts = new Map();
  const rows = [];

  list.forEach((item, index) => {
    const legacy = raw.trim() ? Boolean(adapter.legacyMatch(item, raw)) : false;
    const text = textActive ? evaluateText(spec, buildFields(adapter, item)) : { pass: true, requiredPass: true, score: 0, matched: [] };
    if (!text.requiredPass) return;
    if (textActive && !text.pass && !legacy) return;

    const { fails, missing } = hardActive ? evaluateHard(spec, adapter, item, now, eligibility) : { fails: [], missing: [] };
    if (fails.length) return;
    const blocking = missing.filter((m) => !allow.has(m));
    if (blocking.length) {
      for (const m of blocking) missingCounts.set(m, (missingCounts.get(m) || 0) + 1);
      return;
    }

    rows.push({
      item,
      index,
      legacy,
      matched: text.matched,
      score: text.score + (legacy ? LEGACY_BONUS : 0),
    });
  });

  rows.sort((a, b) => b.score - a.score || a.index - b.index);

  return {
    results: rows.map(({ item, score, matched, legacy }) => ({ item, score, matched, legacy })),
    excludedForMissingData: [...missingCounts].map(([constraint, count]) => ({
      constraint,
      label: CONSTRAINT_LABELS[constraint] || constraint,
      count,
    })),
    globalBlockedReason: null,
  };
}

/**
 * One-call convenience used by the UI: typed text (+ optional validated AI intent) in, ranked
 * results and the effective spec out.
 *
 * @param {{
 *   page: string, items: object[], rawQuery: string, intent?: object | null,
 *   now?: Date, eligibility?: object | null, includeMissing?: string[], useLocalConstraints?: boolean,
 * }} input
 */
export function searchOpportunities({ page, items, rawQuery, intent = null, now = new Date(), eligibility = null, includeMissing = [], useLocalConstraints }) {
  const adapter = getPageAdapter(page);
  if (!adapter) throw new Error(`Unknown search page: ${page}`);
  const base = buildSearchSpec({ rawQuery, page, intent, defaultDateField: adapter.defaultDateField, useLocalConstraints });
  const spec = applyCapabilities(base, adapter);
  const ranked = rankOpportunities({ items, adapter, spec, now, eligibility, includeMissing });
  return { ...ranked, spec, adapter };
}

// Re-exported for tests and the chips module.
export { normalizeText, stemToken };
