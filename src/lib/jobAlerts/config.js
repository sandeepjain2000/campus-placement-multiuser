/**
 * Job-alert state and environment rules.
 *
 * Three outcomes when reading a campus setting, so a failed read is never mistaken for "Off":
 *   installed      the tables exist; mode and activatedAt are known (a missing row is a confirmed Off)
 *   not_installed  the tables are confirmed absent
 *   error          the read failed; callers must do nothing (no legacy broadcast, no alert, no email)
 */
import { query } from '@/lib/db';
import { PLATFORM_EMAIL_SWITCH_KEY } from './limits';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function hostOf(value) {
  try {
    return new URL(String(value || '')).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function dbNameOf(value) {
  try {
    return new URL(String(value || '')).pathname.replace(/^\//, '');
  } catch {
    return '';
  }
}

/**
 * Whether job-alert EMAIL may run in this process (in-app alerts are not restricted by this).
 * Local and Vercel share one database, so the runtime decides, not only the data.
 * - Vercel production only.
 * - Isolated test exception: needs the flag AND a local provider sink AND the isolated local database.
 */
export function jobAlertEmailRuntimeAllowed(env = process.env) {
  if (env.VERCEL_ENV === 'production') return true;
  return (
    env.JOB_ALERT_EMAIL_ISOLATED_TEST === '1'
    && LOCAL_HOSTS.has(hostOf(env.ZEPTOMAIL_API_URL))
    && LOCAL_HOSTS.has(hostOf(env.DATABASE_URL))
    && /^ph_isolated_[a-z0-9_]+$/.test(dbNameOf(env.DATABASE_URL))
  );
}

/**
 * Read one campus setting. Never throws.
 * @param {string} tenantId
 * @param {(text: string, params?: unknown[]) => Promise<{rows: any[]}>} [q] defaults to the shared pool
 * @returns {Promise<{kind:'installed', mode:string, activatedAt: Date|null} | {kind:'not_installed'} | {kind:'error'}>}
 */
export async function readJobAlertState(tenantId, q = query) {
  try {
    const t = await q(`SELECT to_regclass('public.job_alert_campus_settings') IS NOT NULL AS ok`);
    if (t.rows[0]?.ok !== true) return { kind: 'not_installed' };
    const r = await q(
      `SELECT mode, activated_at FROM job_alert_campus_settings WHERE tenant_id = $1::uuid`,
      [tenantId],
    );
    if (!r.rows[0]) return { kind: 'installed', mode: 'off', activatedAt: null };
    return { kind: 'installed', mode: r.rows[0].mode, activatedAt: r.rows[0].activated_at };
  } catch (e) {
    console.error('[job-alerts] state read failed:', e.message);
    return { kind: 'error' };
  }
}

/** True only when the platform email switch is exactly "true". Absent or unreadable means disabled. */
export async function readPlatformEmailSwitch(q = query) {
  try {
    const r = await q(`SELECT settings->>'${PLATFORM_EMAIL_SWITCH_KEY}' AS v FROM platform_settings WHERE id = 1`);
    return r.rows[0]?.v === 'true';
  } catch {
    return false;
  }
}

/**
 * Readiness for the Super Admin screen and for the email guard. Booleans only, never values.
 * @returns {Promise<{ migration133: boolean, migration134: boolean }>}
 */
export async function readTableReadiness(q = query) {
  try {
    const r = await q(
      `SELECT to_regclass('public.mail_send_slots') IS NOT NULL AS m133,
              to_regclass('public.job_alert_email_attempts') IS NOT NULL
                AND to_regclass('public.job_alert_campus_settings') IS NOT NULL
                AND to_regclass('public.job_alert_events') IS NOT NULL
                AND to_regclass('public.job_alert_deliveries') IS NOT NULL
                AND to_regclass('public.job_alert_user_prefs') IS NOT NULL AS m134`,
    );
    return { migration133: r.rows[0]?.m133 === true, migration134: r.rows[0]?.m134 === true };
  } catch {
    return { migration133: false, migration134: false };
  }
}
