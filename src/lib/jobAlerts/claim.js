/**
 * Email eligibility, the atomic capacity claim and attempt settlement.
 *
 * Connection safety (design 8.1): everything passed to `reserveSlot` as `guard` / `onGranted` runs inside the
 * capacity transaction and uses ONLY the transaction client. Nothing here calls the global pool inside it.
 *
 * The same eligibility function is used twice: inside the claim transaction, and again immediately before the
 * provider call (`buildPreSendCheck`), so a switch turned off or an address changed in between stops the send.
 */
import { query } from '@/lib/db';
import { reserveSlot } from '@/lib/mailQueue/queue';
import { isBounceRiskOrDemoLoginAddress } from '@/lib/demoMailSafe';
import { isZeptoConfigured } from '@/lib/zeptomail';
import {
  CLAIM_LOCK_TIMEOUT_MS,
  CLAIM_STATEMENT_TIMEOUT_MS,
  JOB_ALERT_CONTEXT,
  PER_APPROVAL_EMAIL_CAP,
  PER_DAY_EMAIL_CAP,
  TOTAL_USAGE_CEILING,
  USER_WINDOW_HOURS,
} from './limits';
import { jobAlertEmailRuntimeAllowed, readJobAlertState, readPlatformEmailSwitch } from './config';
import { hashLoginEmail } from './pilot';

export { hashLoginEmail };

const deny = (reason) => ({ ok: false, reason });


/**
 * Is this user an acceptable job-alert email recipient right now? Reads only; takes the query function to use.
 *
 * @param {(text: string, params?: unknown[]) => Promise<{rows: any[]}>} q the transaction client's query, or the pool's
 * @param {{ userId: string, tenantId: string, expectedAddress?: string | null, env?: object }} p
 * @returns {Promise<{ ok: true, address: string } | { ok: false, reason: string }>}
 */
export async function evaluateEmailEligibility(q, { userId, tenantId, expectedAddress = null, env = process.env }) {
  if (!jobAlertEmailRuntimeAllowed(env)) return deny('runtime_not_allowed');
  if (!(await readPlatformEmailSwitch(q))) return deny('platform_switch_off');
  const state = await readJobAlertState(tenantId, q);
  if (state.kind !== 'installed' || state.mode !== 'in_app_and_email') return deny('campus_mode');

  const r = await q(
    `SELECT u.email, u.communication_email, u.is_active, u.role, u.email_verified_at,
            sp.archived_at, COALESCE(sp.is_deleted, false) AS profile_deleted,
            p.email_enabled, p.pilot_confirmed_at, p.pilot_email_hash
     FROM users u
     LEFT JOIN student_profiles sp ON sp.user_id = u.id
     LEFT JOIN job_alert_user_prefs p ON p.user_id = u.id
     WHERE u.id = $1::uuid
     LIMIT 1`,
    [userId],
  );
  const u = r.rows[0];
  if (!u) return deny('user_missing');
  if (u.role !== 'student') return deny('not_student');
  if (u.is_active !== true) return deny('account_inactive');
  if (u.archived_at || u.profile_deleted) return deny('profile_inactive');
  if (!u.email_verified_at) return deny('email_not_verified');
  if (u.email_enabled !== true) return deny('email_not_enabled');

  const address = String(u.email || '').trim();
  // Pilot approval applies to the exact login address that is handed to the mailer.
  if (!u.pilot_confirmed_at || !u.pilot_email_hash || u.pilot_email_hash !== hashLoginEmail(address)) return deny('not_pilot');
  if (expectedAddress && String(expectedAddress).trim().toLowerCase() !== address.toLowerCase()) return deny('address_changed');
  const comm = String(u.communication_email || '').trim();
  if (comm && comm.toLowerCase() !== address.toLowerCase()) return deny('communication_address_differs');
  if (isBounceRiskOrDemoLoginAddress(address)) return deny('demo_or_bounce_address');
  return { ok: true, address };
}

