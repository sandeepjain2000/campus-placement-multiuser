/**
 * Strict validator for the AI interpretation result. The model's JSON is untrusted: unknown keys
 * and values are dropped, arrays and strings are clipped, and only plain text survives.
 *
 * Semantics (shared with the scorer):
 *  - mustGroups: AND of groups; each group is an ANY-OF list of alternatives (synonyms).
 *  - shouldTerms: rank-only.
 *  - experienceYears: the candidate's experience range; a posting matches when its range overlaps.
 *  - Dates are symbolic presets (see dates.js); the model never sees today's date.
 */

import { normalizeWindow } from '@/lib/aiSearch/dates';

export const PAGES = ['drives', 'internship', 'job', 'project', 'hackathon'];

/** Opportunity types that belong to each page. Drives are a single type. */
export const PAGE_TYPES = {
  drives: ['drive'],
  internship: ['internship'],
  job: ['full_time', 'contract'],
  project: ['short_project'],
  hackathon: ['hackathon'],
};

export const DRIVE_MODES = ['on_campus', 'off_campus', 'virtual', 'hybrid'];
export const WORK_MODES = ['onsite', 'hybrid', 'remote'];
export const SENIORITY_LEVELS = ['associate', 'mid', 'senior', 'lead', 'manager'];
export const UNSUPPORTED_REASONS = [
  'no_location_data',
  'no_pay_data',
  'pay_unit_ambiguous',
  'no_data',
  'other_page_type',
  'not_supported',
];

const LIMITS = {
  mustGroups: 5,
  groupTerms: 6,
  shouldTerms: 10,
  companies: 3,
  locations: 3,
  unsupported: 5,
  termLength: 40,
  companyLength: 60,
  phraseLength: 60,
  stipendMax: 1_000_000,
  annualPayMax: 100_000_000,
  experienceMax: 50,
};

const TERM_RE = /^[\p{L}\p{N}][\p{L}\p{N} .+#&/\-]*$/u;
const KNOWN_KEYS = new Set([
  'types',
  'mustGroups',
  'shouldTerms',
  'companies',
  'driveModes',
  'workModes',
  'locations',
  'seniority',
  'experienceYears',
  'stipendMonthlyMinInr',
  'stipendMonthlyMaxInr',
  'annualPayMinInr',
  'annualPayMaxInr',
  'deadline',
  'startWindow',
  'endWindow',
  'driveDateWindow',
  'eligibleOnly',
  'unsupported',
]);

/** @returns {string | null} a clean lower-case plain term, or null. */
export function cleanTerm(value, maxLength = LIMITS.termLength) {
  if (typeof value !== 'string') return null;
  const t = value
    .normalize('NFKC')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!t || t.length > maxLength) return null;
  if (!TERM_RE.test(t)) return null;
  if (t === 'general') return null;
  return t;
}

function cleanTermList(value, max, maxLength, dropped, field) {
  if (value == null) return [];
  const arr = Array.isArray(value) ? value : typeof value === 'string' ? [value] : null;
  if (!arr) {
    dropped.push(field);
    return [];
  }
  const out = [];
  const seen = new Set();
  for (const v of arr) {
    const t = cleanTerm(v, maxLength);
    if (!t) {
      dropped.push(field);
      continue;
    }
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

function cleanEnumList(value, allowed, dropped, field) {
  if (value == null) return [];
  const arr = Array.isArray(value) ? value : typeof value === 'string' ? [value] : null;
  if (!arr) {
    dropped.push(field);
    return [];
  }
  const out = [];
  for (const v of arr) {
    const s = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
    if (allowed.includes(s)) {
      if (!out.includes(s)) out.push(s);
    } else {
      dropped.push(field);
    }
  }
  return out;
}

function cleanNumber(value, max, dropped, field) {
  if (value == null) return null;
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > max) {
    dropped.push(field);
    return null;
  }
  return Math.round(n);
}

function cleanExperience(value, dropped) {
  if (value == null) return null;
  if (typeof value !== 'object' || Array.isArray(value)) {
    dropped.push('experienceYears');
    return null;
  }
  const num = (v) => {
    if (v == null) return null;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) && n >= 0 && n <= LIMITS.experienceMax ? n : NaN;
  };
  const min = num(value.min);
  const max = num(value.max);
  if (Number.isNaN(min) || Number.isNaN(max) || (min == null && max == null) || (min != null && max != null && min > max)) {
    dropped.push('experienceYears');
    return null;
  }
  return { min, max };
}

function cleanMustGroups(value, dropped) {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    dropped.push('mustGroups');
    return [];
  }
  const groups = [];
  for (const g of value) {
    const terms = cleanTermList(g, LIMITS.groupTerms, LIMITS.termLength, dropped, 'mustGroups');
    if (terms.length) groups.push(terms);
    if (groups.length >= LIMITS.mustGroups) break;
  }
  return groups;
}

