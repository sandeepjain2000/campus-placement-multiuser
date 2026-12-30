/**
 * Bulk college registration. Accounts are created exactly as public registration creates them.
 * Passwords live only in the `credentials` object of one request.
 */
import { randomUUID } from 'crypto';
import { query, transaction } from '@/lib/db';
import { auditNewValues } from '@/lib/auditLog';
import { getMailCapacity, MAIL_CAPACITY_RESERVE } from '@/lib/collegeOnboarding';
import { newEmailVerificationToken, sendSignupVerificationEmail } from '@/lib/emailVerification';
import { getSmtpDailySendLimit } from '@/lib/mailDailyLimit';
import { assertCollegeNameAvailable, organizationNameKey } from '@/lib/organizationNames';
import { lockRegistrationIdentity } from '@/lib/registrationLocks';
import { generateSurfaceToken } from '@/lib/shardBinding';
import { assertEmailAvailable, normalizeUserEmail } from '@/lib/userEmail';
import { slugify } from '@/lib/utils';
import { hashPassword } from './credentials';
import { BulkError } from './errors';
import {
  AUDIT_ATTEMPT, AUDIT_BATCH, INTERRUPTED_MESSAGE, STALE_SQL, UNKNOWN_MESSAGE,
  accountState, batchRows, findExisting, findPendingWork, findPrevious, getRow, mapBatch, matchPendingWork,
} from './queries';
import { ATTEMPT_LABELS, EMAIL_LABELS, MAX_ELIGIBLE } from './statuses';
import { checkFields, countRows, identityKey, validateRows } from './validate';

const TIME_BUDGET_MS = 40_000;
const CAPACITY_MESSAGE = 'Today’s email allowance for bulk registration is used up. Try again tomorrow.';
const expiry = () => new Date(Date.now() + 48 * 60 * 60 * 1000);

async function heldMailCount(executor = { query }) {
  const r = await executor.query(`SELECT COUNT(*)::int AS n FROM college_registration_mail_holds WHERE state = 'held' AND created_at >= NOW() - INTERVAL '5 minutes'`);
  return r.rows[0]?.n || 0;
}

export async function capacity() {
  const c = await getMailCapacity();
  const held = await heldMailCount();
  return {
    limit: c.limit, remaining: c.remaining, reserve: c.reserve,
    available: c.limit == null ? null : Math.max(0, c.remaining - held - c.reserve),
    resetsAt: c.resetsAt,
  };
}
const canSend = async () => {
  const c = await capacity();
  return c.limit == null || c.available > 0;
};

async function releaseStaleHolds(executor) {
  await executor.query(`UPDATE college_registration_mail_holds SET state = 'released' WHERE state = 'held' AND created_at < NOW() - INTERVAL '5 minutes'`);
}

