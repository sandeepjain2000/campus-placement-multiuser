/**
 * College accounts that PlacementHub creates on a college's behalf.
 *
 * Internal service only. No public route creates these accounts; a future caller must authorise the
 * request and validate the email and college name before calling createPendingCollegeAccount.
 *
 * Such an account is "setup pending" until the college opens its setup link, confirms its email and
 * chooses a password (/register/complete). Until then it cannot sign in, be verified, approved or
 * activated by any other path (see the guards that import isSetupPending / SETUP_PENDING_HASH).
 */
import { createHash } from 'crypto';
import { query, transaction } from '@/lib/db';
import { lockRegistrationIdentity } from '@/lib/registrationLocks';
import {
  assertCollegeNameAvailable,
  normalizeOrganizationName,
  organizationNameKey,
} from '@/lib/organizationNames';
import { normalizeUserEmail } from '@/lib/userEmail';
import { slugify } from '@/lib/utils';
import { generateSurfaceToken } from '@/lib/shardBinding';
import { getSmtpDailyLimitState } from '@/lib/mailDailyLimit';
import { newEmailVerificationToken } from '@/lib/emailVerification';
import { sendCollegeSetupEmail } from '@/lib/email/sendVerification';
import { getPhoneValidationError, normalizePersonName, validatePersonName } from '@/lib/validators';

/** Stored as password_hash while setup is pending. Not a bcrypt hash, so sign-in can never match it. */
export const SETUP_PENDING_HASH = '!college-onboarding:password-setup-pending';
export const SETUP_LINK_DAYS = 7;
/** Emails kept free for everything else PlacementHub sends that day. */
export const MAIL_CAPACITY_RESERVE = 10;
export const ADMIN_RESEND_GUARD_MINUTES = 10;
/** A send claimed longer ago than this without a recorded outcome is reported as "unknown". */
export const SEND_CLAIM_STALE_MINUTES = 15;

export const AUDIT_INITIATE = 'INITIATE_COLLEGE_REGISTRATION';
export const AUDIT_SEND = 'SEND_COLLEGE_SETUP_EMAIL';
export const AUDIT_COMPLETE = 'COMPLETE_COLLEGE_REGISTRATION';

const SEND_CALLERS = new Set(['initial', 'admin']);

export function isSetupPending(user) {
  return Boolean(user) && user.password_hash === SETUP_PENDING_HASH;
}

/** Identifies one setup link without storing or logging the token. */
export function linkId(token) {
  return createHash('sha256').update(String(token)).digest('hex').slice(0, 12);
}

export function setupEmailContext(id) {
  return `college_onboarding_setup:${id}`;
}

/** Designations that appear in uploaded data instead of a person's name. Not stored as a contact name. */
const GENERIC_CONTACT = /^(office|info|tpo|principal|head|dean|director|placement|coordinator|scie)(\s+(office|info|tpo|principal|head|dean|director|placement|coordinator|scie))*$/i;

/** First / last name from a contact name, or empty strings when it is missing, generic or not a valid person name. */
export function contactNameParts(contactName) {
  const full = normalizePersonName(contactName);
  if (!full || full.includes('/') || GENERIC_CONTACT.test(full) || validatePersonName(full, { label: 'Name' })) {
    return { firstName: '', lastName: '' };
  }
  const parts = full.split(' ');
  return { firstName: parts[0].slice(0, 100), lastName: parts.slice(1).join(' ').slice(0, 100) };
}

/**
 * Keep a phone only when it is a valid PlacementHub mobile number.
 * Uploaded values often omit the country code (`9876543210`, `919876543210`); those are stored as `+91…`.
 * Anything else is left blank. The number itself is never invented.
 */
export function cleanPhone(phone) {
  let compact = String(phone || '').replace(/[\s-]/g, '');
  if (/^[6-9]\d{9}$/.test(compact)) compact = `+91${compact}`;
  else if (/^91[6-9]\d{9}$/.test(compact)) compact = `+${compact}`;
  return compact && !getPhoneValidationError(compact) ? compact : '';
}

/**
 * @returns {Promise<{ limit: number | null, sentToday: number, remaining: number | null, reserve: number, resetsAt: string | null }>}
 */
