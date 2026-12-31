/**
 * Durable email queue and daily capacity reservations (migration 133).
 * Every capacity decision runs under one transaction-scoped advisory lock. Sending happens outside
 * any transaction, because serverless pools have a single connection.
 */
import { randomUUID } from 'crypto';
import { query, transaction } from '@/lib/db';
import { getSmtpDailySendLimit } from '@/lib/mailDailyLimit';
import { appOrigin } from '@/lib/email/appOrigin';
import {
  LEASE_MINUTES, MAX_CONSECUTIVE_FAILURES, MAX_RETRIES, allowanceFor, backoffMinutes,
  classifySendError, describeSendError, mailPolicy,
} from './policy';
import { canStorePayload, fingerprint, openPayload, sealPayload } from './payload';
import { addresses, describeEmail, validateQueuedEmail } from './validate';

const LOCK_SQL = `SELECT pg_advisory_xact_lock(hashtext('mail-queue-capacity'))`;
const RESET_SQL = `(CURRENT_DATE + 1)::timestamptz`;
const LIMIT_REASON = 'Daily email limit reached. Waiting for sending capacity.';
const UNKNOWN_REASON = 'Sending was interrupted and the email may have been delivered. It will not be resent automatically.';

let ready = false;
let checkedAt = 0;

/** False until migration 133 exists; callers then keep the old behaviour. */
export async function isMailQueueReady() {
  if (ready) return true;
  if (Date.now() - checkedAt < 30_000) return false;
  try {
    const r = await query(`SELECT to_regclass('public.mail_send_slots') IS NOT NULL AS ok`);
    ready = r.rows?.[0]?.ok === true;
  } catch {
    ready = false;
  }
  checkedAt = Date.now();
  return ready;
}

export function resetMailQueueReadiness() {
  ready = false;
  checkedAt = 0;
}

/** Local development shares the Vercel database, so each host only sends what it queued. */
export function mailQueueScope() {
  // VERCEL_URL changes with every deployment, so Vercel uses a fixed name.
  if (process.env.VERCEL) return `vercel:${process.env.VERCEL_ENV || 'production'}`;
  try {
    return new URL(appOrigin()).host.toLowerCase();
  } catch {
    return 'default';
  }
}

export function isMailQueueWorkerEnabled() {
  const flag = String(process.env.MAIL_QUEUE_WORKER || '').trim().toLowerCase();
  if (flag === 'off') return false;
  if (flag === 'on') return true;
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') return false;
  return process.env.NODE_ENV === 'production';
}

const DUE_SQL = `q.status = 'pending' AND q.scope = $1 AND q.expires_at > NOW()
  AND (q.next_attempt_at <= NOW() OR (q.waiting_for_capacity AND $2::boolean))`;

async function usedToday(client) {
  const r = await client.query(
    `SELECT (SELECT COUNT(*) FROM mail_delivery_logs WHERE status = 'sent' AND created_at >= CURRENT_DATE)::int AS sent,
            (SELECT COUNT(*) FROM mail_send_slots WHERE created_at >= CURRENT_DATE
               AND (state = 'counted' OR created_at > NOW() - make_interval(mins => $1)))::int AS held,
            ${RESET_SQL} AS resets_at`, [LEASE_MINUTES]);
  const { sent, held, resets_at: resetsAt } = r.rows[0];
  return { sent, used: sent + held, resetsAt };
}

export async function getCapacity() {
  const limit = getSmtpDailySendLimit();
  const c = await usedToday({ query });
  return { limit, sentToday: c.sent, used: c.used, resetsAt: c.resetsAt };
}

class CapacityDenied extends Error {
  constructor(reason) {
    super(String(reason));
    this.denied = String(reason);
  }
}

function wholeMs(value, name) {
  if (!Number.isInteger(value) || value < 1 || value > 600_000) throw new Error(`${name} must be a whole number of milliseconds`);
  return value;
}