async function reserveMailSlot(recordId) {
  return transaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('bulk-college-mail-holds'))`);
    await releaseStaleHolds(client);
    const limit = getSmtpDailySendLimit();
    if (limit != null) {
      const sent = (await client.query(`SELECT COUNT(*)::int AS n FROM mail_delivery_logs WHERE status = 'sent' AND created_at >= CURRENT_DATE`)).rows[0].n;
      const held = await heldMailCount(client);
      if (limit - sent - held <= MAIL_CAPACITY_RESERVE) return null;
    }
    return (await client.query(
      `INSERT INTO college_registration_mail_holds (record_id, state) VALUES ($1, 'held') RETURNING id`, [recordId])).rows[0].id;
  });
}

async function settleMailHold(holdId, state) {
  if (!holdId) return;
  await query(`UPDATE college_registration_mail_holds SET state = $2 WHERE id = $1 AND state = 'held'`, [holdId, state]);
}

async function audit(client, actor, { action = AUDIT_ATTEMPT, entityId, summary, ...values }) {
  await client.query(
    `INSERT INTO audit_logs (user_id, tenant_id, action, entity_type, entity_id, new_values, ip_address, created_at)
     VALUES ($1::uuid, NULL, $2, $3, $4::uuid, $5::jsonb, $6, clock_timestamp())`,
    [actor.id, action, action === AUDIT_BATCH ? 'college_registration_batches' : 'college_registration_records', entityId,
      JSON.stringify(auditNewValues(summary, values)), actor.ip ? String(actor.ip).slice(0, 45) : null],
  );
}
const attempt = (client, actor, entityId, { attemptId, type, phase, outcome, errorCode, collegeId, late }) => audit(client, actor, {
  entityId, attemptId, type, phase, outcome, errorCode: errorCode || undefined, collegeId: collegeId || undefined, late: late || undefined,
  summary: `Bulk college registration: ${ATTEMPT_LABELS[type] || type} ${phase}${outcome ? ` (${outcome})` : ''}`,
});

/* ---------- preview and save ---------- */

async function evaluate(parsed) {
  const keys = parsed.rows.map((r) => ({ status: r.status, emailKey: normalizeUserEmail(r.email), collegeKey: organizationNameKey(r.collegeName) }));
  const rows = validateRows(parsed, await findExisting(keys));
  const counts = countRows(rows);
  if (counts.categories.eligible > MAX_ELIGIBLE) {
    throw new BulkError(`This file has ${counts.categories.eligible} eligible colleges. The limit is ${MAX_ELIGIBLE} per file.`, 400, 'too_many_eligible');
  }
  return { rows, counts };
}

async function withPendingWork(rows) {
  const pending = await findPendingWork(rows.filter((r) => r.category === 'eligible'));
  return rows.map((r) => {
    const hit = r.category === 'eligible' ? matchPendingWork(r, pending) : null;
    return hit ? { ...r, pendingElsewhere: { batchId: hit.batch_id, rowNumber: hit.row_number, fileName: hit.file_name } } : { ...r, pendingElsewhere: null };
  });
}

export async function preview(parsed) {
  const { rows, counts } = await evaluate(parsed);
  const marked = await withPendingWork(rows);
  const prev = await findPrevious(parsed.fingerprint, marked.filter((r) => r.interested && r.emailKey).map((r) => r.emailKey));
  const waiting = marked.filter((r) => r.pendingElsewhere).length;
  return {
    fileName: parsed.fileName, sheetName: parsed.sheetName, ignoredSheets: parsed.ignoredSheets, ignoredColumns: parsed.ignoredColumns,
    counts, ...prev, pendingElsewhere: waiting, capacity: await capacity(),
    rows: marked.map((r) => ({ ...r, emailKey: undefined, collegeKey: undefined })),
  };
}

async function lockEligible(client, rows) {
  const keys = [...new Set(rows.filter((r) => r.category === 'eligible').flatMap((r) => {
    const out = [];
    if (r.emailKey) out.push(`reg-email:${r.emailKey}`);
    if (r.collegeKey) out.push(`reg-college:${r.collegeKey}`);
    return out;
  }))].sort();
  for (const key of keys) await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
}

async function outstandingForFingerprint(executor, fingerprint) {
  const resume = await executor.query(
    `SELECT b.id, COUNT(*)::int AS outstanding FROM college_registration_batches b
     JOIN college_registration_records r ON r.batch_id = b.id
     WHERE b.content_sha256 = $1 AND NOT r.requires_confirmation AND r.registration_status IN ('pending', 'failed', 'processing')
     GROUP BY b.id, b.created_at ORDER BY b.created_at DESC LIMIT 1`, [fingerprint]);
  return resume.rows[0] || null;
}

export async function createBatch(parsed, requestKey, actor) {
  const { rows, counts } = await evaluate(parsed);
  const batch = await transaction(async (client) => {
    await lockEligible(client, rows);
    const existingKey = (await client.query(`SELECT * FROM college_registration_batches WHERE request_key = $1`, [requestKey])).rows[0];
    if (existingKey) {
      if (existingKey.content_sha256 !== parsed.fingerprint) throw new BulkError('This upload was already saved with different content. Choose the file again.', 409, 'conflict');
      return existingKey;
    }
    const outstanding = await outstandingForFingerprint(client, parsed.fingerprint);
    if (outstanding) throw new BulkError('An earlier upload of this file still has outstanding registrations. Resume that upload instead of saving a duplicate.', 409, 'resume_required');
    const ins = await client.query(
      `INSERT INTO college_registration_batches (file_name, sheet_name, content_sha256, request_key, total_rows, interested_rows, eligible_rows, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (request_key) DO NOTHING RETURNING *`,
      [parsed.fileName, parsed.sheetName, parsed.fingerprint, requestKey, counts.total, counts.interested, counts.categories.eligible, actor.id]);
    if (!ins.rows[0]) {
      const old = (await client.query(`SELECT * FROM college_registration_batches WHERE request_key = $1`, [requestKey])).rows[0];
      if (old.content_sha256 !== parsed.fingerprint) throw new BulkError('This upload was already saved with different content. Choose the file again.', 409, 'conflict');
      return old;
    }
    const pending = await findPendingWork(rows.filter((r) => r.category === 'eligible'), client);
    const data = rows.map((r) => {
      const hit = r.category === 'eligible' ? matchPendingWork(r, pending) : null;
      return {
        n: r.rowNumber, c: r.collegeName, p: r.contactName, e: r.email, ek: r.emailKey, ck: r.collegeKey, ph: r.phone, s: r.status,
        cat: r.category, m: hit ? `Already waiting in ${hit.file_name}, row ${hit.row_number}.` : (r.message || null), rc: r.requiresConfirmation,
        st: hit ? 'linked' : r.category === 'eligible' ? 'pending' : r.category === 'already_registered' ? 'already_registered' : 'excluded',
        lk: hit ? hit.id : null,
      };
    });
    await client.query(
      `INSERT INTO college_registration_records (batch_id, row_number, college_name, contact_name, email, email_key, college_key, phone, source_status, validation_category, validation_message, requires_confirmation, registration_status, linked_record_id)
       SELECT $1, n, c, p, e, ek, ck, ph, s, cat, m, rc, st, lk FROM jsonb_to_recordset($2::jsonb)
       AS x(n int, c text, p text, e text, ek text, ck text, ph text, s text, cat text, m text, rc boolean, st text, lk uuid)`,
      [ins.rows[0].id, JSON.stringify(data)]);
    await audit(client, actor, { action: AUDIT_BATCH, entityId: ins.rows[0].id, summary: `Bulk college registration upload saved (${counts.total} rows)`, total: counts.total, eligible: counts.categories.eligible });
    return ins.rows[0];
  });
  const saved = await query(`SELECT id, row_number FROM college_registration_records WHERE batch_id = $1 AND replaces_record_id IS NULL`, [batch.id]);
  return { batch: mapBatch(batch), recordIds: Object.fromEntries(saved.rows.map((r) => [r.row_number, r.id])) };
}

/* ---------- claims ---------- */

async function recoverStale(client, actor) {
  await releaseStaleHolds(client);
  const r = await client.query(
    `UPDATE college_registration_records r SET
       registration_status = CASE WHEN r.registration_status = 'processing' THEN 'failed' ELSE r.registration_status END,
       email_status = CASE WHEN r.email_status = 'sending' THEN 'unknown' ELSE r.email_status END,
       error_code = CASE WHEN r.registration_status = 'processing' THEN 'interrupted' ELSE 'email_unknown' END,
       error_message = CASE WHEN r.registration_status = 'processing' THEN $1 ELSE $2 END,
       claim_id = NULL, claim_type = NULL, claimed_at = NULL
     FROM (SELECT r.id, r.claim_id, r.claim_type FROM college_registration_records r WHERE ${STALE_SQL} FOR UPDATE SKIP LOCKED) s
     WHERE r.id = s.id RETURNING r.id, s.claim_id, s.claim_type, r.error_code`, [INTERRUPTED_MESSAGE, UNKNOWN_MESSAGE]);
  for (const x of r.rows) await attempt(client, actor, x.id, { attemptId: x.claim_id, type: x.claim_type, phase: 'finished', outcome: 'interrupted', errorCode: x.error_code });
}

async function takeClaim(client, actor, id, type) {
  const claimId = randomUUID();
  await client.query(
    `UPDATE college_registration_records SET claim_id = $2, claim_type = $3, claimed_at = NOW(), trigger_count = trigger_count + 1,
       last_triggered_at = NOW(), last_triggered_by = $4, error_code = NULL, error_message = NULL WHERE id = $1`, [id, claimId, type, actor.id]);
  await client.query(`UPDATE college_registration_batches SET last_processed_at = NOW() WHERE id = (SELECT batch_id FROM college_registration_records WHERE id = $1)`, [id]);
  await attempt(client, actor, id, { attemptId: claimId, type, phase: 'started' });
  return claimId;
}

async function lockRow(client, id) {
  await client.query(`SELECT id FROM college_registration_records WHERE id = $1 FOR UPDATE`, [id]);
  return getRow(id, client);
}

const refuse = (id, outcome, message, status = 409) => ({ id, outcome, message, status });
const BUSY = 'Another request is working on this college.';

function checkCredentials(row, credentials) {
  const cred = credentials.lookup(row.email_key, row.college_key);
  if (cred.error) return { error: cred.error };
  const fields = checkFields({ collegeName: row.college_name, contactName: row.contact_name, email: row.email, phone: row.phone }, cred.password);
  if (!fields.ok) return { error: cred.password ? fields.message : 'Password is required.' };
  return { fields, password: cred.password };
}

/* ---------- email ---------- */

const UNCERTAIN = new Set(['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'ESOCKET', 'EPIPE', 'ETIME', 'ERR_SOCKET_TIMEOUT']);

export function classifyMail(result, error) {
  if (error) {
    const code = String(error.code || '');
    const http = Number(error.responseCode) || Number(/^HTTP_(\d+)/.exec(code)?.[1]) || 0;
    if (UNCERTAIN.has(code) || http >= 500 || /time(d)?\s?out/i.test(String(error.message || ''))) return { status: 'unknown', code: 'email_unknown', message: UNKNOWN_MESSAGE };
    return { status: 'failed', code: 'email_failed', message: 'The email could not be sent. Try resending.' };
  }
  if (result?.sent === true) return { status: 'sent', code: null, message: null };
  if (result?.skipped) {
    return result.reason === 'daily_limit_reached'
      ? { status: 'skipped', code: 'daily_limit_reached', message: 'Not sent because the daily email limit was reached.' }
      : { status: 'skipped', code: 'email_not_configured', message: 'Not sent because email sending is not configured.' };
  }
  return { status: 'unknown', code: 'email_unknown', message: UNKNOWN_MESSAGE };
}

async function deliver(actor, { id, claimId, type, collegeId, to, firstName, token, holdId }) {
  let mail;
  try {
    mail = classifyMail(await sendSignupVerificationEmail({ to, firstName, token, role: 'college_admin', queue: { skip: true } }));
  } catch (e) {
    console.error('Bulk registration email error:', e?.code || e?.name || 'error');
    mail = classifyMail(null, e || new Error('send failed'));
  }
  try {
    await transaction(async (client) => {
      const r = await client.query(
        `UPDATE college_registration_records SET email_status = $3::text, error_code = $4, error_message = $5,
           email_sent_at = CASE WHEN $3::text = 'sent' THEN NOW() ELSE email_sent_at END,
           claim_id = NULL, claim_type = NULL, claimed_at = NULL
         WHERE id = $1 AND claim_id = $2`, [id, claimId, mail.status, mail.code, mail.message]);
      await attempt(client, actor, id, { attemptId: claimId, type, phase: 'finished', outcome: `email_${mail.status}`, errorCode: mail.code, collegeId, late: !r.rowCount });
    });
  } catch (e) {
    // The claim goes stale and is then shown as Unconfirmed.
    console.error('Bulk registration outcome not saved:', e?.code || 'error');
    mail = { status: 'unknown', message: UNKNOWN_MESSAGE };
  }
  if (mail.status === 'sent') await settleMailHold(holdId, 'consumed');
  else if (mail.status === 'failed' || mail.status === 'skipped') await settleMailHold(holdId, 'released');
  return mail;
}

/* ---------- create ---------- */

const CONFLICTS = { EMAIL_EXISTS: 'This email is already registered in PlacementHub.', EMAIL_DIFFERENT_TENANT: 'This email is already registered in PlacementHub.', COLLEGE_NAME_EXISTS: 'A college with this name already exists in PlacementHub.' };

async function finishWithoutAccount(actor, id, claimId, type, status, code, message) {
  await transaction(async (client) => {
    const r = await client.query(
      `UPDATE college_registration_records SET registration_status = $3, error_code = $4, error_message = $5, claim_id = NULL, claim_type = NULL, claimed_at = NULL
       WHERE id = $1 AND claim_id = $2 AND registration_status = 'processing'`, [id, claimId, status, code, message]);
    await attempt(client, actor, id, { attemptId: claimId, type, phase: 'finished', outcome: status, errorCode: code, late: !r.rowCount });
  });
}

async function createAccount(actor, { id, claimId, type, fields, password, holdId }) {
  const token = newEmailVerificationToken();
  let created;
  try {
    const passwordHash = await hashPassword(password);
    created = await transaction(async (client) => {
      await lockRegistrationIdentity(client, { email: fields.email, collegeName: fields.collegeName });
      await assertEmailAvailable(client, fields.email);
      await assertCollegeNameAvailable(client, fields.collegeName);
      const slug = `${slugify(fields.collegeName).slice(0, 80)}-${Date.now().toString(36)}`;
      const tenantId = (await client.query(
        `INSERT INTO tenants (name, slug, city, state, email, communication_email, is_active) VALUES ($1, $2, '', '', $3, $3, false) RETURNING id`,
        [fields.collegeName, slug, fields.email])).rows[0].id;
      await client.query(`INSERT INTO college_settings (tenant_id) VALUES ($1)`, [tenantId]);
      await client.query(`INSERT INTO shard_binding_pairs (ref_scope_id, surface_token) VALUES ($1, $2)`, [tenantId, generateSurfaceToken()]);
      const userId = (await client.query(
        `INSERT INTO users (tenant_id, email, communication_email, password_hash, role, first_name, last_name, phone, is_verified, is_active, email_verification_token, email_verification_expires_at)
         VALUES ($1, $2, $2, $3, 'college_admin', $4, $5, $6, false, false, $7, $8) RETURNING id`,
        [tenantId, fields.email, passwordHash, fields.firstName, fields.lastName || '', fields.phone || '', token, expiry()])).rows[0].id;
      const upd = await client.query(
        `UPDATE college_registration_records SET registration_status = 'initiated', email_status = 'sending', tenant_id = $3, user_id = $4, registered_at = NOW(), claimed_at = NOW()
         WHERE id = $1 AND claim_id = $2`, [id, claimId, tenantId, userId]);
      if (!upd.rowCount) throw new Error('CLAIM_LOST');
      await attempt(client, actor, id, { attemptId: claimId, type, phase: 'created', outcome: 'initiated', collegeId: tenantId });
      return { tenantId };
    });
  } catch (e) {
    const conflict = CONFLICTS[e?.message];
    if (conflict) {
      await finishWithoutAccount(actor, id, claimId, type, 'already_registered', 'already_registered', conflict);
      await settleMailHold(holdId, 'released');
      return refuse(id, 'already_registered', conflict);
    }
    // The commit may have succeeded even though the connection failed.
    const now = (await query(`SELECT tenant_id, claim_id, registration_status FROM college_registration_records WHERE id = $1`, [id])).rows[0];
    if (now?.registration_status === 'initiated' && now.claim_id === claimId) created = { tenantId: now.tenant_id };
    else {
      console.error('Bulk registration create failed:', e?.code || (e?.message === 'CLAIM_LOST' ? 'CLAIM_LOST' : 'error'));
      const message = 'The account could not be created. Retry to try again.';
      await finishWithoutAccount(actor, id, claimId, type, 'failed', 'create_failed', message);
      await settleMailHold(holdId, 'released');
      return refuse(id, 'failed', message, 500);
    }
  }
  const mail = await deliver(actor, { id, claimId, type, collegeId: created.tenantId, to: fields.email, firstName: fields.firstName, token, holdId });
  return { id, outcome: 'initiated', emailStatus: mail.status, message: mail.message || `Registered. Email: ${EMAIL_LABELS[mail.status]}.` };
}

function isClaimRace(e) {
  return e?.code === '23505' && /uq_college_reg_records_claim/.test(e.constraint || '');
}

async function registerOne(actor, id, credentials, { allowed, confirmed = false, batchId }) {
  const row = await getRow(id);
  if (!row || (batchId && row.batch_id !== batchId)) return refuse(id, 'not_found', 'Record not found.', 404);
  const blocked = (r) => {
    if (r.claim_id && !r.stale) return refuse(id, 'in_progress', BUSY);
    if (!allowed.includes(r.reg)) return refuse(id, 'skipped', r.reg === 'initiated' ? 'Already processed.' : 'This row cannot be registered now.');
    if (r.requires_confirmation && !confirmed) return refuse(id, 'needs_confirmation', 'Confirm this row on its own.');
    return null;
  };
  const early = blocked(row);
  if (early) return early;
  const cred = checkCredentials(row, credentials);
  if (cred.error) return refuse(id, 'refused', cred.error, 400);

  const holdId = await reserveMailSlot(id);
  if (!holdId && getSmtpDailySendLimit() != null) return refuse(id, 'capacity', CAPACITY_MESSAGE, 429);

  let claim;
  try {
    claim = await transaction(async (client) => {
      await recoverStale(client, actor);
      const locked = await lockRow(client, id);
      const stop = blocked(locked);
      if (stop) return { stop };
      const type = locked.reg === 'failed' ? 'retry' : 'register';
      await client.query(`UPDATE college_registration_records SET registration_status = 'processing' WHERE id = $1`, [id]);
      return { type, claimId: await takeClaim(client, actor, id, type) };
    });
  } catch (e) {
    await settleMailHold(holdId, 'released');
    if (isClaimRace(e)) return refuse(id, 'in_progress', BUSY);
    throw e;
  }
  if (claim.stop) {
    await settleMailHold(holdId, 'released');
    return claim.stop;
  }
  try {
    return await createAccount(actor, { id, ...claim, ...cred, holdId });
  } catch (e) {
    await settleMailHold(holdId, 'released');
    throw e;
  }
}

const RESOLVED_EMAIL = 'This email is already registered in PlacementHub.';
const RESOLVED_COLLEGE = 'A college with this name already exists in PlacementHub.';

/** Marks pending or failed rows whose college now exists. Sends no email and creates no account. */
export async function finalizeResolved(batchId, actor) {
  const rows = await batchRows(batchId);
  if (!rows.length) throw new BulkError('Upload not found.', 404, 'not_found');
  const open = rows.filter((r) => ['pending', 'failed'].includes(r.reg) && !(r.claim_id && !r.stale));
  if (!open.length) return { resolved: 0 };
  const existing = await findExisting(open.map((r) => ({ interested: true, emailKey: r.email_key, collegeKey: r.college_key })));
  let resolved = 0;
  for (const r of open) {
    if (!existing.emails.has(r.email_key) && !existing.colleges.has(r.college_key)) continue;
    const done = await transaction(async (client) => {
      await lockRegistrationIdentity(client, { email: r.email_key, collegeName: r.college_name });
      const locked = await lockRow(client, r.id);
      if (!locked || locked.batch_id !== batchId) return false;
      if (!['pending', 'failed'].includes(locked.reg) || (locked.claim_id && !locked.stale)) return false;
      const again = await findExisting([{ interested: true, emailKey: locked.email_key, collegeKey: locked.college_key }], client);
      if (!again.emails.has(locked.email_key) && !again.colleges.has(locked.college_key)) return false;
      const message = again.emails.has(locked.email_key) ? RESOLVED_EMAIL : RESOLVED_COLLEGE;
      await client.query(
        `UPDATE college_registration_records SET registration_status = 'already_registered', error_code = 'reconciled', error_message = $2
         WHERE id = $1 AND registration_status IN ('pending', 'failed')`, [locked.id, message]);
      await attempt(client, actor, locked.id, { attemptId: randomUUID(), type: 'reconcile', phase: 'finished', outcome: 'already_registered', errorCode: 'reconciled' });
      return true;
    });
    if (done) resolved += 1;
  }
  return { resolved };
}

export async function processGroup(actor, batchId, ids, credentials, { resume = false, confirmed = false } = {}) {
  await finalizeResolved(batchId, actor);
  const started = Date.now();
  const results = [];
  let stopReason = null;
  for (const id of ids) {
    if (results.length && Date.now() - started > TIME_BUDGET_MS) { stopReason = 'time'; break; }
    if (!(await canSend())) { stopReason = 'capacity'; break; }
    const res = await registerOne(actor, id, credentials, { allowed: resume ? ['pending', 'failed'] : ['pending'], confirmed, batchId });
    if (res.outcome === 'capacity') { stopReason = 'capacity'; break; }
    delete res.status;
    results.push(res);
  }
  return { results, unprocessed: ids.slice(results.length), stopReason, capacity: await capacity() };
}

function orThrow(res) {
  if (res.status) throw new BulkError(res.message, res.status, res.outcome);
  return res;
}

export async function retry(actor, id, credentials, { confirmed = false } = {}) {
  if (!(await canSend())) throw new BulkError(CAPACITY_MESSAGE, 429, 'capacity');
  return orThrow(await registerOne(actor, id, credentials, { allowed: ['failed'], confirmed }));
}

/* ---------- resend ---------- */

export async function resend(actor, id) {
  if (!(await canSend())) throw new BulkError(CAPACITY_MESSAGE, 429, 'capacity');
  const token = newEmailVerificationToken();
  const holdId = await reserveMailSlot(id);
  if (!holdId && getSmtpDailySendLimit() != null) throw new BulkError(CAPACITY_MESSAGE, 429, 'capacity');
  let claim;
  try {
    claim = await transaction(async (client) => {
      await recoverStale(client, actor);
      await client.query(`SELECT id FROM college_registration_records WHERE id = $1 FOR UPDATE`, [id]);
      const u = (await client.query(
        `SELECT u.id, u.email, u.first_name, u.tenant_id FROM users u JOIN college_registration_records r ON r.user_id = u.id WHERE r.id = $1 FOR UPDATE OF u`, [id])).rows[0];
      const row = await getRow(id, client);
      if (!row) throw new BulkError('Record not found.', 404, 'not_found');
      if (row.registration_status !== 'initiated') throw new BulkError('This college has not been registered.', 409, 'not_registered');
      if (!u) throw new BulkError('This account no longer exists.', 409, 'deleted');
      if (row.claim_id) throw new BulkError(BUSY, 409, 'in_progress');
      const state = accountState(row);
      if (state !== 'pending_verification') {
        throw new BulkError(row.email_verified_at ? 'This college has already verified its email.' : 'This registration is no longer pending.', 409, 'not_pending');
      }
      await client.query(`UPDATE users SET email_verification_token = $2, email_verification_expires_at = $3, updated_at = NOW() WHERE id = $1`, [u.id, token, expiry()]);
      await client.query(`UPDATE college_registration_records SET email_status = 'sending' WHERE id = $1`, [id]);
      return { u, claimId: await takeClaim(client, actor, id, 'resend') };
    });
  } catch (e) {
    await settleMailHold(holdId, 'released');
    if (isClaimRace(e)) throw new BulkError(BUSY, 409, 'in_progress');
    throw e;
  }
  const { u, claimId } = claim;
  const mail = await deliver(actor, { id, claimId, type: 'resend', collegeId: u.tenant_id, to: u.email, firstName: u.first_name, token, holdId });
  return { id, outcome: 'resent', emailStatus: mail.status, message: mail.message || 'Verification email sent.' };
}

/* ---------- fresh registration ---------- */

export async function reregister(actor, id, credentials) {
  if (!(await canSend())) throw new BulkError(CAPACITY_MESSAGE, 429, 'capacity');
  const check = (row) => {
    if (!row) throw new BulkError('Record not found.', 404, 'not_found');
    if (row.registration_status !== 'initiated' || row.user_id) throw new BulkError('Only a deleted account can be registered again.', 409, 'not_deleted');
    if (row.tenant_id) throw new BulkError('This college still exists in PlacementHub.', 409, 'college_exists');
    if (row.replaced) throw new BulkError('This college was already registered again.', 409, 'replaced');
  };
  const row = await getRow(id);
  check(row);
  const cred = checkCredentials(row, credentials);
  if (cred.error) throw new BulkError(cred.error, 400, 'refused');
  const holdId = await reserveMailSlot(id);
  if (!holdId && getSmtpDailySendLimit() != null) throw new BulkError(CAPACITY_MESSAGE, 429, 'capacity');
  let claim;
  try {
    claim = await transaction(async (client) => {
      await recoverStale(client, actor);
      check(await lockRow(client, id));
      try {
        await assertEmailAvailable(client, cred.fields.email);
        await assertCollegeNameAvailable(client, cred.fields.collegeName);
      } catch (e) {
        if (CONFLICTS[e.message]) throw new BulkError(CONFLICTS[e.message], 409, 'already_registered');
        throw e;
      }
      const newId = (await client.query(
        `INSERT INTO college_registration_records (batch_id, row_number, college_name, contact_name, email, email_key, college_key, phone, source_status, validation_category, replaces_record_id, registration_status)
         SELECT batch_id, row_number, college_name, contact_name, email, email_key, college_key, phone, source_status, 'eligible', id, 'processing'
         FROM college_registration_records WHERE id = $1 RETURNING id`, [id])).rows[0].id;
      return { id: newId, claimId: await takeClaim(client, actor, newId, 'reregister') };
    });
  } catch (e) {
    await settleMailHold(holdId, 'released');
    if (isClaimRace(e)) throw new BulkError(BUSY, 409, 'in_progress');
    throw e;
  }
  try {
    return orThrow(await createAccount(actor, { ...claim, type: 'reregister', ...cred, holdId }));
  } catch (e) {
    await settleMailHold(holdId, 'released');
    throw e;
  }
}

/* ---------- reconcile ---------- */

export async function reconcile(batchId, credentials) {
  const rows = await batchRows(batchId);
  if (!rows.length) throw new BulkError('Upload not found.', 404, 'not_found');
  const open = rows.filter((r) => ['pending', 'failed'].includes(r.reg));
  const existing = await findExisting(open.map((r) => ({ interested: true, emailKey: r.email_key, collegeKey: r.college_key })));
  const out = { completed: 0, inProgress: 0, skipped: 0, nowRegistered: 0, needsConfirmation: 0, outstanding: [], blocked: [], unmatched: [] };
  const known = new Set();
  for (const r of rows) {
    known.add(identityKey(r.email_key, r.college_key));
    const item = { id: r.id, rowNumber: r.row_number, collegeName: r.college_name };
    if (r.reg === 'initiated') out.completed += 1;
    else if (r.reg === 'processing') out.inProgress += 1;
    else if (!['pending', 'failed'].includes(r.reg)) out.skipped += 1;
    else if (existing.emails.has(r.email_key) || existing.colleges.has(r.college_key)) out.nowRegistered += 1;
    else if (r.requires_confirmation) out.needsConfirmation += 1;
    else {
      const cred = checkCredentials(r, credentials);
      if (cred.error) out.blocked.push({ ...item, message: cred.error });
      else out.outstanding.push(item);
    }
  }
  out.unmatched = credentials.entries.filter((e) => !known.has(identityKey(e.emailKey, e.collegeKey))).map((e) => ({ rowNumber: e.rowNumber, collegeName: e.collegeName }));
  return { ...out, capacity: await capacity() };
}
