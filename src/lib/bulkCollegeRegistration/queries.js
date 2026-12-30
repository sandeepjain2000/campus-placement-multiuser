import { query } from '@/lib/db';
import { deriveAccountState, SETUP_PENDING_HASH } from '@/lib/collegeOnboarding';
import {
  BATCH_PAGE_SIZE, EXPORT_CHUNK, EXPORT_MAX, PAGE_SIZE, REGISTRATION_LABELS, TRACKING_PAGE_SIZE, TRACKING_PAGE_SIZES,
  VERIFICATION_FILTERS,
} from './statuses';

export const AUDIT_BATCH = 'BULK_COLLEGE_BATCH_CREATED';
export const AUDIT_ATTEMPT = 'BULK_COLLEGE_ATTEMPT';
export const STALE_SQL = `(r.claim_id IS NOT NULL AND r.claimed_at < NOW() - INTERVAL '5 minutes')`;
export const INTERRUPTED_MESSAGE = 'Processing was interrupted before the account was created. Retry to try again.';
export const UNKNOWN_MESSAGE = 'It is not known whether the email was sent. Check before resending.';

const REG_SQL = `(CASE WHEN ${STALE_SQL} AND r.registration_status = 'processing' THEN 'failed' ELSE r.registration_status END)`;
const MAIL_SQL = `(CASE WHEN ${STALE_SQL} AND r.email_status = 'sending' THEN 'unknown' ELSE r.email_status END)`;
const EMAIL_TAKEN = `EXISTS (SELECT 1 FROM users ux WHERE LOWER(TRIM(ux.email)) = r.email_key)`;
const COLLEGE_TAKEN = `EXISTS (SELECT 1 FROM tenants tx WHERE tx.type = 'college' AND LOWER(REGEXP_REPLACE(TRIM(tx.name), '\\s+', ' ', 'g')) = r.college_key)`;
const NOW_EXISTS = `(${EMAIL_TAKEN} OR ${COLLEGE_TAKEN})`;
const OPEN_SQL = `NOT r.requires_confirmation AND ${REG_SQL} IN ('pending', 'failed')`;
const ACTIONABLE_SQL = `${OPEN_SQL} AND NOT ${NOW_EXISTS}`;
const NEEDS_UPDATE_SQL = `${OPEN_SQL} AND ${NOW_EXISTS}`;
const FROM = `
  FROM college_registration_records r
  JOIN college_registration_batches b ON b.id = r.batch_id
  LEFT JOIN users u ON u.id = r.user_id
  LEFT JOIN LATERAL (
    SELECT au.id, au.role, au.is_active, au.email_verified_at, au.registration_approved_at,
           au.registration_rejected_at, au.email_verification_expires_at,
           (au.email_verification_token IS NOT NULL) AS has_link,
           (au.password_hash = '${SETUP_PENDING_HASH}') AS setup_pending
    FROM users au
    JOIN tenants at ON at.id = au.tenant_id AND at.type = 'college'
    WHERE LOWER(TRIM(au.email)) = r.email_key
      AND au.role = 'college_admin'
      AND LOWER(REGEXP_REPLACE(TRIM(at.name), '\\s+', ' ', 'g')) = r.college_key
    LIMIT 1
  ) assoc ON true`;

let ready = false;
export async function tablesReady() {
  if (ready) return true;
  const r = await query(`SELECT to_regclass('public.college_registration_batches') IS NOT NULL
    AND to_regclass('public.college_registration_records') IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'college_registration_records' AND column_name = 'linked_record_id'
    )
    AND to_regclass('public.college_registration_mail_holds') IS NOT NULL AS ok`);
  ready = Boolean(r.rows[0]?.ok);
  return ready;
}

const iso = (v) => (v ? new Date(v).toISOString() : null);

export function pageSizeOf(value, allowed = TRACKING_PAGE_SIZES, fallback = TRACKING_PAGE_SIZE) {
  const n = parseInt(value, 10);
  return allowed.includes(n) ? n : fallback;
}

