/** Which emails wait in the queue, in what order, and for how long. Lower priority numbers go first. */

export const PRIORITY = { CRITICAL: 10, URGENT: 15, HIGH: 20, IMPORTANT: 30, NORMAL: 50, LOW: 70 };

export const PRIORITY_LABELS = { 10: 'Critical', 15: 'Critical', 20: 'High', 30: 'Important', 50: 'Normal', 70: 'Low' };

/** Hours an email may wait before it is dropped as expired. */
const TTL_HOURS = { 10: 36, 15: 72, 20: 7 * 24, 30: 5 * 24, 50: 3 * 24, 70: 2 * 24 };

const BY_CONTEXT = {
  password_reset: PRIORITY.CRITICAL,
  email_verification: PRIORITY.URGENT,
  registration_approved: PRIORITY.HIGH,
  college_enrollment_key: PRIORITY.HIGH,
  student_welcome: PRIORITY.HIGH,
  registration_rejected: PRIORITY.IMPORTANT,
  student_formal_offer: PRIORITY.IMPORTANT,
  student_selection: PRIORITY.IMPORTANT,
  interview_invite: PRIORITY.IMPORTANT,
  internship_ppo_confirmed: PRIORITY.IMPORTANT,
  placement_drive_requested: PRIORITY.IMPORTANT,
  placement_drive_approved: PRIORITY.IMPORTANT,
  registration_received: PRIORITY.LOW,
  registration_pending_superadmin: PRIORITY.LOW,
  student_registration_received: PRIORITY.LOW,
  student_registration_college_admin: PRIORITY.LOW,
  student_application_submitted: PRIORITY.LOW,
  college_bulk_student_notify: PRIORITY.LOW,
  college_student_bulk_import: PRIORITY.LOW,
  user_data_export: PRIORITY.LOW,
  job_alert_notice: PRIORITY.LOW,
};

/**
 * Contexts with stricter send rules than ordinary mail. Everything else keeps today's behaviour.
 * noSmtpFallback        never fall back to SMTP after a provider failure
 * requireZepto          send only through the ZeptoMail API; skip when it is not configured
 * keepSlotOnUncertain   an uncertain outcome keeps its capacity slot counted instead of releasing it
 * exactRecipientOnly    skip when any redirect, override or guard would change the recipient
 */
const STRICT_CONTEXTS = {
  job_alert_notice: { noSmtpFallback: true, requireZepto: true, keepSlotOnUncertain: true, exactRecipientOnly: true },
};

/**
 * These callers tell the sender the email did not go out, or keep their own record of what was sent.
 * Queueing them as well would send twice when the sender tries again.
 */
const NOT_QUEUED = new Set([
  'login_support',
  'student_opportunity_share',
  'admin_placement_listing_share',
  'employer_interview_slot',
  'guest_confirmation',
  'sponsorship_donation_receipt',
  'sponsorship_donation_receipt_auto',
  'job_alert_notice',
]);

/** One live email per account for these. A newer link replaces an older waiting one. */
const PER_ACCOUNT = new Set([
  'password_reset', 'email_verification', 'registration_approved', 'registration_rejected',
  'college_enrollment_key', 'student_welcome', 'registration_received',
]);
const REPLACEABLE = new Set(['password_reset', 'email_verification', 'student_welcome', 'college_enrollment_key']);

export const MAX_RETRIES = 5;
const BACKOFF_MINUTES = [5, 30, 120, 360, 720];
export const LEASE_MINUTES = 10;
export const MAX_CONSECUTIVE_FAILURES = 3;

export function mailPolicy(context) {
  const c = String(context || 'unspecified');
  const priority = BY_CONTEXT[c] ?? PRIORITY.NORMAL;
  const queueable = !NOT_QUEUED.has(c) && !c.endsWith('_yop_copy') && !c.startsWith('college_onboarding_setup');
  return {
    context: c.slice(0, 80),
    priority,
    queueable,
    // Only account emails whose callers handle a queued result are queued after a failed first send.
    queueOnFailure: queueable && priority <= PRIORITY.HIGH,
    perAccount: PER_ACCOUNT.has(c),
    replaceable: REPLACEABLE.has(c),
    ttlHours: TTL_HOURS[priority],
    noSmtpFallback: Boolean(STRICT_CONTEXTS[c]?.noSmtpFallback),
    requireZepto: Boolean(STRICT_CONTEXTS[c]?.requireZepto),
    keepSlotOnUncertain: Boolean(STRICT_CONTEXTS[c]?.keepSlotOnUncertain),
    exactRecipientOnly: Boolean(STRICT_CONTEXTS[c]?.exactRecipientOnly),
  };
}

export function backoffMinutes(retryCount) {
  return BACKOFF_MINUTES[Math.min(Math.max(retryCount, 1), BACKOFF_MINUTES.length) - 1];
}

export function allowanceFor(limit) {
  return limit == null ? Infinity : limit;
}

const UNCERTAIN = new Set(['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'ESOCKET', 'EPIPE', 'ETIME', 'ERR_SOCKET_TIMEOUT', 'ECONNECTION', 'ERR_NETWORK']);
const NOT_SENT = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EDNS', 'EAUTH', 'ENOAUTH', 'EHOSTUNREACH', 'ENETUNREACH']);

/**
 * 'uncertain' — the provider may have accepted the email; never resend automatically.
 * 'transient' — certainly not sent; try again later.
 * 'permanent' — certainly not sent and retrying will not help.
 */
export function classifySendError(err, provider = err?.mailProvider) {
  if (!err) return 'uncertain';
  if (err.mailOutcome) return err.mailOutcome;
  const code = String(err.code || '');
  const status = Number(err.responseCode) || Number(/^HTTP_(\d+)/.exec(code)?.[1]) || 0;
  const message = String(err.message || '');

  if (provider === 'smtp') {
    if (code === 'EAUTH' || code === 'ENOAUTH' || code === 'EDNS') return 'transient';
    if (status >= 400 && status < 500) return 'transient';
    if (status >= 500) return 'permanent';
    if (code === 'EENVELOPE' || code === 'EMESSAGE') return 'permanent';
    return /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|Greeting never received|Connection timeout/i.test(message) ? 'transient' : 'uncertain';
  }
  if (NOT_SENT.has(code)) return 'transient';
  if (status >= 500 || status === 408) return 'uncertain';
  if (status === 429 || status === 401 || status === 403) return 'transient';
  if (status >= 400) return 'permanent';
  if (UNCERTAIN.has(code) || /time(d)?\s?out|socket hang up|aborted/i.test(message)) return 'uncertain';
  return 'uncertain';
}

/** Provider wording safe to show on screen. */
export function describeSendError(err) {
  const text = String(err?.message || 'The email could not be sent.')
    .replace(/zepto\s?mail|zepto|zoho|gmail(\s?smtp)?/gi, 'email provider')
    .replace(/token=[^\s&"']+/gi, 'token=…');
  return text.slice(0, 300);
}