/** Caps and the 24 hour rule. Counts claims whose outcome is not a certain non-send, so unknown ones still count. */
async function checkCaps(q, { eventId, userId }) {
  const r = await q(
    `SELECT COUNT(*) FILTER (WHERE event_id = $1::uuid)::int AS per_event,
            COUNT(*) FILTER (WHERE claimed_at >= CURRENT_DATE)::int AS per_day,
            COUNT(*) FILTER (WHERE user_id = $2::uuid AND claimed_at > NOW() - make_interval(hours => $3::int))::int AS per_user
     FROM job_alert_email_attempts
     WHERE outcome IS NULL OR outcome <> 'not_sent'`,
    [eventId, userId, USER_WINDOW_HOURS],
  );
  const c = r.rows[0] || {};
  if ((c.per_event ?? 0) >= PER_APPROVAL_EMAIL_CAP) return deny('event_cap');
  if ((c.per_day ?? 0) >= PER_DAY_EMAIL_CAP) return deny('day_cap');
  if ((c.per_user ?? 0) > 0) return deny('within_24h');
  return { ok: true };
}

/**
 * Claim capacity for one email. One transaction under the existing capacity lock: eligibility, caps, the ceiling
 * (this context only), the slot (created `counted`) and the attempt row are decided together, so two concurrent
 * claims cannot both pass. Never throws.
 *
 * @returns {Promise<{ granted: boolean, denied?: string, slotId?: string | null, attemptId?: string, address?: string }>}
 */
export async function claimEmailSlot({ eventId, tenantId, userId }) {
  let address = null;
  try {
    const res = await reserveSlot(JOB_ALERT_CONTEXT, {
      ceiling: TOTAL_USAGE_CEILING,
      state: 'counted',
      timeoutsMs: { lock: CLAIM_LOCK_TIMEOUT_MS, statement: CLAIM_STATEMENT_TIMEOUT_MS },
      guard: async (client) => {
        const q = client.query.bind(client);
        const e = await evaluateEmailEligibility(q, { userId, tenantId });
        if (!e.ok) return e;
        const caps = await checkCaps(q, { eventId, userId });
        if (!caps.ok) return caps;
        address = e.address;
        return { ok: true };
      },
      onGranted: async (client, slotId) => {
        const ins = await client.query(
          `INSERT INTO job_alert_email_attempts (user_id, event_id, slot_id)
           VALUES ($1::uuid, $2::uuid, $3::uuid)
           ON CONFLICT (event_id, user_id) DO NOTHING
           RETURNING id`,
          [userId, eventId, slotId],
        );
        if (!ins.rows[0]) return { deny: 'already_attempted' };
        return { attemptId: String(ins.rows[0].id) };
      },
    });
    return { ...res, address };
  } catch (e) {
    // Lock timeout (55P03), statement timeout (57014), connection errors: nothing was reserved, nothing is sent.
    console.error('[job-alerts] claim failed:', e?.code || '', e?.message);
    return { granted: false, denied: e?.code === '55P03' || e?.code === '57014' ? 'capacity_busy' : 'claim_error', slotId: null };
  }
}

/**
 * Re-validation immediately before the provider call. Uses the pool (it runs outside any transaction).
 * @returns {() => Promise<{ ok: boolean, reason?: string }>}
 */
export function buildPreSendCheck({ userId, tenantId, address, env = process.env }) {
  return async () => {
    const e = await evaluateEmailEligibility(query, { userId, tenantId, expectedAddress: address, env });
    if (!e.ok) return { ok: false, reason: e.reason };
    if (!isZeptoConfigured()) return { ok: false, reason: 'provider_not_configured' };
    return { ok: true };
  };
}

/** Record the outcome. A row that already has an outcome is left alone. */
export async function settleAttempt(attemptId, outcome, reason = null) {
  if (!attemptId) return;
  try {
    await query(
      `UPDATE job_alert_email_attempts SET outcome = $2, reason = $3, settled_at = NOW()
       WHERE id = $1::uuid AND outcome IS NULL`,
      [attemptId, outcome, reason ? String(reason).slice(0, 60) : null],
    );
  } catch (e) {
    console.error('[job-alerts] attempt not settled:', e?.message);
  }
}