/**
 * Reserve one slot for an immediate send. Due queued emails of the same or higher priority keep
 * their share, so a new email cannot overtake them.
 *
 * Optional behaviour (used only by the job-alert email context; every other caller passes nothing):
 *   ceiling     lower total-usage limit for THIS context only. Other contexts keep the daily limit.
 *   state       'held' (default, expires after the lease) or 'counted' (counts for the whole day).
 *   timeoutsMs  { lock, statement } applied with SET LOCAL before the lock is taken.
 *   guard       async (client, usage) => ({ ok: true } | { ok: false, reason }), run inside the lock.
 *   onGranted   async (client, slotId, usage) => (null | { deny: reason } | extra fields), run in the same
 *               transaction as the slot insert. A deny rolls the whole reservation back.
 * Everything inside the callbacks must use the transaction client (single-connection pools).
 */
export async function reserveSlot(context, opts = {}) {
  const { ceiling = null, state = 'held', guard = null, onGranted = null, timeoutsMs = null } = opts;
  const limit = getSmtpDailySendLimit();
  const { priority } = mailPolicy(context);
  try {
    return await transaction(async (client) => {
      if (timeoutsMs) {
        await client.query(`SET LOCAL lock_timeout = ${wholeMs(timeoutsMs.lock, 'lock timeout')}`);
        await client.query(`SET LOCAL statement_timeout = ${wholeMs(timeoutsMs.statement, 'statement timeout')}`);
      }
      await client.query(LOCK_SQL);
      const c = await usedToday(client);
      const ahead = !isMailQueueWorkerEnabled() ? 0 : (await client.query(
        `SELECT COUNT(*)::int AS n FROM mail_queue q WHERE ${DUE_SQL} AND q.priority <= $3`,
        [mailQueueScope(), true, priority])).rows[0].n;
      const cap = ceiling == null ? allowanceFor(limit) : Math.min(allowanceFor(limit), ceiling);
      const allowed = c.used + ahead < cap;
      const base = { limit, sentToday: c.used, resetsAt: c.resetsAt, ahead };
      if (!allowed) return { ...base, granted: false, slotId: null, denied: 'capacity' };
      if (guard) {
        const g = await guard(client, c);
        if (!g?.ok) return { ...base, granted: false, slotId: null, denied: g?.reason || 'guard' };
      }
      if (limit == null && ceiling == null) return { ...base, granted: true, slotId: null };
      const slotId = state === 'counted'
        ? (await client.query(`INSERT INTO mail_send_slots (state) VALUES ('counted') RETURNING id`)).rows[0].id
        : (await client.query(`INSERT INTO mail_send_slots DEFAULT VALUES RETURNING id`)).rows[0].id;
      let extra = null;
      if (onGranted) {
        extra = await onGranted(client, slotId, c);
        if (extra?.deny) throw new CapacityDenied(extra.deny);
      }
      return { ...base, granted: true, slotId, ...(extra || {}) };
    });
  } catch (e) {
    if (e instanceof CapacityDenied) return { granted: false, slotId: null, denied: e.denied, limit };
    throw e;
  }
}

/** Free a reservation, or keep it counted for today when no 'sent' log row records the email. */
export async function settleSlot(slotId, { keepCounted = false } = {}) {
  if (!slotId) return;
  try {
    await query(keepCounted
      ? `UPDATE mail_send_slots SET state = 'counted' WHERE id = $1`
      : `DELETE FROM mail_send_slots WHERE id = $1`, [slotId]);
  } catch (e) {
    console.warn('[mail-queue] slot not settled:', e.message);
  }
}

