/**
 * The single entry point called by the college approval routes after an approval commits.
 *
 *   state read failed       -> do nothing at all (no legacy broadcast, no alert, no email)
 *   not installed / Off     -> today's behaviour: the legacy broadcast (postings only; drives had none)
 *   On                      -> cutover decision, targeted in-app alerts, then (maybe) the post-response email job
 *
 * The legacy callback is awaited and its errors propagate, exactly as before. The new path never throws.
 */
import { query } from '@/lib/db';
import { writePlatformErrorLog } from '@/lib/platformErrorLog';
import { readJobAlertState, jobAlertEmailRuntimeAllowed } from './config';
import { decideCutover } from './cutover';
import { loadOpenOpportunity, selectRecipients } from './recipients';
import { buildAlertContent, createAlerts } from './deliver';
import { runEmailJob } from './emailJob';

async function markEvent(eventId, status, counts) {
  try {
    await query(
      `UPDATE job_alert_events SET status = $2, counts = counts || $3::jsonb, completed_at = NOW() WHERE id = $1::uuid`,
      [eventId, status, JSON.stringify(counts || {})],
    );
  } catch (e) {
    console.error('[job-alerts] event not updated:', e?.message);
  }
}

async function scheduleAfterResponse(task, deps) {
  if (deps.after) return deps.after(task);
  try {
    const { after } = await import('next/server');
    after(task);
  } catch (e) {
    // Outside a request (scripts, some tests) there is nothing to schedule on. The alerts are already stored.
    console.error('[job-alerts] email job not scheduled:', e?.message);
  }
}

/**
 * @param {{
 *   tenantId: string, kind: string | null, opportunityId: string, approvedAt?: Date | string | null,
 *   jobType?: string, title: string, legacy?: () => Promise<void>, deps?: object, env?: object,
 * }} p
 * @returns {Promise<{ path: 'none' | 'legacy' | 'new', reason?: string, eventId?: string, alerted?: number, skipped?: object }>}
 */
export async function handleApproval({
  tenantId, kind, opportunityId, approvedAt = null, jobType = '', title, legacy = null, deps = {}, env = process.env,
}) {
  const runLegacy = async () => {
    if (typeof legacy === 'function') {
      await legacy();
      return { path: 'legacy' };
    }
    return { path: 'none', reason: 'no_legacy_for_this_event' };
  };

  const state = await readJobAlertState(tenantId);
  if (state.kind === 'error') return { path: 'none', reason: 'state_read_failed' };
  if (state.kind === 'not_installed' || state.mode === 'off') return runLegacy();
  if (!kind) return runLegacy();

  let eventId = null;
  try {
    const opened = await loadOpenOpportunity({ kind, opportunityId, tenantId });
    const newnessAt = opened.ok ? (kind === 'drive' ? opened.opportunity.createdAt : (opened.opportunity.publishedAt || opened.opportunity.createdAt)) : null;
    const decision = await decideCutover({
      state, tenantId, kind, opportunityId, approvedAt, jobType, title: opened.ok ? opened.opportunity.title : title, newnessAt,
    });
    if (decision.action === 'skip') return { path: 'new', reason: decision.reason, alerted: 0 };
    eventId = decision.eventId;

    if (!opened.ok) {
      await markEvent(eventId, 'skipped', { reason: opened.reason });
      return { path: 'new', reason: opened.reason, eventId, alerted: 0 };
    }

    const { candidates, userIds, skipped } = await selectRecipients({ kind, opportunity: opened.opportunity, tenantId });
    const content = buildAlertContent(kind, { title: opened.opportunity.title, companyName: opened.opportunity.companyName });
    const alertedIds = await createAlerts({ eventId, kind, opportunityId, userIds, content });
    const counts = { candidates, selected: userIds.length, alerted: alertedIds.length, skipped };
    await markEvent(eventId, 'done', counts);

    const emailMode = state.mode === 'in_app_and_email';
    if (emailMode && alertedIds.length && jobAlertEmailRuntimeAllowed(env)) {
      await scheduleAfterResponse(() => runEmailJob({ eventId, tenantId, userIds: alertedIds, deps: deps.emailJob, env }), deps);
    }
    return { path: 'new', eventId, alerted: alertedIds.length, skipped, candidates };
  } catch (e) {
    console.error('[job-alerts] approval handling failed:', e?.message);
    if (eventId) await markEvent(eventId, 'error', { error: String(e?.message || e).slice(0, 200) });
    try {
      await writePlatformErrorLog({
        context: 'job_alerts_approval',
        severity: 'error',
        statusCode: 500,
        error: e,
        userMessage: 'Job alert generation failed after approval. The approval itself was saved.',
        details: { tenantId, kind, opportunityId },
      });
    } catch { /* logging must never break the approval */ }
    return { path: 'new', reason: 'error', eventId };
  }
}
