import { query } from '@/lib/db';
import { deriveAccountState, SETUP_PENDING_HASH } from '@/lib/collegeOnboarding';
import { PAGE_SIZE, REGISTRATION_LABELS } from './statuses';

export const AUDIT_BATCH = 'BULK_COLLEGE_BATCH_CREATED';
export const AUDIT_ATTEMPT = 'BULK_COLLEGE_ATTEMPT';
export const STALE_SQL = `(r.claim_id IS NOT NULL AND r.claimed_at < NOW() - INTERVAL '5 minutes')`;
export const INTERRUPTED_MESSAGE = 'Processing was interrupted before the account was created. Retry to try again.';
export const UNKNOWN_MESSAGE = 'It is not known whether the email was sent. Check before resending.';

const REG_SQL = `(CASE WHEN ${STALE_SQL} AND r.registration_status = 'processing' THEN 'failed' ELSE r.registration_status END)`;
const MAIL_SQL = `(CASE WHEN ${STALE_SQL} AND r.email_status = 'sending' THEN 'unknown' ELSE r.email_status END)`;

let ready = false;
export async function tablesReady() {
  if (ready) return true;
  const r = await query(`SELECT to_regclass('public.college_registration_batches') IS NOT NULL AND to_regclass('public.college_registration_records') IS NOT NULL AS ok`);
  ready = Boolean(r.rows[0]?.ok);
  return ready;
}

const iso = (v) => (v ? new Date(v).toISOString() : null);

export async function findExisting(rows, executor = { query }) {
  const candidates = rows.filter((r) => r.interested || r.status === 'Interested');
  const emails = [...new Set(candidates.map((r) => r.emailKey).filter(Boolean))];
  const colleges = [...new Set(candidates.map((r) => r.collegeKey).filter(Boolean))];
  const out = { emails: new Set(), colleges: new Set(), closedEmails: new Set(), closedColleges: new Set() };
  if (!emails.length && !colleges.length) return out;
  const u = await executor.query(`SELECT LOWER(TRIM(email)) AS k FROM users WHERE LOWER(TRIM(email)) = ANY($1::text[])`, [emails]);
  u.rows.forEach((x) => out.emails.add(x.k));
  const t = await executor.query(
    `SELECT k FROM (SELECT LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) AS k FROM tenants WHERE type = 'college') s WHERE k = ANY($1::text[])`, [colleges]);
  t.rows.forEach((x) => out.colleges.add(x.k));
  const c = await executor.query(
    `SELECT email_key, college_key FROM college_registration_records
     WHERE registration_status = 'initiated' AND user_id IS NULL AND (email_key = ANY($1::text[]) OR college_key = ANY($2::text[]))`, [emails, colleges]);
  c.rows.forEach((x) => { out.closedEmails.add(x.email_key); out.closedColleges.add(x.college_key); });
  return out;
}

export async function findPrevious(fingerprint, emailKeys) {
  const prev = await query(
    `SELECT GREATEST(
       (SELECT MAX(last_processed_at) FROM college_registration_batches WHERE content_sha256 = $1),
       (SELECT MAX(last_triggered_at) FROM college_registration_records WHERE email_key = ANY($2::text[]))
     ) AS at`, [fingerprint, emailKeys]);
  const resume = await query(
    `SELECT b.id, COUNT(*)::int AS outstanding FROM college_registration_batches b
     JOIN college_registration_records r ON r.batch_id = b.id
     WHERE b.content_sha256 = $1 AND NOT r.requires_confirmation AND ${REG_SQL} IN ('pending', 'failed')
     GROUP BY b.id, b.created_at ORDER BY b.created_at DESC LIMIT 1`, [fingerprint]);
  return { previousAt: iso(prev.rows[0]?.at), resumable: resume.rows[0] ? { batchId: resume.rows[0].id, outstanding: resume.rows[0].outstanding } : null };
}

export function mapBatch(b) {
  return {
    id: b.id, fileName: b.file_name, sheetName: b.sheet_name, totalRows: b.total_rows, interestedRows: b.interested_rows,
    eligibleRows: b.eligible_rows, outstanding: b.outstanding ?? 0, createdAt: iso(b.created_at), lastProcessedAt: iso(b.last_processed_at),
  };
}

export async function listBatches() {
  const r = await query(
    `SELECT b.*, (SELECT COUNT(*)::int FROM college_registration_records r
       WHERE r.batch_id = b.id AND NOT r.requires_confirmation AND ${REG_SQL} IN ('pending', 'failed')) AS outstanding
     FROM college_registration_batches b ORDER BY b.created_at DESC LIMIT 100`);
  return r.rows.map(mapBatch);
}

const SELECT = `
  SELECT r.*, ${REG_SQL} AS reg, ${MAIL_SQL} AS mail, COALESCE(${STALE_SQL}, false) AS stale,
    b.file_name, b.sheet_name,
    u.id AS u_id, u.role AS u_role, u.is_active, u.email_verified_at, u.registration_approved_at, u.registration_rejected_at,
    u.email_verification_expires_at, (u.email_verification_token IS NOT NULL) AS has_link,
    (u.password_hash = '${SETUP_PENDING_HASH}') AS setup_pending,
    EXISTS (SELECT 1 FROM college_registration_records n WHERE n.replaces_record_id = r.id) AS replaced
  FROM college_registration_records r
  JOIN college_registration_batches b ON b.id = r.batch_id
  LEFT JOIN users u ON u.id = r.user_id`;