export async function findExisting(rows, executor = { query }) {
  const candidates = rows.filter((r) => r.interested || r.status === 'Interested');
  const emails = [...new Set(candidates.map((r) => r.emailKey).filter(Boolean))];
  const colleges = [...new Set(candidates.map((r) => r.collegeKey).filter(Boolean))];
  const out = { emails: new Set(), colleges: new Set(), closedEmails: new Set(), closedColleges: new Set(), emailRoles: new Map() };
  if (!emails.length && !colleges.length) return out;
  const u = await executor.query(`SELECT LOWER(TRIM(email)) AS k, role FROM users WHERE LOWER(TRIM(email)) = ANY($1::text[])`, [emails]);
  u.rows.forEach((x) => { out.emails.add(x.k); out.emailRoles.set(x.k, x.role); });
  const t = await executor.query(
    `SELECT k FROM (SELECT LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) AS k FROM tenants WHERE type = 'college') s WHERE k = ANY($1::text[])`, [colleges]);
  t.rows.forEach((x) => out.colleges.add(x.k));
  const c = await executor.query(
    `SELECT email_key, college_key FROM college_registration_records
     WHERE registration_status = 'initiated' AND user_id IS NULL AND (email_key = ANY($1::text[]) OR college_key = ANY($2::text[]))`, [emails, colleges]);
  c.rows.forEach((x) => { out.closedEmails.add(x.email_key); out.closedColleges.add(x.college_key); });
  return out;
}

/** Earlier outstanding work with the same email and college identity. */
export async function findPendingWork(rows, executor = { query }) {
  const emails = [...new Set(rows.map((r) => r.emailKey).filter(Boolean))];
  const colleges = [...new Set(rows.map((r) => r.collegeKey).filter(Boolean))];
  if (!emails.length || !colleges.length) return [];
  const r = await executor.query(
    `SELECT r.id, r.email_key, r.college_key, r.batch_id, r.row_number, r.registration_status, b.file_name, b.created_at
     FROM college_registration_records r
     JOIN college_registration_batches b ON b.id = r.batch_id
     WHERE ${REG_SQL} IN ('pending', 'failed', 'processing')
       AND r.email_key = ANY($1::text[]) AND r.college_key = ANY($2::text[])
     ORDER BY b.created_at ASC, r.row_number ASC, r.created_at ASC`, [emails, colleges]);
  return r.rows;
}

export function matchPendingWork(row, pending) {
  return pending.find((p) => p.email_key === row.emailKey && p.college_key === row.collegeKey) || null;
}

export async function findPrevious(fingerprint, emailKeys) {
  const prev = await query(
    `SELECT GREATEST(
       (SELECT MAX(last_processed_at) FROM college_registration_batches WHERE content_sha256 = $1),
       (SELECT MAX(last_triggered_at) FROM college_registration_records WHERE email_key = ANY($2::text[]))
     ) AS at`, [fingerprint, emailKeys]);
  const resume = await query(
    `SELECT b.id,
       COUNT(*) FILTER (WHERE ${ACTIONABLE_SQL})::int AS outstanding,
       COUNT(*) FILTER (WHERE ${NEEDS_UPDATE_SQL})::int AS needs_update
     FROM college_registration_batches b
     JOIN college_registration_records r ON r.batch_id = b.id
     WHERE b.content_sha256 = $1 AND ${OPEN_SQL}
     GROUP BY b.id, b.created_at ORDER BY b.created_at DESC LIMIT 1`, [fingerprint]);
  const row = resume.rows[0];
  return { previousAt: iso(prev.rows[0]?.at), resumable: row ? { batchId: row.id, outstanding: row.outstanding, needsUpdate: row.needs_update } : null };
}

export function mapBatch(b) {
  return {
    id: b.id, fileName: b.file_name, sheetName: b.sheet_name, totalRows: b.total_rows, interestedRows: b.interested_rows,
    eligibleRows: b.eligible_rows, outstanding: b.outstanding ?? 0, needsUpdate: b.needs_update ?? 0,
    createdAt: iso(b.created_at), lastProcessedAt: iso(b.last_processed_at),
  };
}