export async function linkLog(logId, queueId, claimId = null) {
  if (!logId || !queueId) return;
  try {
    await query(`INSERT INTO mail_queue_logs (log_id, queue_id, claim_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [logId, queueId, claimId]);
  } catch (e) {
    console.warn('[mail-queue] log not linked:', e.message);
  }
}

function storable(opts) {
  const out = {};
  for (const k of ['to', 'subject', 'text', 'html', 'context', 'userId', 'recipientUserId', 'replyTo',
    'skipCommunicationRouting', 'skipRecipientRedirect', 'alsoDeliverTo']) {
    if (opts[k] !== undefined && opts[k] !== null) out[k] = opts[k];
  }
  return out;
}

export function keysFor(opts, policy, accountId, validation) {
  const to = addresses(opts.to).sort().join(',');
  const contentKey = fingerprint(JSON.stringify([policy.context, to, opts.subject || '', opts.text || opts.html || '']));
  let dedupeKey = `c:${contentKey}`;
  if (policy.perAccount && accountId) dedupeKey = `a:${policy.context}:${accountId}`;
  else if (validation?.offerId) dedupeKey = `o:${policy.context}:${validation.offerId}`;
  return { contentKey, dedupeKey };
}

/**
 * Store an email for later. Returns null when it cannot be queued.
 * @param {{ code: string, reason?: string, nextAttemptAt?: Date, waiting?: boolean, logId?: string }} why
 */
export async function enqueueEmail(opts, meta, why) {
  const policy = mailPolicy(opts.context);
  if (!policy.queueable || !canStorePayload() || !addresses(opts.to).length) return null;
  const { accountId, validation } = await describeEmail(opts, meta || {});
  const { contentKey, dedupeKey } = keysFor(opts, policy, accountId, validation);
  const scope = mailQueueScope();
  const payload = sealPayload(storable(opts));
  const recipient = (Array.isArray(opts.to) ? opts.to.join(', ') : String(opts.to)).slice(0, 2000);

  const row = await transaction(async (client) => {
    await client.query(LOCK_SQL);
    const live = (await client.query(
      `SELECT id, status, content_key, next_attempt_at FROM mail_queue
       WHERE scope = $1 AND dedupe_key = $2 AND status IN ('pending', 'sending', 'unknown') FOR UPDATE`,
      [scope, dedupeKey])).rows[0];
    if (live) {
      const replace = policy.replaceable && live.content_key !== contentKey && live.status !== 'sending';
      if (!replace) return { ...live, duplicate: true };
      await client.query(
        `UPDATE mail_queue SET status = 'cancelled', payload = NULL, next_attempt_at = NULL, waiting_for_capacity = false,
           reason_code = 'superseded', failure_reason = 'Replaced by a newer email of the same kind.', updated_at = NOW()
         WHERE id = $1`, [live.id]);
    }
    return (await client.query(
      `INSERT INTO mail_queue (scope, context, priority, dedupe_key, content_key, recipient, subject, account_user_id,
         validation, payload, max_retries, last_attempt_at, next_attempt_at, waiting_for_capacity, expires_at, reason_code, failure_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, NOW(), COALESCE($12::timestamptz, ${RESET_SQL}), $13,
         NOW() + make_interval(hours => $14), $15, $16)
       RETURNING id, status, next_attempt_at`,
      [scope, policy.context, policy.priority, dedupeKey, contentKey, recipient, String(opts.subject || '').slice(0, 500),
        accountId, JSON.stringify(validation), payload, MAX_RETRIES, why.nextAttemptAt || null, Boolean(why.waiting),
        policy.ttlHours, why.code, why.reason || LIMIT_REASON])).rows[0];
  });
  await linkLog(why.logId, row.id);
  return { id: row.id, status: row.status, nextAttemptAt: row.next_attempt_at, duplicate: Boolean(row.duplicate) };
}

/** After an immediate send, drop a waiting copy that it makes unnecessary. */
export async function cancelSuperseded(opts, meta) {
  const policy = mailPolicy(opts.context);
  if (!policy.queueable || !canStorePayload()) return;
  try {
    const scope = mailQueueScope();
    const any = await query(
      `SELECT 1 FROM mail_queue WHERE scope = $1 AND context = $2 AND status = 'pending' LIMIT 1`, [scope, policy.context]);
    if (!any.rows.length) return;
    const { accountId, validation } = await describeEmail(opts, meta || {});
    const { dedupeKey } = keysFor(opts, policy, accountId, validation);
    await query(
      `UPDATE mail_queue SET status = 'cancelled', payload = NULL, next_attempt_at = NULL, waiting_for_capacity = false,
         reason_code = 'superseded', failure_reason = 'A newer email of the same kind was sent.', updated_at = NOW()
       WHERE scope = $1 AND dedupe_key = $2 AND status = 'pending'`, [scope, dedupeKey]);
  } catch (e) {
    console.warn('[mail-queue] superseded check failed:', e.message);
  }
}

/* ---------- worker ---------- */

async function recoverInterrupted() {
  return transaction(async (client) => {
    await client.query(LOCK_SQL);
    const stale = (await client.query(
      `SELECT q.id, q.claim_id, q.send_started_at,
         (SELECT m.message_id FROM mail_queue_logs l JOIN mail_delivery_logs m ON m.id = l.log_id
           WHERE l.queue_id = q.id AND l.claim_id = q.claim_id AND m.status = 'sent' LIMIT 1) AS logged_id,
         EXISTS (SELECT 1 FROM mail_queue_logs l JOIN mail_delivery_logs m ON m.id = l.log_id
           WHERE l.queue_id = q.id AND l.claim_id = q.claim_id AND m.status = 'sent') AS logged
       FROM mail_queue q WHERE q.status = 'sending' AND q.claimed_at < NOW() - make_interval(mins => $1) FOR UPDATE OF q`,
      [LEASE_MINUTES])).rows;
    for (const s of stale) {
      if (s.logged) {
        await finish(client, s.id, { status: 'sent', messageId: s.logged_id });
        await client.query(`DELETE FROM mail_send_slots WHERE queue_id = $1 AND state = 'held'`, [s.id]);
      } else if (!s.send_started_at) {
        await client.query(
          `UPDATE mail_queue SET status = 'pending', claim_id = NULL, claimed_at = NULL, retry_count = GREATEST(retry_count - 1, 0),
             next_attempt_at = NOW(), reason_code = 'interrupted', failure_reason = 'Interrupted before sending. It will be tried again.',
             updated_at = NOW() WHERE id = $1`, [s.id]);
        await client.query(`DELETE FROM mail_send_slots WHERE queue_id = $1 AND state = 'held'`, [s.id]);
      } else {
        await finish(client, s.id, { status: 'unknown', code: 'interrupted', reason: UNKNOWN_REASON });
        await client.query(`UPDATE mail_send_slots SET state = 'counted' WHERE queue_id = $1`, [s.id]);
      }
    }
    await client.query(`DELETE FROM mail_send_slots WHERE created_at < CURRENT_DATE - 1`);
    return stale.length;
  });
}

async function finish(client, id, { status, code = null, reason = null, messageId = null }, claimId = null) {
  const keep = status === 'unknown' || status === 'failed';
  const r = await client.query(
    `UPDATE mail_queue SET status = $2::text, reason_code = $3, failure_reason = $4, message_id = COALESCE($5, message_id),
       sent_at = CASE WHEN $2::text = 'sent' THEN NOW() ELSE sent_at END,
       payload = CASE WHEN $6::boolean THEN payload ELSE NULL END,
       next_attempt_at = NULL, waiting_for_capacity = false, claim_id = NULL, claimed_at = NULL, updated_at = NOW()
     WHERE id = $1 AND ($7::uuid IS NULL OR claim_id = $7::uuid)`,
    [id, status, code, reason, messageId ? String(messageId).slice(0, 500) : null, keep, claimId]);
  return r.rowCount > 0;
}

async function expireOld(scope) {
  const r = await query(
    `UPDATE mail_queue SET status = 'expired', payload = NULL, next_attempt_at = NULL, waiting_for_capacity = false,
       reason_code = 'expired',
       failure_reason = 'Not sent within the allowed waiting time.' || COALESCE(' Last reason: ' || failure_reason, ''),
       updated_at = NOW()
     WHERE scope = $1 AND status = 'pending' AND expires_at <= NOW()`, [scope]);
  // Stopped emails keep their content only while a manual retry still makes sense.
  await query(`UPDATE mail_queue SET payload = NULL, updated_at = NOW()
     WHERE status IN ('failed', 'unknown') AND payload IS NOT NULL AND expires_at <= NOW()`);
  return r.rowCount;
}

/** Claim the most urgent due email and reserve its slot. */
async function claimNext(scope) {
  const limit = getSmtpDailySendLimit();
  return transaction(async (client) => {
    await client.query(LOCK_SQL);
    const next = (await client.query(
      `SELECT q.id, q.priority FROM mail_queue q WHERE ${DUE_SQL} ORDER BY q.priority, q.created_at, q.id LIMIT 1 FOR UPDATE`,
      [scope, true])).rows[0];
    if (!next) return { done: true };
    const c = await usedToday(client);
    if (c.used >= allowanceFor(limit)) {
      await client.query(
        `UPDATE mail_queue q SET next_attempt_at = $3, waiting_for_capacity = true, updated_at = NOW(),
           reason_code = CASE WHEN q.reason_code IN ('send_failed', 'interrupted', 'manual_retry') THEN q.reason_code ELSE 'daily_limit_reached' END,
           failure_reason = CASE WHEN q.reason_code IN ('send_failed', 'interrupted', 'manual_retry') THEN q.failure_reason ELSE $4 END
         WHERE ${DUE_SQL}`, [scope, true, c.resetsAt, LIMIT_REASON]);
      return { done: true, noCapacity: true, nextId: next.id };
    }
    const claimId = randomUUID();
    const row = (await client.query(
      `UPDATE mail_queue SET status = 'sending', claim_id = $2, claimed_at = NOW(), send_started_at = NULL,
         last_attempt_at = NOW(), retry_count = retry_count + 1, next_attempt_at = NULL, waiting_for_capacity = false, updated_at = NOW()
       WHERE id = $1 RETURNING *`, [next.id, claimId])).rows[0];
    const slotId = limit == null ? null
      : (await client.query(`INSERT INTO mail_send_slots (queue_id) VALUES ($1) RETURNING id`, [row.id])).rows[0].id;
    return { row, slotId };
  });
}

/** While capacity is exhausted, still clear out emails that are no longer needed. */
async function sweepObsolete(scope, max = 50) {
  const rows = (await query(
    `SELECT * FROM mail_queue WHERE scope = $1 AND status = 'pending' AND context <> 'password_reset'
     ORDER BY priority, created_at LIMIT $2`, [scope, max])).rows;
  let n = 0;
  for (const row of rows) {
    let opts;
    try { opts = openPayload(row.payload); } catch { continue; }
    const v = await validateQueuedEmail(row, opts);
    if (v.ok) continue;
    const r = await query(
      `UPDATE mail_queue SET status = $2, reason_code = $3, failure_reason = $4, payload = NULL, next_attempt_at = NULL,
         waiting_for_capacity = false, updated_at = NOW() WHERE id = $1 AND status = 'pending'`, [row.id, v.status, v.code, v.reason]);
    n += r.rowCount;
  }
  return n;
}

async function retryLater(row, code, reason) {
  if (row.retry_count >= row.max_retries) {
    await finish({ query }, row.id, { status: 'failed', code, reason: `Gave up after ${row.retry_count} retries. ${reason}` }, row.claim_id);
    return 'failed';
  }
  await query(
    `UPDATE mail_queue SET status = 'pending', claim_id = NULL, claimed_at = NULL, send_started_at = NULL,
       next_attempt_at = NOW() + make_interval(mins => $3), reason_code = $4, failure_reason = $5, updated_at = NOW()
     WHERE id = $1 AND claim_id = $2`, [row.id, row.claim_id, backoffMinutes(row.retry_count), code, reason]);
  return 'retry';
}

async function deliver(row, slotId, send) {
  const db = { query };
  let opts;
  try {
    opts = openPayload(row.payload);
  } catch {
    await settleSlot(slotId);
    await finish(db, row.id, { status: 'failed', code: 'unreadable', reason: 'The stored email could not be read.' }, row.claim_id);
    return 'failed';
  }

  let v;
  try {
    v = await validateQueuedEmail(row, opts);
  } catch (e) {
    console.error('[mail-queue] validation failed:', e.message);
    await settleSlot(slotId);
    return retryLater(row, 'send_failed', 'Could not check the account before sending.');
  }
  if (!v.ok) {
    await settleSlot(slotId);
    await query(`UPDATE mail_queue SET retry_count = GREATEST(retry_count - 1, 0) WHERE id = $1 AND claim_id = $2`, [row.id, row.claim_id]);
    await finish(db, row.id, v, row.claim_id);
    return v.status;
  }
  if (v.opts) opts = v.opts;

  const started = await query(
    `UPDATE mail_queue SET send_started_at = NOW(), claimed_at = NOW(),
       payload = COALESCE($3, payload), validation = COALESCE($4::jsonb, validation)
     WHERE id = $1 AND claim_id = $2 AND status = 'sending'`,
    [row.id, row.claim_id, v.opts ? sealPayload(storable(opts)) : null, v.validation ? JSON.stringify(v.validation) : null]);
  if (!started.rowCount) {
    await settleSlot(slotId);
    return 'lost';
  }

  let result;
  try {
    result = await send(opts, { queueId: row.id, claimId: row.claim_id });
  } catch (err) {
    const kind = classifySendError(err);
    const reason = describeSendError(err);
    if (kind === 'uncertain') {
      await settleSlot(slotId, { keepCounted: true });
      await finish(db, row.id, { status: 'unknown', code: 'outcome_unknown', reason: `${UNKNOWN_REASON} (${reason})` }, row.claim_id);
      return 'unknown';
    }
    await settleSlot(slotId);
    if (kind === 'permanent') {
      await finish(db, row.id, { status: 'failed', code: 'rejected', reason: `The email provider refused this email. ${reason}` }, row.claim_id);
      return 'failed';
    }
    return retryLater(row, 'send_failed', `Temporary sending problem. ${reason}`);
  }

  if (result?.sent) {
    // Record the outcome before freeing the slot, so the email is always counted somewhere.
    await finish(db, row.id, { status: 'sent', messageId: result.messageId }, row.claim_id);
    await settleSlot(slotId, { keepCounted: !result.logId });
    return 'sent';
  }
  await settleSlot(slotId);
  return retryLater(row, 'send_failed', 'Email sending is not configured on this server.');
}

/**
 * Send due emails, most urgent first.
 * @param {{ send: Function, max?: number, budgetMs?: number }} o
 */
export async function drainMailQueue({ send, max = 100, budgetMs = 40_000 }) {
  const out = { sent: 0, retry: 0, failed: 0, unknown: 0, cancelled: 0, expired: 0, recovered: 0, noCapacity: false, stopped: null };
  if (!(await isMailQueueReady())) return { ...out, stopped: 'not_installed' };
  const scope = mailQueueScope();
  const deadline = Date.now() + budgetMs;
  out.recovered = await recoverInterrupted();
  out.expired += await expireOld(scope);
  let streak = 0;
  for (let i = 0; i < max; i += 1) {
    if (Date.now() > deadline) { out.stopped = 'time_budget'; break; }
    const claim = await claimNext(scope);
    if (claim.done) {
      if (claim.noCapacity) {
        out.noCapacity = true;
        out.cancelled += await sweepObsolete(scope);
      }
      break;
    }
    const outcome = await deliver(claim.row, claim.slotId, send);
    if (outcome in out) out[outcome] += 1;
    if (outcome === 'sent') streak = 0;
    else if (outcome === 'retry' || outcome === 'failed' || outcome === 'unknown') streak += 1;
    if (streak >= MAX_CONSECUTIVE_FAILURES) { out.stopped = 'repeated_failures'; break; }
  }
  return out;
}

/** Cheap check used before starting a background run. */
export async function hasWork() {
  if (!(await isMailQueueReady())) return false;
  const scope = mailQueueScope();
  const r = await query(
    `SELECT MIN(q.priority) FILTER (WHERE ${DUE_SQL}) AS top,
            COUNT(*) FILTER (WHERE (q.status = 'pending' AND q.expires_at <= NOW())
              OR (q.status = 'sending' AND q.claimed_at < NOW() - make_interval(mins => $3)))::int AS housekeeping
     FROM mail_queue q WHERE q.status IN ('pending', 'sending')`, [scope, true, LEASE_MINUTES]);
  const { top, housekeeping } = r.rows[0];
  if (housekeeping) return true;
  if (top == null) return false;
  const c = await getCapacity();
  return c.used < allowanceFor(c.limit);
}

/* ---------- admin ---------- */

const PUBLIC_COLUMNS = `q.id, q.scope, q.context, q.priority, q.status, q.recipient, q.subject, q.retry_count, q.max_retries,
  q.last_attempt_at, q.next_attempt_at, q.expires_at, q.reason_code, q.failure_reason, q.sent_at, q.created_at,
  (q.payload IS NOT NULL AND q.expires_at > NOW()) AS retryable`;

export const QUEUE_STATUSES = ['pending', 'sending', 'sent', 'failed', 'unknown', 'cancelled', 'expired'];

export async function listMailQueue({ status = '', search = '', limit = 100 } = {}) {
  if (!(await isMailQueueReady())) return { installed: false, items: [], counts: {} };
  const scope = mailQueueScope();
  const params = [scope];
  const where = ['q.scope = $1'];
  if (status === 'active') where.push(`q.status IN ('pending', 'sending', 'unknown', 'failed')`);
  else if (QUEUE_STATUSES.includes(status)) { params.push(status); where.push(`q.status = $${params.length}`); }
  if (search) {
    params.push(`%${search}%`);
    where.push(`(q.recipient ILIKE $${params.length} OR q.subject ILIKE $${params.length} OR q.context ILIKE $${params.length} OR q.failure_reason ILIKE $${params.length})`);
  }
  params.push(Math.min(Math.max(Number(limit) || 100, 1), 500));
  const items = (await query(
    `SELECT ${PUBLIC_COLUMNS} FROM mail_queue q WHERE ${where.join(' AND ')}
     ORDER BY CASE q.status WHEN 'sending' THEN 0 WHEN 'pending' THEN 1 WHEN 'unknown' THEN 2 WHEN 'failed' THEN 3 ELSE 4 END,
       CASE WHEN q.status = 'pending' THEN q.priority ELSE 0 END,
       CASE WHEN q.status = 'pending' THEN q.created_at END,
       q.updated_at DESC
     LIMIT $${params.length}`, params)).rows;
  const counts = Object.fromEntries((await query(
    `SELECT status, COUNT(*)::int AS n FROM mail_queue WHERE scope = $1 GROUP BY status`, [scope])).rows.map((r) => [r.status, r.n]));
  const c = await getCapacity();
  return {
    installed: true, items, counts, workerEnabled: isMailQueueWorkerEnabled(),
    capacity: { limit: c.limit, sentToday: c.used, resetsAt: c.resetsAt },
  };
}

export async function queueInfoForLogs(logIds) {
  if (!logIds.length || !(await isMailQueueReady())) return {};
  const r = await query(
    `SELECT l.log_id, ${PUBLIC_COLUMNS} FROM mail_queue_logs l JOIN mail_queue q ON q.id = l.queue_id WHERE l.log_id = ANY($1::uuid[])`, [logIds]);
  return Object.fromEntries(r.rows.map(({ log_id: id, ...q }) => [id, q]));
}

/** Manual retry grants exactly one more attempt. */
export async function retryQueuedEmail(id) {
  try {
    const r = await query(
      `UPDATE mail_queue SET status = 'pending', next_attempt_at = NOW(), waiting_for_capacity = false,
         max_retries = GREATEST(max_retries, retry_count + 1), reason_code = 'manual_retry',
         failure_reason = 'Retry requested by a Super Admin.', updated_at = NOW()
       WHERE id = $1 AND scope = $2 AND status IN ('failed', 'unknown') AND payload IS NOT NULL AND expires_at > NOW()
       RETURNING id`, [id, mailQueueScope()]);
    return r.rowCount > 0;
  } catch (e) {
    if (e.code === '23505') return false;
    throw e;
  }
}

export async function cancelQueuedEmail(id) {
  const r = await query(
    `UPDATE mail_queue SET status = 'cancelled', payload = NULL, next_attempt_at = NULL, waiting_for_capacity = false,
       reason_code = 'cancelled_by_admin', failure_reason = 'Cancelled by a Super Admin.', updated_at = NOW()
     WHERE id = $1 AND scope = $2 AND status IN ('pending', 'failed', 'unknown') RETURNING id`, [id, mailQueueScope()]);
  return r.rowCount > 0;
}
