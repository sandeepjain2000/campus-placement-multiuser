import { renderEmail } from '@/lib/email/emailService';
import { appOrigin } from '@/lib/email/appOrigin';
import { JobAlertNoticeEmail } from '@/lib/email/templates/JobAlertNoticeEmail';
import { JOB_ALERT_CONTEXT } from '@/lib/jobAlerts/limits';

/** Fixed path. The link is never built from request input. */
export const JOB_ALERT_LINK_PATH = '/dashboard/alerts';
export const JOB_ALERT_SUBJECT = 'You have new alerts on PlacementHub';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * The configured origin when it is safe to put in an email: https, or http only under the isolated test setup.
 * @returns {string} '' when there is no usable origin
 */
export function jobAlertOrigin(env = process.env) {
  const origin = appOrigin();
  if (!origin) return '';
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:') return origin;
    if (u.protocol === 'http:' && env.JOB_ALERT_EMAIL_ISOLATED_TEST === '1' && LOCAL_HOSTS.has(u.hostname)) return origin;
  } catch {
    /* fall through */
  }
  return '';
}

/**
 * Render the one generic email used for every recipient of a job. Done once, before any capacity is claimed,
 * so a render failure can never leave a claimed slot behind.
 * @returns {Promise<{ subject: string, html: string, text: string, link: string }>}
 */
export async function buildJobAlertEmail(env = process.env) {
  const origin = jobAlertOrigin(env);
  if (!origin) {
    const err = new Error('No valid https app origin is configured for job alert email.');
    err.code = 'JOB_ALERT_NO_ORIGIN';
    throw err;
  }
  const link = `${origin}${JOB_ALERT_LINK_PATH}`;
  const { html, text } = await renderEmail(JobAlertNoticeEmail, { alertsLink: link });
  return { subject: JOB_ALERT_SUBJECT, html, text, link };
}

/**
 * Hand one email to the mailer with a slot the caller already reserved.
 * - `to` is the exact login address the caller validated. `skipCommunicationRouting` keeps it, and the
 *   job-alert mail policy skips rather than redirect if anything would change the recipient.
 * - `queue.skip` keeps it out of the retry queue. Attempted once.
 * @param {{ to: string, userId: string, email: { subject: string, html: string, text: string }, reservedSlotId: string,
 *           abortSignal?: AbortSignal, deadlineAt?: number, preSendCheck?: () => Promise<{ok: boolean, reason?: string}>,
 *           sendMailFn?: Function }} p
 */
export async function sendJobAlertNotice({ to, userId, email, reservedSlotId, abortSignal, deadlineAt, preSendCheck, sendMailFn }) {
  const sendMail = sendMailFn || (await import('@/lib/mailer')).sendMail;
  return sendMail({
    to,
    subject: email.subject,
    html: email.html,
    text: email.text,
    context: JOB_ALERT_CONTEXT,
    recipientUserId: userId,
    skipCommunicationRouting: true,
    queue: { skip: true, reservedSlotId, abortSignal, deadlineAt, preSendCheck },
  });
}