const BATCH_SELECT = `SELECT b.*,
    (SELECT COUNT(*)::int FROM college_registration_records r WHERE r.batch_id = b.id AND ${ACTIONABLE_SQL}) AS outstanding,
    (SELECT COUNT(*)::int FROM college_registration_records r WHERE r.batch_id = b.id AND ${NEEDS_UPDATE_SQL}) AS needs_update
     FROM college_registration_batches b`;

export async function listOutstandingBatches() {
  const r = await query(`${BATCH_SELECT}
     WHERE EXISTS (
       SELECT 1 FROM college_registration_records r
       WHERE r.batch_id = b.id AND (${ACTIONABLE_SQL} OR ${NEEDS_UPDATE_SQL})
     )
     ORDER BY b.created_at DESC`);
  return r.rows.map(mapBatch);
}

export async function getBatch(id) {
  const r = await query(`${BATCH_SELECT} WHERE b.id = $1`, [id]);
  return r.rows[0] ? mapBatch(r.rows[0]) : null;
}

export async function listBatches({ q = '', page = 1, pageSize = BATCH_PAGE_SIZE, focusId = '' } = {}) {
  const params = [];
  const conds = [];
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
    conds.push(`b.file_name ILIKE $${params.length}`);
  }
  const sql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const total = (await query(`SELECT COUNT(*)::int AS n FROM college_registration_batches b ${sql}`, params)).rows[0].n;
  const size = Math.max(1, pageSize);
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pages);
  const r = await query(`${BATCH_SELECT} ${sql} ORDER BY b.created_at DESC LIMIT ${size} OFFSET ${(current - 1) * size}`, params);
  const batches = r.rows.map(mapBatch);
  if (focusId && !batches.some((b) => b.id === focusId)) {
    const focused = await getBatch(focusId);
    if (focused) batches.unshift(focused);
  }
  return {
    batches, outstandingBatches: await listOutstandingBatches(),
    batchPage: current, batchPages: pages, batchTotal: total, batchPageSize: size,
  };
}

const SELECT = `
  SELECT r.*, ${REG_SQL} AS reg, ${MAIL_SQL} AS mail, COALESCE(${STALE_SQL}, false) AS stale,
    b.file_name, b.sheet_name, b.created_at AS batch_created_at,
    u.id AS u_id, u.role AS u_role, u.is_active, u.email_verified_at, u.registration_approved_at, u.registration_rejected_at,
    u.email_verification_expires_at, (u.email_verification_token IS NOT NULL) AS has_link,
    (u.password_hash = '${SETUP_PENDING_HASH}') AS setup_pending,
    assoc.id AS assoc_id, assoc.role AS assoc_role, assoc.is_active AS assoc_active,
    assoc.email_verified_at AS assoc_verified_at, assoc.registration_approved_at AS assoc_approved_at,
    assoc.registration_rejected_at AS assoc_rejected_at, assoc.email_verification_expires_at AS assoc_expires_at,
    assoc.has_link AS assoc_has_link, assoc.setup_pending AS assoc_setup_pending,
    EXISTS (SELECT 1 FROM college_registration_records n WHERE n.replaces_record_id = r.id) AS replaced,
    ${EMAIL_TAKEN} AS email_taken, ${COLLEGE_TAKEN} AS college_taken
  ${FROM}`;

export function accountState(row) {
  if (!row.u_id) return 'none';
  return deriveAccountState({ ...row, role: row.u_role, password_hash: row.setup_pending ? SETUP_PENDING_HASH : '' });
}

function linkExpired(hasLink, expiresAt) {
  if (!hasLink) return true;
  if (!expiresAt) return false;
  const exp = new Date(expiresAt);
  return Number.isFinite(exp.getTime()) && exp.getTime() < Date.now();
}

