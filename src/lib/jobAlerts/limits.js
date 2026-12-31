/**
 * Constants for Instant Job Alerts. The timeline numbers are tied to the explicit `maxDuration` that the
 * three college approval routes export (see ROUTE_MAX_DURATION_S and the bounds test).
 */

/** Mail context used for every job-alert email. Policy flags live in mailQueue/policy.js. */
export const JOB_ALERT_CONTEXT = 'job_alert_notice';

/** Alert emails per approval, per database day across the app, and the total-usage ceiling for this context only. */
export const PER_APPROVAL_EMAIL_CAP = 10;
export const PER_DAY_EMAIL_CAP = 10;
export const TOTAL_USAGE_CEILING = 15;

/** One email per recipient per rolling window. */
export const USER_WINDOW_HOURS = 24;

/** Consecutive failed sends after which the job stops. */
export const CIRCUIT_BREAKER_FAILURES = 3;

/** Timeouts applied inside the capacity transaction (single-connection pools must not wait long). */
export const CLAIM_LOCK_TIMEOUT_MS = 3000;
export const CLAIM_STATEMENT_TIMEOUT_MS = 5000;

/** Explicit function duration exported by the three college approval routes. */
export const ROUTE_MAX_DURATION_S = 120;

/** After this long no new recipient is started. */
export const EMAIL_START_LIMIT_MS = 20_000;

/** Each send is aborted (the request is cancelled, not just abandoned) after this long. */
export const SEND_HARD_CAP_MS = 35_000;

/**
 * Worst-case timeline (estimate, not a guarantee). Each database statement can wait up to the 10 s pool
 * connection timeout when the single connection is busy.
 */
export const TIMELINE_MS = {
  requestBeforeResponse: 10_000,
  startLimit: EMAIL_START_LIMIT_MS,
  claim: CLAIM_LOCK_TIMEOUT_MS + 10_000,
  send: SEND_HARD_CAP_MS,
  settle: 10_000,
};

export const TIMELINE_MARGIN_MS = 30_000;

export function worstCaseMs() {
  return Object.values(TIMELINE_MS).reduce((a, b) => a + b, 0);
}

/** Opportunity kinds stored in job_alert_events and job_alert_deliveries. */
export const OPPORTUNITY_KINDS = ['drive', 'internship', 'project', 'hackathon', 'alumni_job'];

/** Modes a Super Admin can set per campus. */
export const JOB_ALERT_MODES = ['off', 'in_app', 'in_app_and_email'];

/** Key inside platform_settings.settings. Absent means disabled. */
export const PLATFORM_EMAIL_SWITCH_KEY = 'jobAlertEmailEnabled';
