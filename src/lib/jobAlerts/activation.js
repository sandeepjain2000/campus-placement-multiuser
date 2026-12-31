/**
 * Changing a campus mode. One transaction, every statement on the transaction client (single-connection pools).
 *
 * Off to On (or first activation):
 *   1. make sure the settings row exists, then lock it (concurrent activations serialise on that row lock);
 *   2. drop stale `armed` events and snapshot the campus:
 *        approved postings and drives          -> `baseline` (never alert)
 *        pending or rejected postings, requested drives -> `armed` (eligible when approved later)
 *   3. only then set activated_at = clock_timestamp(), so an approval that committed before it, whether or not
 *      the snapshot saw it, has approved_at earlier than activated_at and is ignored by the cutover rule.
 * Changing between In-app only and In-app and email changes only the mode. Turning a campus Off changes only the
 * mode, so opportunities approved while Off have no event and are baselined by the next Off to On.
 */
import { transaction } from '@/lib/db';
import { JOB_ALERT_MODES } from './limits';

const JOB_KIND_SQL = `CASE jp.job_type
    WHEN 'internship' THEN 'internship'
    WHEN 'short_project' THEN 'project'
    WHEN 'hackathon' THEN 'hackathon'
    WHEN 'full_time' THEN 'alumni_job'
    WHEN 'contract' THEN 'alumni_job'
  END`;

/**
 * @param {{ tenantId: string, mode: 'off'|'in_app'|'in_app_and_email', actorUserId?: string | null }} p
 * @param {{ beforeSnapshot?: () => Promise<void>, afterSnapshot?: () => Promise<void> }} [hooks]
 *        Test seams for deterministic race tests. Production callers pass nothing.
 */
export async function setCampusMode({ tenantId, mode, actorUserId = null }, hooks = {}) {
  if (!JOB_ALERT_MODES.includes(mode)) throw new Error('Invalid job alert mode');
  return transaction(async (client) => {
    await client.query(
      `INSERT INTO job_alert_campus_settings (tenant_id, mode) VALUES ($1::uuid, 'off') ON CONFLICT (tenant_id) DO NOTHING`,
      [tenantId],
    );
    const prev = (await client.query(
      `SELECT mode, activated_at FROM job_alert_campus_settings WHERE tenant_id = $1::uuid FOR UPDATE`,
      [tenantId],
    )).rows[0];
    const wasOff = prev.mode === 'off';
    const result = { previousMode: prev.mode, mode, baseline: 0, armed: 0 };

    if (mode !== 'off' && wasOff) {
      await client.query(`DELETE FROM job_alert_events WHERE tenant_id = $1::uuid AND status = 'armed'`, [tenantId]);
      if (hooks.beforeSnapshot) await hooks.beforeSnapshot();
      const snap = await client.query(
        `INSERT INTO job_alert_events (tenant_id, opportunity_kind, opportunity_id, source, status)
         SELECT jpv.tenant_id, ${JOB_KIND_SQL}, jp.id, 'activation',
                CASE jpv.college_status WHEN 'approved' THEN 'baseline' ELSE 'armed' END
         FROM job_posting_visibility jpv
         JOIN job_postings jp ON jp.id = jpv.job_id
         WHERE jpv.tenant_id = $1::uuid
           AND jpv.college_status IN ('approved', 'pending', 'rejected')
           AND jp.job_type IN ('internship', 'short_project', 'hackathon', 'full_time', 'contract')
         UNION ALL
         SELECT d.tenant_id, 'drive', d.id, 'activation',
                CASE WHEN d.status IN ('approved', 'scheduled') THEN 'baseline' ELSE 'armed' END
         FROM placement_drives d
         WHERE d.tenant_id = $1::uuid AND d.status IN ('approved', 'scheduled', 'requested')
         ON CONFLICT (tenant_id, opportunity_kind, opportunity_id) DO NOTHING
         RETURNING status`,
        [tenantId],
      );
      result.baseline = snap.rows.filter((r) => r.status === 'baseline').length;
      result.armed = snap.rows.filter((r) => r.status === 'armed').length;
      if (hooks.afterSnapshot) await hooks.afterSnapshot();
      await client.query(
        `UPDATE job_alert_campus_settings
         SET mode = $2, activated_at = clock_timestamp(), updated_by = $3, updated_at = NOW()
         WHERE tenant_id = $1::uuid`,
        [tenantId, mode, actorUserId],
      );
    } else {
      await client.query(
        `UPDATE job_alert_campus_settings SET mode = $2, updated_by = $3, updated_at = NOW() WHERE tenant_id = $1::uuid`,
        [tenantId, mode, actorUserId],
      );
    }
    return result;
  });
}
