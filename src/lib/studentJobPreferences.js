/**
 * Job-search preference normalisation, caps, display and suggestion ranking.
 * Pure: no database.
 */

import {
  LOCATION_SEARCH_ALIASES,
  LOCATION_SUGGESTION_BLOCKLIST,
  STARTER_JOB_TITLES,
  starterLocationSuggestions,
} from '@/lib/jobPreferenceVocabulary';

export const PREFERENCE_LIST_CAP = 10;
export const PREFERENCE_ITEM_MAX = 80;
export const SUGGESTION_LIST_CAP = 80;
export const WORK_MODE_VALUES = Object.freeze(['onsite', 'hybrid', 'remote']);
export const WORK_MODE_LABELS = Object.freeze({
  onsite: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
});

export const PREFERENCE_CONFLICT_MESSAGE =
  'Preferences were changed by someone else. Reload and try again.';

function trimItem(value) {
  return String(value ?? '').trim();
}

function keyOf(value) {
  return trimItem(value).toLowerCase();
}

/** Array elements stay intact, including commas. A legacy string still splits on commas. */
export function parsePreferenceList(value) {
  if (Array.isArray(value)) {
    return value.map(trimItem).filter(Boolean);
  }
  if (value == null || value === '') return [];
  return String(value)
    .split(',')
    .map(trimItem)
    .filter(Boolean);
}

