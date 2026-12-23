import { formatValidationError } from '@/lib/validationErrorCode';

/**
 * Student gender: one stored form, one display form.
 *
 * Stored in `student_profiles.gender` as one of GENDER_VALUES, or NULL when not given
 * (migration 124 adds the matching CHECK constraint). Every write path normalises through
 * `normalizeGender`; every screen and export shows `genderLabel`.
 */
export const GENDER_VALUES = Object.freeze(['male', 'female', 'other', 'prefer_not_to_say']);

/** Dropdown options: canonical value internally, readable label on screen. */
export const GENDER_OPTIONS = Object.freeze([
  Object.freeze({ value: 'male', label: 'Male' }),
  Object.freeze({ value: 'female', label: 'Female' }),
  Object.freeze({ value: 'other', label: 'Other' }),
  Object.freeze({ value: 'prefer_not_to_say', label: 'Prefer not to say' }),
]);

const LABEL_BY_VALUE = Object.freeze(Object.fromEntries(GENDER_OPTIONS.map((o) => [o.value, o.label])));

/** Recognised inputs (after lower-casing and joining words with "_"). Anything else is rejected. */
const VALUE_BY_ALIAS = Object.freeze({
  m: 'male',
  male: 'male',
  f: 'female',
  female: 'female',
  other: 'other',
  prefer_not_to_say: 'prefer_not_to_say',
});

export const GENDER_ERROR_MESSAGE = 'Gender must be one of: Male, Female, Other, Prefer not to say.';

function aliasKey(raw) {
  return String(raw ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '_');
}

/**
 * Map any recognised spelling ("Male", "MALE", "M", "Prefer not to say", "prefer_not_to_say") to the stored value.
 * Blank input is valid and means "not given" (NULL).
 * @param {unknown} raw
 * @returns {{ ok: true, value: string | null } | { ok: false, value: null }}
 */
export function normalizeGender(raw) {
  const key = aliasKey(raw);
  if (!key) return { ok: true, value: null };
  const value = VALUE_BY_ALIAS[key];
  return value ? { ok: true, value } : { ok: false, value: null };
}

/**
 * Validation error (with the standard [VAL-…] code) for an unrecognised gender, or null when valid or blank.
 * @param {unknown} raw
 */
export function getGenderValidationError(raw) {
  return normalizeGender(raw).ok ? null : formatValidationError('student.gender', GENDER_ERROR_MESSAGE);
}

/**
 * Screen / export label. Blank → ''. An unrecognised legacy value is shown as stored (trimmed), not hidden or guessed.
 * @param {unknown} raw
 */
export function genderLabel(raw) {
  const n = normalizeGender(raw);
  if (n.value) return LABEL_BY_VALUE[n.value];
  return n.ok ? '' : String(raw).trim();
}

/**
 * Value to put in a gender dropdown: the stored value when recognised, '' when blank.
 * An unrecognised legacy value is kept as-is so validation asks the user to choose, rather than silently clearing it.
 * @param {unknown} raw
 */
export function genderFormValue(raw) {
  const n = normalizeGender(raw);
  if (n.value) return n.value;
  return n.ok ? '' : String(raw).trim();
}
