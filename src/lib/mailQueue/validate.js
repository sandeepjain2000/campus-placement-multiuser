import { randomBytes } from 'crypto';
import { query, transaction } from '@/lib/db';
import { canStudentRespondToOffer } from '@/lib/offerStatusNormalize';
import { fingerprint } from './payload';

const ACCOUNT_SQL = `
  SELECT u.id, u.email, u.communication_email, u.role, u.tenant_id, u.password_hash, u.is_active,
         u.email_verified_at, u.email_verification_token, u.email_verification_expires_at,
         u.registration_approved_at, u.registration_rejected_at,
         t.is_active AS tenant_active,
         (SELECT to_jsonb(sp) ->> 'archived_at' IS NOT NULL OR COALESCE((to_jsonb(sp) ->> 'is_deleted')::boolean, false)
            FROM student_profiles sp WHERE sp.user_id = u.id LIMIT 1) AS profile_archived
  FROM users u LEFT JOIN tenants t ON t.id = u.tenant_id`;

const RESET_TTL_MS = 60 * 60 * 1000;
/** A never-delivered reset link is replaced when less than this is left. */
const RESET_MIN_LEFT_MS = 30 * 60 * 1000;

export function addresses(to) {
  return (Array.isArray(to) ? to : [to])
    .flatMap((v) => String(v || '').split(','))
    .map((v) => {
      const m = /<([^<>]+@[^<>]+)>/.exec(v);
      return (m ? m[1] : v).trim().toLowerCase();
    })
    .filter((v) => v.includes('@'));
}

const owns = (u, list) => list.includes(String(u.email || '').trim().toLowerCase())
  || list.includes(String(u.communication_email || '').trim().toLowerCase());

async function byId(id) {
  return (await query(`${ACCOUNT_SQL} WHERE u.id = $1::uuid`, [id])).rows[0] || null;
}
async function byEmail(email) {
  if (!email) return null;
  return (await query(
    `${ACCOUNT_SQL} WHERE LOWER(TRIM(u.email)) = $1 OR LOWER(TRIM(u.communication_email)) = $1
     ORDER BY (LOWER(TRIM(u.email)) = $1) DESC LIMIT 1`, [email])).rows[0] || null;
}