export function uniquePreferenceList(list) {
  const seen = new Set();
  const out = [];
  for (const item of list || []) {
    const text = trimItem(item);
    if (!text) continue;
    const key = keyOf(text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

export function storedPreferenceList(value) {
  if (Array.isArray(value)) return uniquePreferenceList(value);
  if (typeof value === 'string') return uniquePreferenceList(parsePreferenceList(value));
  return [];
}

export function listsEqual(a, b) {
  const left = storedPreferenceList(a);
  const right = storedPreferenceList(b);
  if (left.length !== right.length) return false;
  return left.every((item, i) => item === right[i]);
}

export function preferenceListsMatchIgnoreOrder(a, b) {
  const left = storedPreferenceList(a).map(keyOf).sort();
  const right = storedPreferenceList(b).map(keyOf).sort();
  if (left.length !== right.length) return false;
  return left.every((item, i) => item === right[i]);
}

function storedKeySet(stored) {
  return new Set(storedPreferenceList(stored).map(keyOf));
}

/**
 * Validate a submitted title or location list against stored values.
 * Unchanged over-limit lists stay. Incremental removals from an over-limit list are allowed.
 * New or changed strings cannot exceed 80 characters. New lists cannot exceed 10 items.
 */
export function validatePreferenceList(submitted, stored, label) {
  const next = uniquePreferenceList(parsePreferenceList(submitted));
  const previous = storedPreferenceList(stored);
  if (listsEqual(next, previous)) return { ok: true, value: previous };

  const previousKeys = storedKeySet(previous);
  for (const item of next) {
    if (item.length > PREFERENCE_ITEM_MAX && !previousKeys.has(keyOf(item))) {
      return { ok: false, error: `${label} must be ${PREFERENCE_ITEM_MAX} characters or fewer.` };
    }
    if (item.length > PREFERENCE_ITEM_MAX && previousKeys.has(keyOf(item))) {
      const original = previous.find((row) => keyOf(row) === keyOf(item));
      if (original !== item) {
        return { ok: false, error: `${label} must be ${PREFERENCE_ITEM_MAX} characters or fewer.` };
      }
    }
  }

  if (next.length > PREFERENCE_LIST_CAP) {
    const onlyRemoved = next.length < previous.length && next.every((item) => previousKeys.has(keyOf(item)));
    if (!(previous.length > PREFERENCE_LIST_CAP && onlyRemoved)) {
      return { ok: false, error: `You can save at most ${PREFERENCE_LIST_CAP} ${label.toLowerCase()}.` };
    }
  }

  return { ok: true, value: next };
}

export function normalizeWorkModes(value) {
  const raw = Array.isArray(value) ? value : [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const mode = trimItem(item).toLowerCase().replace(/[\s-]+/g, '');
    const stored = mode === 'onsite' || mode === 'hybrid' || mode === 'remote' ? mode : '';
    if (!stored || seen.has(stored)) continue;
    seen.add(stored);
    out.push(stored);
  }
  return out;
}

export function validateWorkModes(value) {
  if (value == null) return { ok: true, value: [] };
  if (!Array.isArray(value)) {
    return { ok: false, error: 'Work mode must be a list of On-site, Hybrid or Remote.' };
  }
  for (const item of value) {
    const mode = trimItem(item).toLowerCase().replace(/[\s-]+/g, '');
    if (!mode) continue;
    if (!WORK_MODE_VALUES.includes(mode)) {
      return { ok: false, error: 'Work mode must be On-site, Hybrid or Remote.' };
    }
  }
  return { ok: true, value: normalizeWorkModes(value) };
}

export function formatPreferenceList(value) {
  const list = storedPreferenceList(value);
  return list.length ? list.join(', ') : '';
}

export function workModeLabels(value) {
  return normalizeWorkModes(value).map((mode) => WORK_MODE_LABELS[mode] || mode);
}

function salarySnapshot(value) {
  if (value === '' || value == null) return '';
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? String(n) : '';
}

export function snapshotPreferences(source = {}) {
  return {
    expectedSalaryMin: salarySnapshot(source.expectedSalaryMin ?? source.expected_salary_min),
    expectedSalaryMax: salarySnapshot(source.expectedSalaryMax ?? source.expected_salary_max),
    preferredLocations: storedPreferenceList(source.preferredLocations ?? source.preferred_locations),
    preferredJobTitles: storedPreferenceList(source.preferredJobTitles ?? source.preferred_job_titles),
    preferredWorkModes: normalizeWorkModes(source.preferredWorkModes ?? source.preferred_work_modes),
    willingToRelocate: source.willingToRelocate ?? source.willing_to_relocate ?? true,
  };
}

export function preferencesEqual(a, b) {
  const left = snapshotPreferences(a);
  const right = snapshotPreferences(b);
  return (
    String(left.expectedSalaryMin ?? '') === String(right.expectedSalaryMin ?? '') &&
    String(left.expectedSalaryMax ?? '') === String(right.expectedSalaryMax ?? '') &&
    listsEqual(left.preferredLocations, right.preferredLocations) &&
    listsEqual(left.preferredJobTitles, right.preferredJobTitles) &&
    listsEqual(left.preferredWorkModes, right.preferredWorkModes) &&
    Boolean(left.willingToRelocate) === Boolean(right.willingToRelocate)
  );
}

function normalizeSearch(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreSuggestion(text, query) {
  const hay = normalizeSearch(text);
  const q = normalizeSearch(query);
  if (!q) return 1;
  if (hay === q) return 400;
  if (hay.startsWith(q)) return 300;
  if (hay.split(' ').some((word) => word.startsWith(q))) return 200;
  if (hay.includes(q)) return 100;
  const aliases = LOCATION_SEARCH_ALIASES[q] || [];
  if (aliases.some((alias) => hay === alias || hay.startsWith(alias))) return 250;
  return 0;
}

export function mergeSuggestionLists(...lists) {
  return uniquePreferenceList(lists.flat()).slice(0, SUGGESTION_LIST_CAP);
}

export function filterSuggestions(list, query, selected = []) {
  const taken = new Set(storedPreferenceList(selected).map(keyOf));
  return (list || [])
    .filter((item) => item && !taken.has(keyOf(item)))
    .map((item) => ({ item, score: scoreSuggestion(item, query) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.item.localeCompare(b.item))
    .slice(0, 8)
    .map((row) => row.item);
}

export function isBlockedLocationSuggestion(value) {
  return LOCATION_SUGGESTION_BLOCKLIST.includes(keyOf(value));
}

export function buildTitleSuggestions(liveTitles = []) {
  return mergeSuggestionLists(STARTER_JOB_TITLES, liveTitles);
}

export function buildLocationSuggestions(liveLocations = []) {
  const live = (liveLocations || []).filter((item) => !isBlockedLocationSuggestion(item));
  return mergeSuggestionLists(starterLocationSuggestions(), live);
}

export function dbListOrNull(list) {
  const next = storedPreferenceList(list);
  return next.length ? next : null;
}

export function newPreferenceValuesRequested(titles, modes) {
  return storedPreferenceList(titles).length > 0 || normalizeWorkModes(modes).length > 0;
}

/**
 * College full-form saves must not clobber a student's newer preference edit.
 * If the admin left preferences unchanged, keep the locked stored values.
 * If both sides changed preferences, report a conflict.
 */
export function resolveConcurrentPreferenceWrite({ stored, baseline, submitted }) {
  const current = snapshotPreferences(stored);
  const incoming = snapshotPreferences(submitted);
  if (!baseline) return { conflict: false, value: incoming };
  const base = snapshotPreferences(baseline);
  if (preferencesEqual(current, base) || preferencesEqual(incoming, current)) {
    return { conflict: false, value: incoming };
  }
  if (preferencesEqual(incoming, base)) {
    return { conflict: false, value: current };
  }
  return { conflict: true, value: current };
}
