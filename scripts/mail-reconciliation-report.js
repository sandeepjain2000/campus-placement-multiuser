/**
 * Read-only report on important emails missed before the retry queue existed.
 * Usage: node scripts/mail-reconciliation-report.js [--json]
 * Runs inside a READ ONLY transaction and sends nothing.
 */
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { buildReconciliationReport } = require('../src/lib/mailQueue/reconcile');

function readEnv() {
  const env = {};
  for (const f of ['.env', '.env.local']) {
    const p = path.join(process.cwd(), f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
      if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  return env;
}

function demoCheck() {
  const src = fs.readFileSync(path.join(__dirname, '../src/lib/demoMailSafe.js'), 'utf8');
  const listed = new Set([...src.matchAll(/^\s*'([^']+)',/gm)].map((m) => m[1].toLowerCase()));
  return (email) => listed.has(email) || listed.has(email.split('@')[1] || '');
}

async function main() {
  const env = { ...readEnv(), ...process.env };
  const url = env.DATABASE_URL || env.SUPABASE_DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const local = /@(127\.0\.0\.1|localhost)[:/]/.test(url);
  const client = new Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const r = await buildReconciliationReport((s, p) => client.query(s, p), { isDemo: demoCheck() });
    await client.query('ROLLBACK');
    if (process.argv.includes('--json')) return console.log(JSON.stringify(r, null, 2));
    console.log(`Missed important emails: ${r.items.length} (${r.missedAttempts} attempts)`);
    console.table(r.byType.map(({ context, ...row }) => row));
    for (const i of r.items) {
      console.log(`[${i.verdictLabel}] ${i.type} | ${i.recipient} | ${i.lastMissedAt} | ${i.reason}${i.action !== 'None' ? ` -> ${i.action}` : ''}`);
    }
  } finally {
    await client.end();
  }
}

main().catch((e) => { console.error('Failed:', e.message); process.exit(1); });
