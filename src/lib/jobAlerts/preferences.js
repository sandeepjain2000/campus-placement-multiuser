/**
 * A pilot user's own email switch. Only a student or alumnus whose login address a Super Admin confirmed can see or
 * change it, and only for their own account. Other users see nothing and are promised nothing.
 */
import { query } from '@/lib/db';
import { readTableReadiness } from './config';
import { hashLoginEmail, maskEmail } from './pilot';

/**
 * @returns {Promise<{ pilotEligible: false } | { pilotEligible: true, emailEnabled: boolean, maskedAddress: string, communicationDiffers: boolean }>}
 */
export async function getUserPreferenceState(userId) {
  const ready = await readTableReadiness();
  if (!ready.migration134) return { pilotEligible: false };
  const r = await query(
    `SELECT u.email, u.communication_email, u.role, u.is_active, p.email_enabled, p.pilot_confirmed_at, p.pilot_email_hash
     FROM users u LEFT JOIN job_alert_user_prefs p ON p.user_id = u.id
     WHERE u.id = $1::uuid`,
    [userId],
  );
  const u = r.rows[0];
  if (!u || u.role !== 'student' || u.is_active !== true) return { pilotEligible: false };
  if (!u.pilot_confirmed_at || u.pilot_email_hash !== hashLoginEmail(u.email)) return { pilotEligible: false };
  const comm = String(u.communication_email || '').trim();
  return {
    pilotEligible: true,
    emailEnabled: u.email_enabled === true,
    maskedAddress: maskEmail(u.email),
    communicationDiffers: Boolean(comm) && comm.toLowerCase() !== String(u.email).trim().toLowerCase(),
  };
}

/** @returns {Promise<{ ok: true, emailEnabled: boolean } | { ok: false, status: number, error: string }>} */
export async function setUserEmailPreference(userId, enabled) {
  if (typeof enabled !== 'boolean') return { ok: false, status: 400, error: 'enabled must be true or false.' };
  const state = await getUserPreferenceState(userId);
  if (!state.pilotEligible) return { ok: false, status: 403, error: 'Email alerts are not available for this account.' };
  await query(
    `INSERT INTO job_alert_user_prefs (user_id, email_enabled, updated_at) VALUES ($1::uuid, $2, NOW())
     ON CONFLICT (user_id) DO UPDATE SET email_enabled = EXCLUDED.email_enabled, updated_at = NOW()`,
    [userId, enabled],
  );
  return { ok: true, emailEnabled: enabled };
}
