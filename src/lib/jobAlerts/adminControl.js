/**
 * Super Admin control for Instant Job Alerts: campus modes, the platform-wide email switch (also the emergency
 * stop), owner-confirmed pilot recipients, and the list of opportunities the cutover rule skipped.
 *
 * Route handlers stay thin; everything testable lives here. Every change is audited by the route.
 * Responses never contain a full email address or a hash.
 */
import { query } from '@/lib/db';
import { mergePlatformSettings } from '@/lib/platformSettingsStore';
import { isZeptoConfigured } from '@/lib/zeptomail';
import { setCampusMode } from './activation';
import { jobAlertEmailRuntimeAllowed, readPlatformEmailSwitch, readTableReadiness } from './config';
import { JOB_ALERT_MODES, PLATFORM_EMAIL_SWITCH_KEY } from './limits';
import { MAX_PILOT_RECIPIENTS, hashLoginEmail, maskEmail, validatePilotAddress } from './pilot';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (status, error) => ({ ok: false, status, error });

/** Readiness booleans only. Never values. */
export async function readReadiness() {
  const tables = await readTableReadiness();
  return {
    migration133: tables.migration133,
    migration134: tables.migration134,
    providerConfigured: isZeptoConfigured(),
    runtimeEmailAllowed: jobAlertEmailRuntimeAllowed(),
  };
}

export async function getOverview() {
  const readiness = await readReadiness();
  const platformEmailEnabled = await readPlatformEmailSwitch();
  const installed = readiness.migration134;

  const tenants = await query(
    `SELECT t.id, t.name FROM tenants t WHERE COALESCE(t.is_active, true) = true AND t.type = 'college' ORDER BY t.name LIMIT 500`,
  );
  let settings = new Map();
  let events = new Map();
  let recentSkipped = [];
  let pilot = [];
  if (installed) {
    const s = await query(`SELECT tenant_id, mode, activated_at FROM job_alert_campus_settings`);
    settings = new Map(s.rows.map((r) => [String(r.tenant_id), r]));
    const e = await query(
      `SELECT tenant_id, status, COUNT(*)::int AS n FROM job_alert_events
       WHERE source = 'approval' AND created_at > NOW() - INTERVAL '30 days' GROUP BY tenant_id, status`,
    );
    for (const r of e.rows) {
      const k = String(r.tenant_id);
      events.set(k, { ...(events.get(k) || {}), [r.status]: r.n });
    }
    // Opportunities the cutover rule left out: the owner can see exactly what was omitted, and why.
    const sk = await query(
      `SELECT e.tenant_id, t.name AS campus, e.opportunity_kind AS kind, e.opportunity_id, e.counts->>'reason' AS reason, e.created_at,
              COALESCE(jp.title, d.title) AS title
       FROM job_alert_events e
       JOIN tenants t ON t.id = e.tenant_id
       LEFT JOIN job_postings jp ON e.opportunity_kind <> 'drive' AND jp.id = e.opportunity_id
       LEFT JOIN placement_drives d ON e.opportunity_kind = 'drive' AND d.id = e.opportunity_id
       WHERE e.status = 'skipped' AND e.source = 'approval'
       ORDER BY e.created_at DESC LIMIT 50`,
    );
    recentSkipped = sk.rows.map((r) => ({
      tenantId: String(r.tenant_id), campus: r.campus, kind: r.kind, opportunityId: String(r.opportunity_id),
      title: r.title || null, reason: r.reason || 'unknown', at: r.created_at,
    }));
    const p = await query(
      `SELECT p.user_id, u.email, u.first_name, u.last_name, t.name AS campus, p.pilot_confirmed_at, p.email_enabled, p.pilot_email_hash
       FROM job_alert_user_prefs p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN tenants t ON t.id = u.tenant_id
       WHERE p.pilot_confirmed_at IS NOT NULL ORDER BY p.pilot_confirmed_at`,
    );
    pilot = p.rows.map((r) => ({
      userId: String(r.user_id),
      name: `${r.first_name || ''} ${r.last_name || ''}`.trim(),
      maskedEmail: maskEmail(r.email),
      campus: r.campus || null,
      confirmedAt: r.pilot_confirmed_at,
      optedIn: r.email_enabled === true,
      addressStillMatches: r.pilot_email_hash === hashLoginEmail(r.email),
    }));
  }

  return {
    readiness,
    platformEmailEnabled,
    maxPilotRecipients: MAX_PILOT_RECIPIENTS,
    campuses: tenants.rows.map((t) => {
      const s = settings.get(String(t.id));
      return {
        tenantId: String(t.id), name: t.name,
        mode: s?.mode || 'off', activatedAt: s?.activated_at || null,
        events30d: events.get(String(t.id)) || {},
      };
    }),
    recentSkipped,
    pilot,
  };
}

/**
 * Apply one Super Admin action.
 * @param {{ action: string, [k: string]: unknown }} body
 * @param {{ id: string }} actor
 * @returns {Promise<{ ok: true, audit: { action: string, entityId: string | null, tenantId?: string | null, summary: string, extra?: object } } | { ok: false, status: number, error: string }>}
 */
