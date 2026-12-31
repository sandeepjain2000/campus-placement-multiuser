/**
 * Applies one migration file to the ISOLATED database only (twice, to prove it is re-runnable).
 * Refuses unless PH_ISOLATED_TEST_DATABASE_URL is localhost / ph_isolated_test.
 *
 *   node qa/jobAlerts/apply-migration-isolated.mjs db/migrations/134_instant_job_alerts.sql
 */
import fs from 'node:fs';
import pg from 'pg';

const raw = process.env.PH_ISOLATED_TEST_DATABASE_URL || '';
let u;
try {
  u = new URL(raw);
} catch {
  console.error('PH_ISOLATED_TEST_DATABASE_URL is not set.');
  process.exit(2);
}
if (!['127.0.0.1', 'localhost'].includes(u.hostname) || u.pathname !== '/ph_isolated_test') {
  console.error('Refusing: not the isolated database.');
  process.exit(2);
}
const file = process.argv[2];
if (!file) {
  console.error('Usage: node qa/jobAlerts/apply-migration-isolated.mjs <file.sql>');
  process.exit(2);
}
const sql = fs.readFileSync(file, 'utf8');
const c = new pg.Client({ connectionString: raw });
await c.connect();
await c.query(sql);
await c.query(sql);
const t = await c.query("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'job_alert_%' ORDER BY 1");
console.log(`applied twice: ${file}`);
console.log('job_alert tables:', t.rows.map((r) => r.table_name).join(', ') || '(none)');
await c.end();