function verificationOf({ state, verifiedAt, hasLink, expiresAt, rejectedAt, replaced, tenantId }) {
  let verification = null; let verificationNote = '';
  if (state === 'none') { verification = 'deleted'; verificationNote = replaced ? 'Registered again in a newer row' : tenantId ? 'The college still exists in PlacementHub' : ''; }
  else if (state === 'rejected' || rejectedAt) verification = 'rejected';
  else if (verifiedAt) {
    verification = 'verified';
    verificationNote = state === 'pending_approval' ? 'Awaiting approval' : state === 'deactivated' ? 'Deactivated' : 'Approved';
  } else {
    verification = 'pending';
    if (linkExpired(hasLink, expiresAt)) verificationNote = 'Link expired';
  }
  return { verification, verificationNote };
}

function assocState(row) {
  if (!row.assoc_id) return 'none';
  return deriveAccountState({
    id: row.assoc_id, role: row.assoc_role, is_active: row.assoc_active, email_verified_at: row.assoc_verified_at,
    registration_approved_at: row.assoc_approved_at, registration_rejected_at: row.assoc_rejected_at,
    password_hash: row.assoc_setup_pending ? SETUP_PENDING_HASH : '',
  });
}

export function mapRecord(row) {
  const state = accountState(row);
  let verification = null; let verificationNote = '';
  if (row.reg === 'initiated') {
    ({ verification, verificationNote } = verificationOf({
      state, verifiedAt: row.email_verified_at, hasLink: row.has_link, expiresAt: row.email_verification_expires_at,
      rejectedAt: row.registration_rejected_at, replaced: row.replaced, tenantId: row.tenant_id,
    }));
  } else if (row.reg === 'already_registered' && row.assoc_id) {
    ({ verification, verificationNote } = verificationOf({
      state: assocState(row), verifiedAt: row.assoc_verified_at, hasLink: row.assoc_has_link, expiresAt: row.assoc_expires_at,
      rejectedAt: row.assoc_rejected_at, replaced: false, tenantId: null,
    }));
    verificationNote = verificationNote ? `${verificationNote}. Existing college account` : 'Existing college account';
  }
  const busy = Boolean(row.claim_id) && !row.stale;
  const taken = Boolean(row.email_taken || row.college_taken);
  const actions = [];
  if (!busy) {
    if (row.reg === 'pending' && !taken) actions.push('register');
    if (row.reg === 'failed' && !taken) actions.push('retry');
    if (row.reg === 'initiated' && state === 'pending_verification') actions.push('resend');
    if (row.reg === 'initiated' && state === 'none' && !row.tenant_id && !row.replaced) actions.push('reregister');
  }
  let error = row.error_message || '';
  if (row.stale) error = row.registration_status === 'processing' ? INTERRUPTED_MESSAGE : UNKNOWN_MESSAGE;
  if (!error && ['pending', 'failed'].includes(row.reg) && taken) error = 'This college is already registered. Update tracking to close this row.';
  if (!error && row.reg !== 'initiated') error = row.validation_message || '';
  return {
    id: row.id, batchId: row.batch_id, fileName: row.file_name, sheetName: row.sheet_name, rowNumber: row.row_number,
    collegeName: row.college_name, contactName: row.contact_name, email: row.email, phone: row.phone, sourceStatus: row.source_status,
    category: row.validation_category, registrationStatus: row.reg, emailStatus: row.mail, verification, verificationNote,
    lastTriggeredAt: iso(row.last_triggered_at), triggerCount: row.trigger_count, error,
    requiresConfirmation: row.requires_confirmation, actions, linkedRecordId: row.linked_record_id || null,
    createdAt: iso(row.created_at), userId: row.user_id || null, replacesRecordId: row.replaces_record_id || null,
  };
}