export async function applyAction(body, actor) {
  const action = body?.action;
  const readiness = await readReadiness();

  if (action === 'set_mode') {
    const { tenantId, mode } = body;
    if (!UUID.test(String(tenantId || ''))) return fail(400, 'A valid campus is required.');
    if (!JOB_ALERT_MODES.includes(mode)) return fail(400, 'Choose Off, In-app only, or In-app and email.');
    if (mode !== 'off' && !readiness.migration134) return fail(409, 'Job alerts are not installed on this database yet (migration 134).');
    if (mode === 'in_app_and_email' && !readiness.migration133) return fail(409, 'Email alerts need the email capacity tables (migration 133) first.');
    const t = await query(`SELECT 1 FROM tenants WHERE id = $1::uuid AND COALESCE(is_active, true) = true`, [tenantId]);
    if (!t.rowCount) return fail(404, 'Campus not found.');
    if (!readiness.migration134) return { ok: true, audit: { action: 'JOB_ALERT_MODE', entityId: tenantId, tenantId, summary: 'No change: job alerts are not installed.' } };
    const r = await setCampusMode({ tenantId, mode, actorUserId: actor.id });
    return {
      ok: true,
      audit: {
        action: 'JOB_ALERT_MODE', entityId: tenantId, tenantId,
        summary: `Job alerts for this campus: ${r.previousMode} to ${mode}`,
        extra: { previousMode: r.previousMode, mode, baseline: r.baseline, armed: r.armed },
      },
    };
  }

  if (action === 'set_email_switch') {
    const enabled = body.enabled === true;
    if (enabled) {
      if (!readiness.migration133 || !readiness.migration134) return fail(409, 'The email capacity tables (migration 133) and the job alert tables (migration 134) must both be installed first.');
      if (!readiness.providerConfigured) return fail(409, 'The approved email provider is not configured on this server.');
    }
    await mergePlatformSettings({ [PLATFORM_EMAIL_SWITCH_KEY]: enabled });
    return { ok: true, audit: { action: 'JOB_ALERT_EMAIL_SWITCH', entityId: null, summary: `Job alert email ${enabled ? 'enabled' : 'disabled'} for the platform` } };
  }

  if (action === 'confirm_pilot') {
    if (!readiness.migration134) return fail(409, 'Job alerts are not installed on this database yet (migration 134).');
    const address = String(body.email || '').trim();
    const valid = validatePilotAddress(address);
    if (!valid.ok) return fail(400, valid.error);
    const u = await query(
      `SELECT u.id, u.email, u.role, u.is_active, sp.archived_at, COALESCE(sp.is_deleted, false) AS profile_deleted
       FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id
       WHERE LOWER(u.email) = LOWER($1) LIMIT 1`,
      [address],
    );
    const user = u.rows[0];
    if (!user || user.role !== 'student') return fail(404, 'No student or alumni account has that login email.');
    if (user.is_active !== true || user.archived_at || user.profile_deleted) return fail(409, 'That account is not active.');
    const existing = await query(`SELECT user_id FROM job_alert_user_prefs WHERE pilot_confirmed_at IS NOT NULL`);
    const already = existing.rows.some((r) => String(r.user_id) === String(user.id));
    if (!already && existing.rowCount >= MAX_PILOT_RECIPIENTS) {
      return fail(409, `The initial pilot is limited to ${MAX_PILOT_RECIPIENTS} owner-confirmed recipients. Remove one first.`);
    }
    await query(
      `INSERT INTO job_alert_user_prefs (user_id, pilot_confirmed_at, pilot_confirmed_by, pilot_email_hash, updated_at)
       VALUES ($1::uuid, NOW(), $2::uuid, $3, NOW())
       ON CONFLICT (user_id) DO UPDATE
         SET pilot_confirmed_at = NOW(), pilot_confirmed_by = EXCLUDED.pilot_confirmed_by,
             pilot_email_hash = EXCLUDED.pilot_email_hash, updated_at = NOW()`,
      [user.id, actor.id, hashLoginEmail(user.email)],
    );
    return { ok: true, audit: { action: 'JOB_ALERT_PILOT_ADD', entityId: String(user.id), summary: 'Confirmed a pilot recipient for job alert email' } };
  }

  if (action === 'remove_pilot') {
    if (!readiness.migration134) return fail(409, 'Job alerts are not installed on this database yet (migration 134).');
    if (!UUID.test(String(body.userId || ''))) return fail(400, 'A valid recipient is required.');
    const r = await query(
      `UPDATE job_alert_user_prefs
       SET pilot_confirmed_at = NULL, pilot_confirmed_by = NULL, pilot_email_hash = NULL, email_enabled = false, updated_at = NOW()
       WHERE user_id = $1::uuid AND pilot_confirmed_at IS NOT NULL RETURNING user_id`,
      [body.userId],
    );
    if (!r.rowCount) return fail(404, 'That recipient is not in the pilot.');
    return { ok: true, audit: { action: 'JOB_ALERT_PILOT_REMOVE', entityId: String(body.userId), summary: 'Removed a pilot recipient from job alert email' } };
  }

  return fail(400, 'Unknown action.');
}
