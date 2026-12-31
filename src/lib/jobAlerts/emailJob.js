/**
 * The post-response email job for one approval event.
 *
 * Properties (requirements FR-23, FR-27, FR-32, FR-33):
 *  - runs at most once per event (start marker) and attempts each recipient at most once (unique attempt key);
 *  - starts no new recipient after EMAIL_START_LIMIT_MS;
 *  - each send gets an AbortController. When SEND_HARD_CAP_MS passes, the provider request is CANCELLED (not just
 *    abandoned) and the mailer refuses to start a late send (deadlineAt and abort checks run immediately before
 *    dispatch). The attempt becomes `unknown`, its slot stays counted, and it is never retried;
 *  - a backstop timer guarantees the loop makes progress even if the mailer is stuck on a database wait;
 *  - re-validates the recipient immediately before dispatch (buildPreSendCheck);
 *  - never throws.
 */
import { query } from '@/lib/db';
import { isMailQueueReady } from '@/lib/mailQueue/queue';
import { classifySendError } from '@/lib/mailQueue/policy';
import { buildJobAlertEmail, sendJobAlertNotice } from '@/lib/email/sendJobAlertNotice';
import { buildPreSendCheck, claimEmailSlot, settleAttempt } from './claim';
import { jobAlertEmailRuntimeAllowed, readTableReadiness } from './config';
import { CIRCUIT_BREAKER_FAILURES, EMAIL_START_LIMIT_MS, SEND_HARD_CAP_MS } from './limits';

/** Denials that apply to the whole job, not just one recipient. */
const STOP_JOB_ON = new Set([
  'runtime_not_allowed', 'platform_switch_off', 'campus_mode', 'event_cap', 'day_cap', 'capacity', 'capacity_busy',
]);

function bump(map, key) {
  map[key] = (map[key] || 0) + 1;
}

/**
 * @param {{ eventId: string, tenantId: string, userIds: string[], deps?: object, env?: object }} p
 * @returns {Promise<object>} summary (also written to the event's counts)
 */
export async function runEmailJob({ eventId, tenantId, userIds, deps = {}, env = process.env }) {
  const d = {
    now: () => Date.now(),
    claim: claimEmailSlot,
    buildEmail: buildJobAlertEmail,
    sendNotice: sendJobAlertNotice,
    startLimitMs: EMAIL_START_LIMIT_MS,
    sendCapMs: SEND_HARD_CAP_MS,
    backstopExtraMs: 10_000,
    ...deps,
  };
  const summary = { candidates: userIds?.length || 0, attempted: 0, sent: 0, unknown: 0, notSent: 0, skipped: {}, stopped: null };
  try {
    if (!Array.isArray(userIds) || !userIds.length) return summary;
    if (!jobAlertEmailRuntimeAllowed(env)) { summary.stopped = 'runtime_not_allowed'; return summary; }

    // One run per event, ever. A second execution (retry, manual re-run) gets no row and stops.
    const started = await query(
      `UPDATE job_alert_events SET email_job_started_at = NOW()
       WHERE id = $1::uuid AND email_job_started_at IS NULL RETURNING id`,
      [eventId],
    );
    if (!started.rows[0]) { summary.stopped = 'already_started'; return summary; }

    const ready = await readTableReadiness();
    if (!ready.migration133 || !ready.migration134 || !(await isMailQueueReady())) {
      summary.stopped = 'capacity_mechanism_missing';
      return await finish(eventId, summary);
    }

    let email;
    try {
      email = await d.buildEmail(env);
    } catch (e) {
      summary.stopped = e?.code === 'JOB_ALERT_NO_ORIGIN' ? 'no_origin' : 'render_failed';
      return await finish(eventId, summary);
    }

    const startedAt = d.now();
    let consecutiveFailures = 0;
    for (const userId of userIds) {
      if (d.now() - startedAt > d.startLimitMs) { summary.stopped = 'time_budget'; break; }
      if (consecutiveFailures >= CIRCUIT_BREAKER_FAILURES) { summary.stopped = 'circuit_open'; break; }

      const claim = await d.claim({ eventId, tenantId, userId });
      if (!claim.granted) {
        const reason = claim.denied || 'denied';
        bump(summary.skipped, reason);
        if (STOP_JOB_ON.has(reason)) { summary.stopped = reason; break; }
        if (reason === 'claim_error') consecutiveFailures += 1;
        continue;
      }

      summary.attempted += 1;
      const controller = new AbortController();
      const deadlineAt = d.now() + d.sendCapMs;
      const timer = setTimeout(() => controller.abort(), d.sendCapMs);
      timer.unref?.();
      let backstopTimer;
      const backstop = new Promise((resolve) => {
        backstopTimer = setTimeout(() => resolve({ backstop: true }), d.sendCapMs + d.backstopExtraMs);
        backstopTimer.unref?.();
      });
      let result = null;
      let error = null;
      const sendPromise = Promise.resolve().then(() => d.sendNotice({
        to: claim.address,
        userId,
        email,
        reservedSlotId: claim.slotId,
        abortSignal: controller.signal,
        deadlineAt,
        preSendCheck: buildPreSendCheck({ userId, tenantId, address: claim.address, env }),
      }));
      // If the backstop wins, a later rejection from the abandoned send must not become an unhandled rejection.
      sendPromise.catch(() => {});
      try {
        result = await Promise.race([sendPromise, backstop]);
      } catch (e) {
        error = e;
      } finally {
        clearTimeout(timer);
        clearTimeout(backstopTimer);
      }

      if (result?.backstop) {
        // The mailer is still running; the abort already cancelled any provider request. Treat as unknown.
        controller.abort();
        await settleAttempt(claim.attemptId, 'unknown', 'send_cap');
        summary.unknown += 1;
        consecutiveFailures += 1;
      } else if (error) {
        const uncertain = controller.signal.aborted || classifySendError(error) === 'uncertain';
        await settleAttempt(claim.attemptId, uncertain ? 'unknown' : 'not_sent', uncertain ? 'send_uncertain' : `send_failed:${error.code || 'error'}`);
        if (uncertain) summary.unknown += 1; else summary.notSent += 1;
        consecutiveFailures += 1;
      } else if (result?.sent) {
        await settleAttempt(claim.attemptId, 'sent', null);
        summary.sent += 1;
        consecutiveFailures = 0;
      } else {
        const reason = result?.reason || 'skipped';
        await settleAttempt(claim.attemptId, 'not_sent', reason);
        summary.notSent += 1;
        bump(summary.skipped, reason);
        if (reason === 'provider_not_configured' || reason === 'capacity_mechanism_missing') { summary.stopped = reason; break; }
        if (['revalidation_platform_switch_off', 'revalidation_campus_mode', 'revalidation_runtime_not_allowed'].includes(reason)) {
          summary.stopped = reason.replace('revalidation_', '');
          break;
        }
      }
    }
    return await finish(eventId, summary);
  } catch (e) {
    console.error('[job-alerts] email job failed:', e?.message);
    summary.stopped = summary.stopped || 'job_error';
    return summary;
  }
}

async function finish(eventId, summary) {
  try {
    await query(
      `UPDATE job_alert_events SET counts = counts || $2::jsonb WHERE id = $1::uuid`,
      [eventId, JSON.stringify({ email: summary })],
    );
  } catch (e) {
    console.error('[job-alerts] email counts not saved:', e?.message);
  }
  return summary;
}