function where({ q, status, emailStatus, batchId, verification }) {
  const conds = []; const params = [];
  const add = (sql, v) => { params.push(v); conds.push(sql.replace('?', `$${params.length}`)); };
  if (batchId) add('r.batch_id = ?::uuid', batchId);
  if (status === 'outstanding') conds.push(`${ACTIONABLE_SQL}`);
  else if (REGISTRATION_LABELS[status]) add(`${REG_SQL} = ?`, status);
  if (emailStatus === 'failed') conds.push(`${MAIL_SQL} IN ('failed', 'skipped')`);
  else if (['not_sent', 'sending', 'sent', 'unknown'].includes(emailStatus)) add(`${MAIL_SQL} = ?`, emailStatus);
  const pendingLive = `(${REG_SQL} = 'initiated' AND u.id IS NOT NULL AND u.email_verified_at IS NULL AND u.registration_rejected_at IS NULL)`;
  const pendingAssoc = `(${REG_SQL} = 'already_registered' AND assoc.id IS NOT NULL AND assoc.email_verified_at IS NULL AND assoc.registration_rejected_at IS NULL)`;
  if (verification === 'pending') conds.push(`(${pendingLive} OR ${pendingAssoc})`);
  else if (verification === 'expired') {
    conds.push(`(
      (${pendingLive} AND (u.email_verification_token IS NULL OR (u.email_verification_expires_at IS NOT NULL AND u.email_verification_expires_at < NOW())))
      OR (${pendingAssoc} AND (assoc.has_link IS NOT TRUE OR (assoc.email_verification_expires_at IS NOT NULL AND assoc.email_verification_expires_at < NOW())))
    )`);
  } else if (verification === 'verified') conds.push(`((${REG_SQL} = 'initiated' AND u.email_verified_at IS NOT NULL) OR (${REG_SQL} = 'already_registered' AND assoc.email_verified_at IS NOT NULL))`);
  else if (verification === 'rejected') conds.push(`((${REG_SQL} = 'initiated' AND u.registration_rejected_at IS NOT NULL) OR (${REG_SQL} = 'already_registered' AND assoc.registration_rejected_at IS NOT NULL))`);
  else if (verification === 'deleted') conds.push(`${REG_SQL} = 'initiated' AND u.id IS NULL`);
  if (q) add(`(r.college_name || ' ' || r.contact_name || ' ' || r.email) ILIKE ?`, `%${q.replace(/[\\%_]/g, '\\$&')}%`);
  return { sql: conds.length ? `WHERE ${conds.join(' AND ')}` : '', params };
}

const ORDER = `ORDER BY b.created_at DESC, r.row_number, r.created_at`;

export async function listRecords(filters, page = 1, pageSize = TRACKING_PAGE_SIZE) {
  const size = pageSizeOf(pageSize);
  const { sql, params } = where(filters);
  const total = (await query(`SELECT COUNT(*)::int AS n ${FROM} ${sql}`, params)).rows[0].n;
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, page), pages);
  const r = await query(`${SELECT} ${sql} ${ORDER} LIMIT ${size} OFFSET ${(current - 1) * size}`, params);
  return { records: r.rows.map(mapRecord), total, page: current, pages, pageSize: size };
}

export async function exportRecords(filters) {
  const { sql, params } = where(filters);
  const total = (await query(`SELECT COUNT(*)::int AS n ${FROM} ${sql}`, params)).rows[0].n;
  if (total > EXPORT_MAX) {
    const err = new Error(`This export has ${total} matching colleges. Narrow the filters to ${EXPORT_MAX} or fewer, then export again.`);
    err.status = 413;
    err.code = 'export_too_large';
    throw err;
  }
  const out = [];
  for (let offset = 0; offset < total; offset += EXPORT_CHUNK) {
    const r = await query(`${SELECT} ${sql} ${ORDER} LIMIT ${EXPORT_CHUNK} OFFSET ${offset}`, params);
    out.push(...r.rows.map(mapRecord));
  }
  return out;
}

export async function batchRows(batchId) {
  return (await query(`${SELECT} WHERE r.batch_id = $1 ORDER BY r.row_number, r.created_at`, [batchId])).rows;
}

export async function getRow(id, executor = { query }) {
  return (await executor.query(`${SELECT} WHERE r.id = $1`, [id])).rows[0] || null;
}