function linkToken(opts) {
  const m = /[?&](?:amp;)?token=([A-Za-z0-9%_-]+)/.exec(`${opts.text || ''}\n${opts.html || ''}`);
  return m ? decodeURIComponent(m[1]) : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Work out which account an email is about and what must still hold when it is sent. */
export async function describeEmail(opts, meta = {}) {
  const list = addresses(opts.to);
  const context = opts.context;
  const validation = {};
  let account = null;

  if (context === 'email_verification') {
    const token = linkToken(opts);
    if (token) {
      account = (await query(`${ACCOUNT_SQL} WHERE u.email_verification_token = $1`, [token])).rows[0] || null;
      validation.token = fingerprint(token);
    }
  } else if (context === 'password_reset') {
    const token = linkToken(opts);
    if (token) {
      account = (await query(
        `${ACCOUNT_SQL} WHERE u.id = (SELECT user_id FROM password_reset_tokens WHERE token = $1 LIMIT 1)`, [token])).rows[0] || null;
      validation.token = fingerprint(token);
    }
  } else if (context === 'registration_pending_superadmin') {
    account = await byEmail(String(meta.subjectEmail || '').toLowerCase());
  } else if (context === 'student_registration_college_admin') {
    account = null;
  }

  if (!account && context !== 'registration_pending_superadmin' && list.length === 1) {
    // Some callers pass the acting user as recipientUserId, so trust it only when the address matches.
    if (UUID.test(String(opts.recipientUserId || ''))) {
      const u = await byId(opts.recipientUserId);
      if (u && owns(u, list)) account = u;
    }
    if (!account) account = await byEmail(list[0]);
  }

  if (account && (context === 'password_reset' || context === 'student_welcome')) {
    validation.password = fingerprint(account.password_hash);
  }
  if (account?.tenant_id && context === 'college_enrollment_key') {
    const k = (await query(`SELECT surface_token FROM shard_binding_pairs WHERE ref_scope_id = $1::uuid`, [account.tenant_id])).rows[0];
    if (k) validation.key = fingerprint(k.surface_token);
  }
  if (meta.offerId && UUID.test(String(meta.offerId))) validation.offerId = String(meta.offerId);
  if (account) validation.activeAtQueue = Boolean(account.is_active);

  return { accountId: account?.id || null, validation };
}

const stop = (code, reason, status = 'cancelled') => ({ ok: false, status, code, reason });
const OK = { ok: true };
const NEEDS_ACCOUNT = new Set(['password_reset', 'email_verification', 'registration_approved', 'registration_rejected',
  'college_enrollment_key', 'student_welcome', 'registration_received', 'registration_pending_superadmin']);

function inactive(u) {
  if (!u.is_active) return stop('account_inactive', 'The account is no longer active.');
  if (u.profile_archived) return stop('account_inactive', 'The student profile was archived or removed.');
  return null;
}

const isPendingRegistration = (u) => !u.is_active && !u.registration_approved_at && !u.registration_rejected_at;

/**
 * Check that a queued email is still right to send.
 * @returns {Promise<{ ok: true, opts?: object, validation?: object } | { ok: false, status: string, code: string, reason: string }>}
 */
export async function validateQueuedEmail(row, opts, now = new Date()) {
  const v = row.validation || {};
  const u = row.account_user_id ? await byId(row.account_user_id) : null;

  if (row.account_user_id && !u) return stop('account_removed', 'The account no longer exists.');
  if (!u) return NEEDS_ACCOUNT.has(row.context) ? stop('account_removed', 'No matching account was found.') : OK;
  if (row.context !== 'registration_pending_superadmin' && !owns(u, addresses(opts.to))) {
    return stop('address_changed', 'The account email address has changed.');
  }

  switch (row.context) {
    case 'email_verification': {
      if (u.email_verified_at) return stop('already_verified', 'The email address is already verified.');
      if (u.registration_rejected_at) return stop('registration_rejected', 'The registration was rejected.');
      if (u.registration_approved_at && !u.is_active) return stop('account_inactive', 'The account is no longer active.');
      const token = linkToken(opts);
      if (!token || !u.email_verification_token || token !== u.email_verification_token) {
        return stop('link_replaced', 'This verification link was replaced or withdrawn.');
      }
      // Same reading of the stored expiry as /api/auth/verify-email.
      const exp = u.email_verification_expires_at ? new Date(u.email_verification_expires_at).getTime() : NaN;
      if (Number.isFinite(exp) && exp <= now.getTime()) return stop('link_expired', 'The verification link expired before it could be sent.', 'expired');
      return OK;
    }

    case 'password_reset': {
      const off = inactive(u);
      if (off) return off;
      if (v.password !== fingerprint(u.password_hash)) return stop('password_changed', 'The password was changed after this request.');
      const token = linkToken(opts);
      return transaction(async (client) => {
        const t = (await client.query(
          `SELECT p.expires_at, EXISTS (SELECT 1 FROM password_reset_tokens n WHERE n.user_id = p.user_id AND n.token <> p.token
             AND n.created_at > p.created_at) AS newer
           FROM password_reset_tokens p WHERE p.token = $1 AND p.user_id = $2::uuid FOR UPDATE OF p`,
          [token, u.id])).rows[0];
        if (!t) return stop('link_replaced', 'This reset link was used, replaced or withdrawn.');
        if (t.newer) return stop('link_replaced', 'A newer reset link was requested.');
        if (new Date(t.expires_at).getTime() - now.getTime() >= RESET_MIN_LEFT_MS) return OK;
        // The old link never reached the user. Issue a fresh one-hour link in its place.
        const fresh = randomBytes(32).toString('hex');
        await client.query(`UPDATE password_reset_tokens SET token = $2, expires_at = $3 WHERE token = $1`,
          [token, fresh, new Date(now.getTime() + RESET_TTL_MS)]);
        const swap = (s) => (s ? String(s).split(token).join(fresh) : s);
        return { ok: true, opts: { ...opts, text: swap(opts.text), html: swap(opts.html) }, validation: { ...v, token: fingerprint(fresh) } };
      });
    }

    case 'registration_approved':
      return inactive(u) || OK;

    case 'college_enrollment_key': {
      const off = inactive(u);
      if (off) return off;
      if (u.tenant_active === false) return stop('account_inactive', 'The college is no longer active.');
      const k = (await query(`SELECT surface_token FROM shard_binding_pairs WHERE ref_scope_id = $1::uuid`, [u.tenant_id])).rows[0];
      if (!k || v.key !== fingerprint(k.surface_token)) return stop('key_changed', 'The enrollment key was changed or removed.');
      return OK;
    }

    case 'student_welcome': {
      const off = inactive(u);
      if (off) return off;
      if (v.password !== fingerprint(u.password_hash)) return stop('password_changed', 'The starting password was already changed.');
      return OK;
    }

    case 'registration_rejected':
      return u.registration_rejected_at && !u.is_active ? OK : stop('no_longer_rejected', 'The registration is no longer rejected.');

    case 'registration_received':
    case 'registration_pending_superadmin':
      return isPendingRegistration(u) ? OK : stop('no_longer_pending', 'The registration was already decided.');

    default: {
      if (v.activeAtQueue !== false || u.is_active) {
        const off = inactive(u);
        if (off) return off;
      } else if (u.registration_rejected_at || u.profile_archived) {
        return stop('account_inactive', 'The account is no longer active.');
      }
      if (v.offerId) {
        const o = (await query(`SELECT o.status, o.deadline, to_jsonb(o) ->> 'is_deleted' AS deleted FROM offers o WHERE o.id = $1::uuid`, [v.offerId])).rows[0];
        if (!o || o.deleted === 'true' || !canStudentRespondToOffer(o, now)) return stop('offer_closed', 'The offer is no longer open.');
      }
      return OK;
    }
  }
}
