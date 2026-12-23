/**
 * SearchSpec: the single structure the scorer and chips work with. It is built from the typed
 * text (always), explicit constraints found locally (only for natural-language queries), and the
 * validated AI intent (when available). Explicit things the user typed win over the model.
 */

import { normalizeWindow } from '@/lib/aiSearch/dates';
import {
  CUE_TOKENS,
  cleanQueryText,
  extractLocalConstraints,
  isNumericLikeToken,
  normalizeText,
  tokenizeQuery,
} from '@/lib/aiSearch/localQuery';
import { emptyIntent } from '@/lib/aiSearch/intentSchema';

/** Stemmed words naming the page's own opportunity type. */
const PAGE_WORDS = {
  internship: ['internship'],
  drives: ['drive', 'placement'],
  project: ['project'],
  hackathon: ['hackathon'],
  job: [],
};

/** @typedef {ReturnType<typeof createEmptySpec>} SearchSpec */

export function createEmptySpec() {
  return {
    rawQuery: '',
    literalTokens: /** @type {string[]} */ ([]),
    mustGroups: /** @type {string[][]} */ ([]),
    /** Extra AND groups added by refinement chips; always enforced, in any mode. */
    requireGroups: /** @type {string[][]} */ ([]),
    shouldTerms: /** @type {string[]} */ ([]),
    companies: /** @type {string[]} */ ([]),
    types: /** @type {string[]} */ ([]),
    driveModes: /** @type {string[]} */ ([]),
    workModes: /** @type {string[]} */ ([]),
    locations: /** @type {string[]} */ ([]),
    seniority: /** @type {string[]} */ ([]),
    experience: /** @type {{ min: number | null, max: number | null } | null} */ (null),
    stipendMonthlyMin: /** @type {number | null} */ (null),
    stipendMonthlyMax: /** @type {number | null} */ (null),
    annualPayMin: /** @type {number | null} */ (null),
    annualPayMax: /** @type {number | null} */ (null),
    /** "more than X" / "under X" exclude X itself; "at least" / "up to" / ranges include it. */
    payMinExclusive: false,
    payMaxExclusive: false,
    windows: {
      deadline: /** @type {object | null} */ (null),
      start: /** @type {object | null} */ (null),
      end: /** @type {object | null} */ (null),
      drive: /** @type {object | null} */ (null),
    },
    eligibleOnly: false,
    /** Constraints the page cannot apply, with a reason code, for "Not applied" chips. */
    notApplied: /** @type {Array<{ phrase: string, reason: string }>} */ ([]),
    source: /** @type {'local' | 'ai'} */ ('local'),
  };
}

const MODE_TO_WORK = { remote: 'remote', hybrid: 'hybrid', onsite: 'onsite' };
const MODE_TO_DRIVE = { on_campus: 'on_campus', off_campus: 'off_campus', virtual: 'virtual', hybrid: 'hybrid' };

function union(a, b) {
  return [...new Set([...(a || []), ...(b || [])])];
}

/**
 * Apply explicit constraints found in the typed text onto a spec. The typed text wins.
 * Pay meaning depends on the page: internships are always monthly stipends; for other pages a
 * "lakh" figure is annual pay and a bare "k" figure is ambiguous (reported, not applied).
 */
const MODE_LABELS = {
  remote: 'remote',
  hybrid: 'hybrid',
  onsite: 'on-site',
  on_campus: 'on campus',
  off_campus: 'off campus',
  virtual: 'virtual',
};

/**
 * Put a typed pay criterion on the spec, converted to the page's unit. Only the bounds the user typed
 * are set (the typed text wins over the model for those bounds). Strictness travels with each bound.
 */
function setPay(spec, pay, minKey, maxKey, factor) {
  if (pay.minInr != null) {
    spec[minKey] = Math.round(pay.minInr * factor);
    spec.payMinExclusive = !pay.minInclusive;
  }
  if (pay.maxInr != null) {
    spec[maxKey] = Math.round(pay.maxInr * factor);
    spec.payMaxExclusive = !pay.maxInclusive;
  }
}

