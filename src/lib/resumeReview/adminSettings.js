/**
 * SuperAdmin CV Review settings: input validation, status view and fixed reason texts (requirements R12,
 * design §15.4). Pure and client-safe (no database, no env, no key).
 */

export const RESUME_REVIEW_SETTINGS_RANGES = Object.freeze({
  perHour: [1, 100],
  perDay: [1, 500],
  tokenBudget: [1_000, 100_000_000],
});

/** Fixed, student-data-free texts for every reason code (design §15.3). */
export const RESUME_REVIEW_REASON_TEXT = Object.freeze({
  feature_emergency_off: 'Switched off by the emergency switch on the server (RESUME_REVIEW_ENABLED). Only the platform owner can clear it.',
  feature_admin_off: 'Switched off here.',
  feature_off: 'CV review is off, so AI-enhanced review is off too.',
  ai_emergency_off: 'New AI requests are stopped by the emergency switch on the server (RESUME_REVIEW_AI_ENABLED).',
  ai_admin_off: 'AI-enhanced review is switched off here.',
  ai_no_key: 'The AI provider key is not configured on the server.',
  ai_notice_not_approved: 'The current consent notice has not been approved. Approve this notice here to allow new AI requests.',
});

const ALLOWANCE_FIELDS = Object.freeze([
  ['localPerHour', 'perHour', 'Local reviews per hour'],
  ['localPerDay', 'perDay', 'Local reviews per day'],
  ['aiPerHour', 'perHour', 'AI reviews per hour'],
  ['aiPerDay', 'perDay', 'AI reviews per day'],
]);

/**
 * Validate a PATCH body. Every field is required so a save can never silently reset a value.
 * @returns {{ ok: true, value: object } | { ok: false, errors: Record<string, string> }}
 */
export function validateResumeReviewSettingsInput(body) {
  const errors = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, errors: { body: 'Invalid request.' } };
  const value = {};
  for (const key of ['enabled', 'aiEnabled']) {
    if (typeof body[key] !== 'boolean') errors[key] = 'Must be on or off.';
    else value[key] = body[key];
  }
  for (const [key, range, label] of ALLOWANCE_FIELDS) {
    const [min, max] = RESUME_REVIEW_SETTINGS_RANGES[range];
    const n = typeof body[key] === 'string' && body[key].trim() !== '' ? Number(body[key]) : body[key];
    if (!Number.isInteger(n) || n < min || n > max) errors[key] = `${label} must be a whole number from ${min} to ${max}.`;
    else value[key] = n;
  }
  if (!errors.localPerDay && !errors.localPerHour && value.localPerDay < value.localPerHour) {
    errors.localPerDay = 'Local reviews per day cannot be lower than per hour.';
  }
  if (!errors.aiPerDay && !errors.aiPerHour && value.aiPerDay < value.aiPerHour) {
    errors.aiPerDay = 'AI reviews per day cannot be lower than per hour.';
  }
  const rawBudget = body.aiDailyTokenBudget;
  if (rawBudget == null || rawBudget === '') {
    value.aiDailyTokenBudget = null;
  } else {
    const [min, max] = RESUME_REVIEW_SETTINGS_RANGES.tokenBudget;
    const n = typeof rawBudget === 'string' ? Number(rawBudget.trim()) : rawBudget;
    if (!Number.isInteger(n) || n < min || n > max) {
      errors.aiDailyTokenBudget = `The daily AI token budget must be blank (no cap) or a whole number from ${min.toLocaleString('en-IN')} to ${max.toLocaleString('en-IN')}.`;
    } else value.aiDailyTokenBudget = n;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

/**
 * Status view for the tab from an effective config. Never includes the key, CV data or student data.
 * @param {object} effective  result of resolveResumeReviewConfig
 */
export function buildResumeReviewAdminStatus(effective) {
  const reasons = (codes) => codes.map((code) => ({ code, text: RESUME_REVIEW_REASON_TEXT[code] || code }));
  return {
    local: { on: Boolean(effective.enabled), reasons: reasons(effective.reasons?.feature || []) },
    ai: { on: Boolean(effective.aiEnabled), reasons: reasons(effective.reasons?.ai || []) },
    restrictions: {
      featureEmergencyOff: Boolean(effective.env?.featureEmergencyOff),
      aiEmergencyOff: Boolean(effective.env?.aiEmergencyOff),
      keyPresent: Boolean(effective.env?.keyPlausible),
      currentNoticeVersion: effective.currentNoticeVersion,
      currentNoticeApproved: Boolean(effective.approvedNoticeVersions?.includes(effective.currentNoticeVersion)),
      currentNoticeApprovedByAdmin: Boolean(effective.adminNoticeVersions?.includes(effective.currentNoticeVersion)),
      currentNoticeApprovedByEnv: Boolean(effective.envNoticeVersions?.includes(effective.currentNoticeVersion)),
      approvedNoticeCount: effective.approvedNoticeVersions?.length || 0,
    },
    settingsCacheSeconds: 30,
  };
}