function mapAudit(h) {
  return {
    id: h.id, at: iso(h.at), actor: [h.first_name, h.last_name].filter(Boolean).join(' ') || 'Unknown',
    type: h.new_values?.type, phase: h.new_values?.phase, outcome: h.new_values?.outcome || null,
    summary: h.new_values?.summary || '', late: Boolean(h.new_values?.late),
    recordId: h.entity_id,
  };
}

export async function getHistory(id) {
  const r = await query(
    `SELECT a.id, a.entity_id, a.new_values, a.created_at::timestamptz AS at, u.first_name, u.last_name
     FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.action = $1 AND a.entity_id = $2::uuid ORDER BY a.created_at DESC LIMIT 200`, [AUDIT_ATTEMPT, id]);
  return r.rows.map(mapAudit);
}

async function replacementChain(row) {
  const ids = new Set([row.id]);
  let cursor = row;
  while (cursor?.replaces_record_id && !ids.has(cursor.replaces_record_id)) {
    ids.add(cursor.replaces_record_id);
    cursor = await getRow(cursor.replaces_record_id);
  }
  let next = (await query(`SELECT id FROM college_registration_records WHERE replaces_record_id = $1`, [row.id])).rows[0];
  while (next && !ids.has(next.id)) {
    ids.add(next.id);
    next = (await query(`SELECT id FROM college_registration_records WHERE replaces_record_id = $1`, [next.id])).rows[0];
  }
  return ids;
}

/** Related records for one college lifecycle. Identity requires both email and college keys. */
export async function relatedRecords(row) {
  const ids = await replacementChain(row);
  if (row.email_key && row.college_key) {
    const same = await query(
      `${SELECT} WHERE r.email_key = $1 AND r.college_key = $2 ORDER BY r.created_at ASC`, [row.email_key, row.college_key]);
    const initiated = same.rows.filter((r) => r.registration_status === 'initiated' || r.user_id);
    const currentUser = row.user_id || initiated.find((r) => r.user_id)?.user_id || null;
    const deletedBoundary = same.rows.find((r) => r.registration_status === 'initiated' && !r.user_id && r.tenant_id == null);
    for (const other of same.rows) {
      if (ids.has(other.id)) continue;
      if (currentUser && other.user_id && other.user_id !== currentUser) continue;
      if (row.replaces_record_id || row.user_id) {
        if (other.user_id && currentUser && other.user_id !== currentUser) continue;
        if (!other.user_id && other.registration_status === 'initiated' && other.id !== row.id && !ids.has(other.replaces_record_id)) {
          if (deletedBoundary && new Date(other.created_at) < new Date(row.created_at) && other.user_id !== row.user_id) continue;
        }
      } else if (deletedBoundary && !row.user_id && row.registration_status !== 'initiated') {
        const afterDelete = new Date(other.created_at) >= new Date(deletedBoundary.created_at);
        const currentAfter = new Date(row.created_at) >= new Date(deletedBoundary.created_at);
        if (afterDelete !== currentAfter && other.registration_status === 'initiated') continue;
      }
      if (other.user_id && currentUser && other.user_id !== currentUser) continue;
      ids.add(other.id);
    }
  }
  if (!ids.size) return [row];
  const r = await query(`${SELECT} WHERE r.id = ANY($1::uuid[]) ORDER BY r.created_at ASC`, [[...ids]]);
  return r.rows;
}

function skipEvent(record) {
  if (!['already_registered', 'excluded', 'linked'].includes(record.reg || record.registrationStatus)) return null;
  const status = record.reg || record.registrationStatus;
  const title = status === 'already_registered' ? 'Skipped — already registered'
    : status === 'linked' ? 'Waiting in an earlier upload'
      : 'Skipped — excluded';
  return {
    id: `skip-${record.id}`,
    at: iso(record.created_at),
    actor: '',
    kind: 'skipped',
    title,
    detail: `${record.file_name || record.fileName}, row ${record.row_number || record.rowNumber}. No new registration was attempted.`,
    recordId: record.id,
    fileName: record.file_name || record.fileName,
    rowNumber: record.row_number || record.rowNumber,
  };
}