function applyLocalConstraints(spec, local, page, defaultDateField, modesApplicable) {
  if (local.pay) {
    const pay = local.pay;
    if (page === 'internship') {
      // Internship stipends are monthly; a yearly figure ("3 LPA") is converted to per month.
      setPay(spec, pay, 'stipendMonthlyMin', 'stipendMonthlyMax', pay.period === 'year' ? 1 / 12 : 1);
      spec.annualPayMin = null;
      spec.annualPayMax = null;
    } else if (page === 'project' || page === 'hackathon') {
      spec.notApplied.push({ phrase: 'pay', reason: 'pay_unit_ambiguous' });
    } else {
      // Alumni jobs and drives store annual pay. A monthly figure is converted (x12); a lakh figure or an
      // explicit yearly period is annual; a bare amount with no period stays ambiguous and is not applied.
      const factor = pay.period === 'month' ? 12 : pay.period === 'year' || pay.unit === 'lakh' ? 1 : null;
      if (factor == null) {
        spec.notApplied.push({ phrase: 'pay', reason: 'pay_unit_ambiguous' });
      } else {
        setPay(spec, pay, 'annualPayMin', 'annualPayMax', factor);
        spec.stipendMonthlyMin = null;
        spec.stipendMonthlyMax = null;
      }
    }
  }
  if (modesApplicable) {
    for (const m of local.modes) {
      // Work mode is an alumni-job field; drive mode is a Drives field. "hybrid" means one or the other.
      if (page === 'job' && MODE_TO_WORK[m]) spec.workModes = union(spec.workModes, [MODE_TO_WORK[m]]);
      else if (page === 'drives' && MODE_TO_DRIVE[m]) spec.driveModes = union(spec.driveModes, [MODE_TO_DRIVE[m]]);
      else spec.notApplied.push({ phrase: MODE_LABELS[m] || m, reason: 'not_supported_here' });
    }
  }
  if (local.date) {
    const field = local.date.field || defaultDateField;
    const w = normalizeWindow(local.date.preset);
    if (w && field) {
      const key = field === 'drive' ? 'drive' : field;
      if (key in spec.windows) spec.windows[key] = w;
    }
  }
  if (local.eligibleOnly) spec.eligibleOnly = true;
}

/**
 * Build a SearchSpec.
 *
 * @param {{
 *   rawQuery: string,
 *   page: string,
 *   intent?: ReturnType<typeof emptyIntent> | null,
 *   defaultDateField?: 'deadline' | 'drive',
 *   useLocalConstraints?: boolean,
 * }} input
 *  `useLocalConstraints` defaults to true (local interpretation always runs; see below).
 */
export function buildSearchSpec({ rawQuery, page, intent = null, defaultDateField = 'deadline', useLocalConstraints }) {
  const spec = createEmptySpec();
  spec.rawQuery = String(rawQuery ?? '');
  const cleaned = cleanQueryText(spec.rawQuery);
  spec.literalTokens = tokenizeQuery(cleaned);

  if (intent) {
    const i = { ...emptyIntent(), ...intent };
    spec.source = 'ai';
    spec.mustGroups = i.mustGroups.map((g) => [...g]);
    spec.shouldTerms = [...i.shouldTerms];
    spec.companies = [...i.companies];
    spec.types = [...i.types];
    spec.driveModes = [...i.driveModes];
    spec.workModes = [...i.workModes];
    spec.locations = [...i.locations];
    spec.seniority = [...i.seniority];
    spec.experience = i.experienceYears ? { ...i.experienceYears } : null;
    spec.stipendMonthlyMin = i.stipendMonthlyMinInr;
    spec.stipendMonthlyMax = i.stipendMonthlyMaxInr;
    spec.annualPayMin = i.annualPayMinInr;
    spec.annualPayMax = i.annualPayMaxInr;
    spec.windows = {
      deadline: i.deadline,
      start: i.startWindow,
      end: i.endWindow,
      drive: i.driveDateWindow,
    };
    spec.eligibleOnly = i.eligibleOnly;
    spec.notApplied = i.unsupported.map((u) => ({ phrase: u.phrase, reason: u.reason }));
  }

  // Local interpretation runs on EVERY query, however short. Pay, date and eligibility phrases are
  // explicit enough to apply on their own. A mode word ("remote", "hybrid", "virtual") is a filter
  // only when something else is typed with it ("hybrid jobs"); a lone word such as "remote" stays a
  // keyword so existing keyword matches are never turned into filters by one word.
  const local = extractLocalConstraints(cleaned);
  const wordCount = normalizeText(cleaned).split(' ').filter(Boolean).length;
  const modesApplicable = local.modes.length > 0 && wordCount >= 2;
  const useLocal = useLocalConstraints ?? true;
  const applied = Boolean(local.pay || local.date || local.eligibleOnly || modesApplicable);
  if (useLocal) {
    applyLocalConstraints(spec, local, page, defaultDateField, modesApplicable);
    const pageWords = PAGE_WORDS[page] || [];
    // The page's own type word ("internships", "drives") describes where the user is, not text a
    // posting must contain. Filter words and numbers are dropped only when a filter was applied.
    spec.literalTokens = spec.literalTokens.filter(
      (t) => !pageWords.includes(t) && !(applied && (CUE_TOKENS.has(t) || isNumericLikeToken(t))),
    );
  }
  return spec;
}

/** True when the spec has any hard constraint (anything that can exclude by data). */
export function hasHardConstraints(spec) {
  return Boolean(
    spec.types.length ||
      spec.driveModes.length ||
      spec.workModes.length ||
      spec.locations.length ||
      spec.seniority.length ||
      spec.experience ||
      spec.stipendMonthlyMin != null ||
      spec.stipendMonthlyMax != null ||
      spec.annualPayMin != null ||
      spec.annualPayMax != null ||
      spec.windows.deadline ||
      spec.windows.start ||
      spec.windows.end ||
      spec.windows.drive ||
      spec.eligibleOnly,
  );
}

/** True when the spec has anything that ranks or filters by text. */
export function hasSoftCriteria(spec) {
  return Boolean(spec.mustGroups.length || spec.requireGroups.length || spec.shouldTerms.length || spec.companies.length || spec.literalTokens.length);
}