export async function getMailCapacity() {
  const state = await getSmtpDailyLimitState();
  const r = await query(`SELECT (CURRENT_DATE + 1)::timestamptz AS resets_at`);
  const resetsAt = r.rows[0]?.resets_at ? new Date(r.rows[0].resets_at).toISOString() : null;
  if (state.limit == null) {
    return { limit: null, sentToday: state.sentToday, remaining: null, reserve: MAIL_CAPACITY_RESERVE, resetsAt };
  }
  return {
    limit: state.limit,
    sentToday: state.sentToday,
    remaining: Math.max(0, state.limit - state.sentToday),
    reserve: MAIL_CAPACITY_RESERVE,
    resetsAt,
  };
}

export function capacityAllowsSend(capacity) {
  return Boolean(capacity) && (capacity.limit == null || capacity.remaining > capacity.reserve);
}

const ACCOUNT_COLUMNS = `
  u.id, u.email, u.role, u.tenant_id, u.first_name, u.last_name, u.password_hash, u.is_active,
  u.email_verified_at, u.registration_approved_at, u.registration_rejected_at, u.created_at,
  u.email_verification_token,
  u.email_verification_expires_at AS verification_expires_local,
  u.email_verification_expires_at::timestamptz AS verification_expires_db,
  (u.email_verification_token IS NULL OR u.email_verification_expires_at IS NULL
     OR u.email_verification_expires_at <= NOW()) AS verification_expired_db,
  t.name AS tenant_name`;

/** @param {{ query: Function }} executor — transaction client or `{ query }` */
export async function findAccount(executor, email) {
  const r = await executor.query(
    `SELECT ${ACCOUNT_COLUMNS},
       EXISTS (SELECT 1 FROM audit_logs a WHERE a.action = $2 AND a.entity_id = u.id) AS created_by_automation
     FROM users u
     LEFT JOIN tenants t ON t.id = u.tenant_id
     WHERE LOWER(TRIM(u.email)) = $1
     LIMIT 1`,
    [normalizeUserEmail(email), AUDIT_INITIATE],
  );
  return r.rows[0] || null;
}

/**
 * none | setup_pending | pending_verification | pending_approval | active | rejected | deactivated | email_in_use_other
 */
export function deriveAccountState(row, { collegeName } = {}) {
  if (!row) return 'none';
  if (row.role !== 'college_admin') return 'email_in_use_other';
  if (
    collegeName
    && organizationNameKey(row.tenant_name || '') !== organizationNameKey(collegeName)
  ) {
    return 'email_in_use_other';
  }
  if (isSetupPending(row)) return 'setup_pending';
  if (row.registration_rejected_at) return 'rejected';
  if (row.is_active) return 'active';
  if (row.registration_approved_at) return 'deactivated';
  if (!row.email_verified_at) return 'pending_verification';
  return 'pending_approval';
}

async function lastSendForLink(executor, userId, id) {
  const r = await executor.query(
    `SELECT new_values->>'status' AS status,
            created_at::timestamptz AS at,
            (created_at < NOW() - make_interval(mins => $4)) AS stale
     FROM audit_logs
     WHERE action = $1 AND entity_id = $2::uuid AND new_values->>'linkId' = $3
     ORDER BY created_at DESC
     LIMIT 1`,
    [AUDIT_SEND, userId, id, SEND_CLAIM_STALE_MINUTES],
  );
  return r.rows[0] || null;
}

/** sent | skipped | failed | sending | unknown | none */
export function sendStatusOf(last) {
  if (!last?.status) return 'none';
  if (last.status === 'sending') return last.stale ? 'unknown' : 'sending';
  return last.status;
}

/** Setup-email outcome for the account's current link only. */
export async function setupEmailState(executor, user) {
  if (!isSetupPending(user)) return null;
  const token = user.email_verification_token;
  const id = token ? linkId(token) : null;
  const last = id ? await lastSendForLink(executor, user.id, id) : null;
  return {
    status: sendStatusOf(last),
    at: last?.at ? new Date(last.at).toISOString() : null,
    linkId: id,
    linkExpiresAt: user.verification_expires_db ? new Date(user.verification_expires_db).toISOString() : null,
    linkExpired: Boolean(user.verification_expired_db),
  };
}