function auditTitle(h) {
  if (h.type === 'reconcile') return 'Reconciled — already registered';
  if (h.phase === 'started') {
    if (h.type === 'retry') return 'Registration retry started';
    if (h.type === 'resend') return 'Verification email resend started';
    if (h.type === 'reregister') return 'Registration started again';
    return 'Registration started';
  }
  if (h.phase === 'created') return 'College account created';
  if (h.outcome === 'interrupted') return 'Interrupted';
  if (h.outcome === 'email_sent') return 'Verification email sent';
  if (h.outcome === 'email_failed' || h.outcome === 'email_skipped') return 'Verification email failed';
  if (h.outcome === 'email_unknown') return 'Verification email unconfirmed';
  if (h.outcome === 'already_registered') return 'Already registered';
  if (h.outcome === 'failed') return 'Registration failed';
  if (h.outcome === 'initiated') return 'Registration initiated';
  return h.summary || 'Finished';
}

const HISTORY_PAGE = 400;

export async function getCollegeHistory(id, { historyBeforeId = null } = {}) {
  const row = await getRow(id);
  if (!row) return null;
  const related = await relatedRecords(row);
  const ids = related.map((r) => r.id);
  let before = null;
  if (historyBeforeId) {
    before = (await query(
      `SELECT id, created_at FROM audit_logs WHERE id = $1::uuid AND action = $2 AND entity_id = ANY($3::uuid[])`,
      [historyBeforeId, AUDIT_ATTEMPT, ids])).rows[0] || null;
    if (!before) return null;
  }
  const audits = ids.length ? (await query(
    `SELECT a.id, a.entity_id, a.new_values, a.created_at::timestamptz AS at, u.first_name, u.last_name
     FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.action = $1 AND a.entity_id = ANY($2::uuid[])
       AND ($3::timestamptz IS NULL OR (a.created_at, a.id) < ($3::timestamptz, $4::uuid))
     ORDER BY a.created_at DESC, a.id DESC LIMIT $5`,
    [AUDIT_ATTEMPT, ids, before?.created_at || null, before?.id || null, HISTORY_PAGE + 1])).rows.map(mapAudit) : [];
  const hasMoreAudits = audits.length > HISTORY_PAGE;
  const pageAudits = hasMoreAudits ? audits.slice(0, HISTORY_PAGE) : audits;
  const byId = Object.fromEntries(related.map((r) => [r.id, r]));
  const timeline = [];
  if (!historyBeforeId) {
    for (const rec of related) {
      const skip = skipEvent(rec);
      if (skip && !pageAudits.some((h) => h.recordId === rec.id) && !hasMoreAudits) timeline.push(skip);
      else if (skip && !pageAudits.some((h) => h.recordId === rec.id) && hasMoreAudits) {
        const oldest = pageAudits[pageAudits.length - 1];
        if (!oldest || new Date(skip.at || 0) >= new Date(oldest.at || 0)) timeline.push(skip);
      }
    }
  }
  for (const h of pageAudits) {
    const rec = byId[h.recordId];
    timeline.push({
      ...h,
      kind: 'attempt',
      title: auditTitle(h),
      detail: rec ? `${rec.file_name}, row ${rec.row_number}` : '',
      fileName: rec?.file_name,
      rowNumber: rec?.row_number,
    });
  }
  timeline.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0) || String(b.id).localeCompare(String(a.id)));
  const overflow = timeline.length > HISTORY_PAGE;
  const page = overflow ? timeline.slice(0, HISTORY_PAGE) : timeline;
  const oldestAudit = [...page].reverse().find((e) => e.kind === 'attempt') || pageAudits[pageAudits.length - 1];
  const timelineHasMore = hasMoreAudits || overflow;
  return {
    record: mapRecord(row), history: pageAudits.filter((h) => h.recordId === id), timeline: page,
    relatedCount: related.length, timelineHasMore, historyCursor: timelineHasMore && oldestAudit ? oldestAudit.id : null,
  };
}

export { PAGE_SIZE, TRACKING_PAGE_SIZE, VERIFICATION_FILTERS };