export function accountState(row) {
  if (!row.u_id) return 'none';
  return deriveAccountState({ ...row, role: row.u_role, password_hash: row.setup_pending ? SETUP_PENDING_HASH : '' });
}

export function mapRecord(row) {
  const state = accountState(row);
  let verification = null; let verificationNote = '';
  if (row.reg === 'initiated') {
    if (state === 'none') { verification = 'deleted'; verificationNote = row.replaced ? 'Registered again in a newer row' : row.tenant_id ? 'The college still exists in PlacementHub' : ''; }
    else if (state === 'rejected') verification = 'rejected';
    else if (row.email_verified_at) {
      verification = 'verified';
      verificationNote = state === 'pending_approval' ? 'Awaiting approval' : state === 'deactivated' ? 'Deactivated' : 'Approved';
    } else {
      verification = 'pending';
      if (!row.has_link || !row.email_verification_expires_at || new Date(row.email_verification_expires_at).getTime() < Date.now()) verificationNote = 'Link expired';
    }
  }
  const busy = Boolean(row.claim_id) && !row.stale;
  const actions = [];
  if (!busy) {
    if (row.reg === 'pending') actions.push('register');
    if (row.reg === 'failed') actions.push('retry');
    if (row.reg === 'initiated' && state === 'pending_verification') actions.push('resend');
    if (row.reg === 'initiated' && state === 'none' && !row.tenant_id && !row.replaced) actions.push('reregister');
  }
  let error = row.error_message || '';
  if (row.stale) error = row.registration_status === 'processing' ? INTERRUPTED_MESSAGE : UNKNOWN_MESSAGE;
  if (!error && row.reg !== 'initiated') error = row.validation_message || '';
  return {
    id: row.id, batchId: row.batch_id, fileName: row.file_name, sheetName: row.sheet_name, rowNumber: row.row_number,
    collegeName: row.college_name, contactName: row.contact_name, email: row.email, phone: row.phone, sourceStatus: row.source_status,
    category: row.validation_category, registrationStatus: row.reg, emailStatus: row.mail, verification, verificationNote,
    lastTriggeredAt: iso(row.last_triggered_at), triggerCount: row.trigger_count, error,
    requiresConfirmation: row.requires_confirmation, actions,
  };
}

function where({ q, status, emailStatus, batchId }) {
  const conds = []; const params = [];
  const add = (sql, v) => { params.push(v); conds.push(sql.replace('?', `$${params.length}`)); };
  if (batchId) add('r.batch_id = ?::uuid', batchId);
  if (status === 'outstanding') conds.push(`${REG_SQL} IN ('pending', 'failed')`);
  else if (REGISTRATION_LABELS[status]) add(`${REG_SQL} = ?`, status);
  if (emailStatus === 'failed') conds.push(`${MAIL_SQL} IN ('failed', 'skipped')`);
  else if (['not_sent', 'sending', 'sent', 'unknown'].includes(emailStatus)) add(`${MAIL_SQL} = ?`, emailStatus);
  if (q) add(`(r.college_name || ' ' || r.contact_name || ' ' || r.email) ILIKE ?`, `%${q.replace(/[\\%_]/g, '\\$&')}%`);
  return { sql: conds.length ? `WHERE ${conds.join(' AND ')}` : '', params };
}

const ORDER = `ORDER BY b.created_at DESC, r.row_number, r.created_at`;

export async function listRecords(filters, page = 1) {
  const { sql, params } = where(filters);
  const total = (await query(`SELECT COUNT(*)::int AS n FROM college_registration_records r ${sql}`, params)).rows[0].n;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(Math.max(1, page), pages);
  const r = await query(`${SELECT} ${sql} ${ORDER} LIMIT ${PAGE_SIZE} OFFSET ${(current - 1) * PAGE_SIZE}`, params);
  return { records: r.rows.map(mapRecord), total, page: current, pages };
}

export async function exportRecords(filters) {
  const { sql, params } = where(filters);
  const r = await query(`${SELECT} ${sql} ${ORDER} LIMIT 10000`, params);
  return r.rows.map(mapRecord);
}

export async function batchRows(batchId) {
  return (await query(`${SELECT} WHERE r.batch_id = $1 ORDER BY r.row_number, r.created_at`, [batchId])).rows;
}

export async function getRow(id, executor = { query }) {
  return (await executor.query(`${SELECT} WHERE r.id = $1`, [id])).rows[0] || null;
}

export async function getHistory(id) {
  const r = await query(
    `SELECT a.id, a.new_values, a.created_at::timestamptz AS at, u.first_name, u.last_name
     FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.action = $1 AND a.entity_id = $2::uuid ORDER BY a.created_at DESC LIMIT 200`, [AUDIT_ATTEMPT, id]);
  return r.rows.map((h) => ({
    id: h.id, at: iso(h.at), actor: [h.first_name, h.last_name].filter(Boolean).join(' ') || 'Unknown',
    type: h.new_values?.type, phase: h.new_values?.phase, outcome: h.new_values?.outcome || null,
    summary: h.new_values?.summary || '', late: Boolean(h.new_values?.late),
  }));
}