function cleanUnsupported(value, dropped) {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    dropped.push('unsupported');
    return [];
  }
  const out = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || typeof entry.phrase !== 'string') {
      dropped.push('unsupported');
      continue;
    }
    const phrase = entry.phrase
      .replace(/[\u0000-\u001F\u007F-\u009F<>`{}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, LIMITS.phraseLength);
    if (!phrase) continue;
    const reason = UNSUPPORTED_REASONS.includes(entry.reason) ? entry.reason : 'not_supported';
    out.push({ phrase, reason });
    if (out.length >= LIMITS.unsupported) break;
  }
  return out;
}

/** An empty, valid intent. */
export function emptyIntent() {
  return {
    types: [],
    mustGroups: [],
    shouldTerms: [],
    companies: [],
    driveModes: [],
    workModes: [],
    locations: [],
    seniority: [],
    experienceYears: null,
    stipendMonthlyMinInr: null,
    stipendMonthlyMaxInr: null,
    annualPayMinInr: null,
    annualPayMaxInr: null,
    deadline: null,
    startWindow: null,
    endWindow: null,
    driveDateWindow: null,
    eligibleOnly: false,
    unsupported: [],
  };
}

/**
 * Validate untrusted model output for a page.
 * @param {unknown} raw parsed JSON
 * @param {{ page: string }} options
 * @returns {{ ok: true, intent: ReturnType<typeof emptyIntent>, dropped: string[], isEmpty: boolean } | { ok: false, reason: 'not_object' | 'bad_page' }}
 */
export function validateIntent(raw, { page } = {}) {
  if (!PAGE_TYPES[page]) return { ok: false, reason: 'bad_page' };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not_object' };

  const dropped = [];
  for (const key of Object.keys(raw)) {
    if (!KNOWN_KEYS.has(key)) dropped.push(`unknown:${key}`.slice(0, 40));
  }

  const intent = emptyIntent();
  const pageTypes = PAGE_TYPES[page];

  // Types: only the page's own types survive; others become a visible "not applied" note.
  const requestedTypes = Array.isArray(raw.types) ? raw.types : raw.types != null ? [raw.types] : [];
  for (const t of requestedTypes) {
    const s = typeof t === 'string' ? t.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
    if (pageTypes.includes(s)) {
      if (!intent.types.includes(s)) intent.types.push(s);
    } else {
      dropped.push('types');
      if (typeof t === 'string' && s) {
        intent.unsupported.push({ phrase: cleanTerm(t, LIMITS.phraseLength) || 'other type', reason: 'other_page_type' });
      }
    }
  }
  // Naming every type on the page is no constraint at all.
  if (intent.types.length === pageTypes.length) intent.types = [];

  intent.mustGroups = cleanMustGroups(raw.mustGroups, dropped);
  intent.shouldTerms = cleanTermList(raw.shouldTerms, LIMITS.shouldTerms, LIMITS.termLength, dropped, 'shouldTerms');
  intent.companies = cleanTermList(raw.companies, LIMITS.companies, LIMITS.companyLength, dropped, 'companies');
  intent.driveModes = cleanEnumList(raw.driveModes, DRIVE_MODES, dropped, 'driveModes');
  intent.workModes = cleanEnumList(raw.workModes, WORK_MODES, dropped, 'workModes');
  intent.locations = cleanTermList(raw.locations, LIMITS.locations, LIMITS.companyLength, dropped, 'locations');
  intent.seniority = cleanEnumList(raw.seniority, SENIORITY_LEVELS, dropped, 'seniority');
  intent.experienceYears = cleanExperience(raw.experienceYears, dropped);
  intent.stipendMonthlyMinInr = cleanNumber(raw.stipendMonthlyMinInr, LIMITS.stipendMax, dropped, 'stipendMonthlyMinInr');
  intent.stipendMonthlyMaxInr = cleanNumber(raw.stipendMonthlyMaxInr, LIMITS.stipendMax, dropped, 'stipendMonthlyMaxInr');
  intent.annualPayMinInr = cleanNumber(raw.annualPayMinInr, LIMITS.annualPayMax, dropped, 'annualPayMinInr');
  intent.annualPayMaxInr = cleanNumber(raw.annualPayMaxInr, LIMITS.annualPayMax, dropped, 'annualPayMaxInr');

  for (const key of ['deadline', 'startWindow', 'endWindow', 'driveDateWindow']) {
    if (raw[key] == null) continue;
    const w = normalizeWindow(raw[key]);
    if (w) intent[key] = w;
    else dropped.push(key);
  }

  intent.eligibleOnly = raw.eligibleOnly === true;
  intent.unsupported = [...intent.unsupported, ...cleanUnsupported(raw.unsupported, dropped)].slice(0, LIMITS.unsupported);

  const isEmpty =
    !intent.types.length &&
    !intent.mustGroups.length &&
    !intent.shouldTerms.length &&
    !intent.companies.length &&
    !intent.driveModes.length &&
    !intent.workModes.length &&
    !intent.locations.length &&
    !intent.seniority.length &&
    !intent.experienceYears &&
    intent.stipendMonthlyMinInr == null &&
    intent.stipendMonthlyMaxInr == null &&
    intent.annualPayMinInr == null &&
    intent.annualPayMaxInr == null &&
    !intent.deadline &&
    !intent.startWindow &&
    !intent.endWindow &&
    !intent.driveDateWindow &&
    !intent.eligibleOnly;

  return { ok: true, intent, dropped, isEmpty };
}
