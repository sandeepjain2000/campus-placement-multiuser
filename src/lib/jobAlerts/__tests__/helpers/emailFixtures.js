/** Shared setup for the email job and mailer suites: one activated campus, events, and pilot recipients. */
const { randomUUID } = require('crypto');

function makeEmailFixtures(f, direct) {
  const out = {
    tenant: null,
    async init() {
      out.tenant = await f.tenant();
      await f.employer({ tenantId: out.tenant });
      await f.setPlatformEmailSwitch(true);
      await f.setMode(out.tenant, 'in_app_and_email');
      return out.tenant;
    },
    async reset() {
      await direct.query(`DELETE FROM job_alert_email_attempts`);
      await direct.query(`DELETE FROM mail_send_slots`);
      await direct.query(`DELETE FROM mail_delivery_logs`);
      await direct.query(`UPDATE job_alert_events SET email_job_started_at = NULL`);
      await f.setPlatformEmailSwitch(true);
      await direct.query(`UPDATE job_alert_campus_settings SET mode = 'in_app_and_email' WHERE tenant_id = $1`, [out.tenant]);
      await direct.query(`UPDATE platform_settings SET settings = settings - 'testEnvironment' WHERE id = 1`);
      try { require('@/lib/platformSettings').invalidatePlatformSettingsCache(); } catch { /* not loaded */ }
    },
    async event() {
      return (await direct.query(
        `INSERT INTO job_alert_events (tenant_id, opportunity_kind, opportunity_id, source, status)
         VALUES ($1, 'internship', $2, 'approval', 'done') RETURNING id`,
        [out.tenant, randomUUID()],
      )).rows[0].id;
    },
    async pilots(n) {
      const list = [];
      for (let i = 0; i < n; i += 1) {
        const s = await f.student({ tenantId: out.tenant });
        await f.pilot(s.userId);
        list.push(s);
      }
      return list;
    },
    attempts: async () => (await direct.query(`SELECT user_id, outcome, reason FROM job_alert_email_attempts ORDER BY claimed_at`)).rows,
    slots: async () => (await direct.query(`SELECT state FROM mail_send_slots`)).rows,
    logs: async () => (await direct.query(`SELECT status, skip_reason, context FROM mail_delivery_logs ORDER BY created_at`)).rows,
  };
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = { makeEmailFixtures, sleep };
