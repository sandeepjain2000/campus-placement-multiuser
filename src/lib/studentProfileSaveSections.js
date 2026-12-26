/**
 * Student profile: which fields each section saves (partial saves). Client-safe, no database.
 *
 * Each section's Save sends only its own fields. The API keeps every other field as stored, and checks only the
 * rules for the fields it received, so an unfinished or invalid section (e.g. expected salary) never blocks saving
 * another one (e.g. the mobile number). College-controlled fields are never part of a student save.
 */

/** Every field a student may save, in the API (camelCase) shape returned by GET /api/student/profile. */
export const STUDENT_PROFILE_SAVE_KEYS = Object.freeze([
  'tenthPercentage',
  'twelfthPercentage',
  'diplomaPercentage',
  'backlogsActive',
  'backlogsHistory',
  'educationDetails',
  'gender',
  'bio',
  'skills',
  'expectedSalaryMin',
  'expectedSalaryMax',
  'preferredLocations',
  'preferredJobTitles',
  'preferredWorkModes',
  'preferredJobTypes',
  'willingToRelocate',
  'willingToTravel',
  'profileLinks',
  'phones',
  'emails',
  'communicationEmail',
  'address',
  'projects',
  'internships',
  'otherWork',
  'workExperience',
  'responsibilities',
  'accomplishments',
  'volunteering',
  'extracurriculars',
]);

/** Section (profile tab, or "header" for the summary card) → the fields its Save sends. */
export const STUDENT_PROFILE_SECTION_KEYS = Object.freeze({
  header: Object.freeze(['communicationEmail', 'emails', 'phones']),
  academics: Object.freeze([
    'tenthPercentage',
    'twelfthPercentage',
    'diplomaPercentage',
    'backlogsActive',
    'backlogsHistory',
    'educationDetails',
    'gender',
  ]),
  contact: Object.freeze(['communicationEmail', 'emails', 'phones', 'address']),
  skills: Object.freeze(['skills']),
  projects: Object.freeze(['projects']),
  internships: Object.freeze(['internships', 'workExperience']),
  otherWork: Object.freeze(['otherWork']),
  activities: Object.freeze(['responsibilities', 'accomplishments', 'volunteering', 'extracurriculars']),
  preferences: Object.freeze(['expectedSalaryMin', 'expectedSalaryMax', 'preferredLocations', 'preferredJobTitles', 'preferredWorkModes', 'preferredJobTypes', 'willingToRelocate', 'willingToTravel']),
  links: Object.freeze(['profileLinks']),
  about: Object.freeze(['bio']),
});

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/**
 * The save fields of one section from a profile object. Unknown section → all save fields (old full save).
 * @param {Record<string, unknown>} profile
 * @param {string | null | undefined} section
 */
export function pickStudentProfileSection(profile, section) {
  const keys = STUDENT_PROFILE_SECTION_KEYS[section] || STUDENT_PROFILE_SAVE_KEYS;
  const out = {};
  for (const key of keys) {
    if (profile && has(profile, key)) out[key] = profile[key];
  }
  return out;
}

/** Only the save fields that are present in a request body (others are left as stored). */
export function pickStudentProfileSaveFields(body) {
  const out = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return out;
  for (const key of STUDENT_PROFILE_SAVE_KEYS) {
    if (has(body, key)) out[key] = body[key];
  }
  return out;
}

/**
 * Expected salary "not set". The profile API shows a missing salary as 0, so 0 (or blank) means not set; it is
 * neither an error nor stored as 0.
 */
export function salaryOrBlank(value) {
  if (value === '' || value == null) return '';
  const n = Number(value);
  return Number.isFinite(n) && n === 0 ? '' : value;
}