function isoOrNull(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

/** Read-only account report for one email. Never includes tokens or hashes. */
export async function getAccountReport(email, { collegeName } = {}) {
  const executor = { query };
  const row = await findAccount(executor, email);
  const state = deriveAccountState(row, { collegeName });
  const report = { email: normalizeUserEmail(email), state };
  if (!row || state === 'email_in_use_other') return report;

  // Same reading of the stored expiry as /api/auth/verify-email, so "expired" means what that route does.
  let verificationLinkExpiresAt = null;
  let verificationLinkExpired = null;
  if (state === 'pending_verification' && row.email_verification_token) {
    verificationLinkExpiresAt = isoOrNull(row.verification_expires_local);
    verificationLinkExpired = verificationLinkExpiresAt
      ? new Date(verificationLinkExpiresAt).getTime() < Date.now()
      : null;
  }

  return {
    ...report,
    setupPending: isSetupPending(row),
    createdByAutomation: Boolean(row.created_by_automation),
    collegeName: row.tenant_name || null,
    emailVerified: Boolean(row.email_verified_at),
    createdAt: isoOrNull(row.created_at),
    verificationLinkExpiresAt,
    verificationLinkExpired,
    setupEmail: await setupEmailState(executor, row),
  };
}

function conflict(code) {
  const err = new Error(code);
  err.conflict = code;
  return err;
}

/**
 * Create a setup-pending college account inside the caller's transaction.
 * Existing account for the same email and college → { created: false, state } (idempotent).
 * Throws an error with `.conflict` = email_in_use_other | college_name_in_use.
 */
export async function createPendingCollegeAccount(client, { email, collegeName, contactName, phone }) {
  const emailKey = normalizeUserEmail(email);
  const name = normalizeOrganizationName(collegeName);
  await lockRegistrationIdentity(client, { email: emailKey, collegeName: name });

  const existing = await findAccount(client, emailKey);
  if (existing) {
    const state = deriveAccountState(existing, { collegeName: name });
    if (state === 'email_in_use_other') throw conflict('email_in_use_other');
    return { created: false, state, userId: existing.id };
  }

  try {
    await assertCollegeNameAvailable(client, name);
  } catch (e) {
    if (e.message === 'COLLEGE_NAME_EXISTS') throw conflict('college_name_in_use');
    throw e;
  }

  const slug = `${slugify(name)}-${Date.now().toString(36)}`;
  const tenant = await client.query(
    `INSERT INTO tenants (name, slug, city, state, email, communication_email, is_active)
     VALUES ($1, $2, '', '', $3, $3, false) RETURNING id, name`,
    [name, slug, emailKey],
  );
  const tenantId = tenant.rows[0].id;
  await client.query(`INSERT INTO college_settings (tenant_id) VALUES ($1)`, [tenantId]);
  await client.query(
    `INSERT INTO shard_binding_pairs (ref_scope_id, surface_token) VALUES ($1, $2)`,
    [tenantId, generateSurfaceToken()],
  );

  const { firstName, lastName } = contactNameParts(contactName);
  const user = await client.query(
    `INSERT INTO users (tenant_id, email, communication_email, password_hash, role, first_name, last_name, phone,
                        is_verified, is_active, email_verification_token, email_verification_expires_at)
     VALUES ($1, $2, $2, $3, 'college_admin', $4, $5, $6, false, false, $7, NOW() + make_interval(days => $8))
     RETURNING id`,
    [tenantId, emailKey, SETUP_PENDING_HASH, firstName, lastName, cleanPhone(phone), newEmailVerificationToken(), SETUP_LINK_DAYS],
  );
  const userId = user.rows[0].id;

  // Durable "created by PlacementHub" marker, committed with the account (survives setup completion).
  await client.query(
    `INSERT INTO audit_logs (user_id, tenant_id, action, entity_type, entity_id, new_values)
     VALUES (NULL, $1::uuid, $2, 'users', $3::uuid, $4::jsonb)`,
    [
      tenantId,
      AUDIT_INITIATE,
      userId,
      JSON.stringify({ summary: `College registration initiated for ${emailKey}`, email: emailKey, collegeName: tenant.rows[0].name }),
    ],
  );

  return { created: true, state: 'setup_pending', userId, tenantId };
}

async function insertSendRow(client, user, { id, status, caller, reason, actorUserId }) {
  const r = await client.query(
    `INSERT INTO audit_logs (user_id, tenant_id, action, entity_type, entity_id, new_values)
     VALUES ($1::uuid, $2::uuid, $3, 'users', $4::uuid, $5::jsonb)
     RETURNING id`,
    [
      actorUserId || null,
      user.tenant_id || null,
      AUDIT_SEND,
      user.id,
      JSON.stringify({
        summary: `College setup email to ${user.email} (${caller})`,
        linkId: id,
        status,
        caller,
        ...(reason ? { reason } : {}),
      }),
    ],
  );
  return r.rows[0].id;
}

/**
 * The only sender of college setup emails.
 *
 * Callers: initial (first delivery, safe to retry; never resends a sent link), admin (Super Admin Resend).
 * Under the college's email lock it decides and records a "sending" claim, commits, sends outside the
 * transaction (the mailer needs its own pool connection; serverless pools have one), then records the
 * outcome. Concurrent callers see the claim and do not send again.
 *
 * outcome: sent | skipped | failed | already_sent | in_progress | outcome_unknown | link_expired |
 *          not_setup_pending | too_soon
 */
export async function deliverSetupEmail(email, { caller, actorUserId = null } = {}) {
  if (!SEND_CALLERS.has(caller)) throw new Error('INVALID_SETUP_EMAIL_CALLER');
  const emailKey = normalizeUserEmail(email);
  const capacity = caller === 'admin' ? null : await getMailCapacity();

  const claim = await transaction(async (client) => {
    await lockRegistrationIdentity(client, { email: emailKey });
    const r = await client.query(
      `SELECT u.id, u.email, u.first_name, u.tenant_id, u.password_hash, u.email_verification_token,
              u.registration_rejected_at, u.is_active,
              (u.email_verification_token IS NULL OR u.email_verification_expires_at IS NULL
                 OR u.email_verification_expires_at <= NOW()) AS expired
       FROM users u
       WHERE LOWER(TRIM(u.email)) = $1 AND u.role = 'college_admin'
       LIMIT 1
       FOR UPDATE`,
      [emailKey],
    );
    const user = r.rows[0];
    if (!user || !isSetupPending(user) || user.registration_rejected_at || user.is_active) {
      return { outcome: 'not_setup_pending' };
    }

    let token = user.email_verification_token;
    if (caller === 'admin') {
      const recent = await client.query(
        `SELECT FLOOR(EXTRACT(EPOCH FROM (NOW() - created_at::timestamptz)) / 60)::int AS minutes_ago
         FROM audit_logs
         WHERE action = $1 AND entity_id = $2::uuid
           AND new_values->>'status' IN ('sent', 'sending')
           AND created_at > NOW() - make_interval(mins => $3)
         ORDER BY created_at DESC
         LIMIT 1`,
        [AUDIT_SEND, user.id, ADMIN_RESEND_GUARD_MINUTES],
      );
      if (recent.rows[0]) return { outcome: 'too_soon', minutesAgo: recent.rows[0].minutes_ago };
      if (user.expired) {
        // Only an expired link is replaced, so a link already in the college's inbox keeps working.
        token = newEmailVerificationToken();
        await client.query(
          `UPDATE users
           SET email_verification_token = $2,
               email_verification_expires_at = NOW() + make_interval(days => $3),
               updated_at = NOW()
           WHERE id = $1::uuid`,
          [user.id, token, SETUP_LINK_DAYS],
        );
      }
    } else {
      if (user.expired) return { outcome: 'link_expired', linkId: token ? linkId(token) : null };
      const id = linkId(token);
      const status = sendStatusOf(await lastSendForLink(client, user.id, id));
      if (status === 'sent') return { outcome: 'already_sent', linkId: id };
      if (status === 'sending') return { outcome: 'in_progress', linkId: id };
      if (status === 'unknown') return { outcome: 'outcome_unknown', linkId: id };
      if (!capacityAllowsSend(capacity)) {
        await insertSendRow(client, user, { id, status: 'skipped', caller, reason: 'mail_capacity_low', actorUserId });
        return { outcome: 'skipped', reason: 'mail_capacity_low', linkId: id };
      }
    }

    const id = linkId(token);
    const rowId = await insertSendRow(client, user, { id, status: 'sending', caller, actorUserId });
    return { outcome: 'claimed', rowId, linkId: id, token, user };
  });

  if (claim.outcome !== 'claimed') return claim;

  let status = 'failed';
  let reason = null;
  try {
    const res = await sendCollegeSetupEmail({
      to: claim.user.email,
      firstName: claim.user.first_name,
      token: claim.token,
      context: setupEmailContext(claim.linkId),
      userId: actorUserId || undefined,
      recipientUserId: claim.user.id,
    });
    if (res?.sent) {
      status = 'sent';
    } else {
      status = 'skipped';
      reason = String(res?.reason || 'not_sent').slice(0, 100);
    }
  } catch (e) {
    status = 'failed';
    reason = String(e?.code || e?.message || 'send_failed').slice(0, 200);
  }

  try {
    await query(
      `UPDATE audit_logs SET new_values = new_values || $2::jsonb WHERE id = $1::uuid`,
      [claim.rowId, JSON.stringify({ status, ...(reason ? { reason } : {}) })],
    );
  } catch (e) {
    // The claim stays "sending" and is reported as "unknown" later; nothing resends it automatically.
    console.error('[college-onboarding] could not record setup email outcome:', e.message);
    return { outcome: status, linkId: claim.linkId, ...(reason ? { reason } : {}), recorded: false };
  }
  return { outcome: status, linkId: claim.linkId, ...(reason ? { reason } : {}) };
}

const SETUP_TOKEN_MATCH = `
  u.email_verification_token = $1
  AND u.password_hash = $2
  AND u.role = 'college_admin'
  AND u.is_active = false
  AND u.registration_rejected_at IS NULL
  AND u.email_verification_expires_at > NOW()`;

/** Prefill for the completion page; null when the link is invalid, expired or already used. */
export async function findSetupByToken(token) {
  const t = String(token || '').trim();
  if (t.length < 32) return null;
  const r = await query(
    `SELECT u.first_name, u.last_name, u.email, u.phone, t.name AS college_name, t.city, t.state
     FROM users u
     LEFT JOIN tenants t ON t.id = u.tenant_id
     WHERE ${SETUP_TOKEN_MATCH}
     LIMIT 1`,
    [t, SETUP_PENDING_HASH],
  );
  return r.rows[0] || null;
}

/**
 * One conditional UPDATE is both the check and the write: a second submission of the same link,
 * an expired link (database clock) or an ordinary account's token all match zero rows.
 * @returns {Promise<{ id: string, tenant_id: string, email: string } | null>}
 */
export async function completeCollegeSetup({ token, passwordHash, firstName, lastName, ipAddress }) {
  const t = String(token || '').trim();
  if (t.length < 32) return null;
  const keepName = !String(firstName || '').trim();
  return transaction(async (client) => {
    const r = await client.query(
      `UPDATE users u
       SET password_hash = $3,
           first_name = CASE WHEN $6 THEN u.first_name ELSE $4 END,
           last_name = CASE WHEN $6 THEN u.last_name ELSE $5 END,
           email_verified_at = NOW(),
           is_verified = true,
           email_verification_token = NULL,
           email_verification_expires_at = NULL,
           updated_at = NOW()
       WHERE ${SETUP_TOKEN_MATCH}
       RETURNING u.id, u.tenant_id, u.email`,
      [t, SETUP_PENDING_HASH, passwordHash, firstName || '', lastName || '', keepName],
    );
    const user = r.rows[0];
    if (!user) return null;
    // Phone, city and state are not written here. A blank completion form cannot erase the stored values.
    await client.query(
      `INSERT INTO audit_logs (user_id, tenant_id, action, entity_type, entity_id, new_values, ip_address)
       VALUES ($1::uuid, $2::uuid, $3, 'users', $1::uuid, $4::jsonb, $5)`,
      [
        user.id,
        user.tenant_id || null,
        AUDIT_COMPLETE,
        JSON.stringify({ summary: `College registration completed by ${user.email}`, email: user.email }),
        ipAddress ? String(ipAddress).slice(0, 45) : null,
      ],
    );
    return user;
  });
}
