/** Read-only helper: lists required (NOT NULL, no default) columns and check constraints for given tables in the template DB. */
import pg from 'pg';

const url = new URL(process.env.PH_ISOLATED_TEST_DATABASE_URL || 'x://');
if (!['127.0.0.1', 'localhost'].includes(url.hostname)) {
  console.error('Refusing: not a local database.');
  process.exit(2);
}
const c = new pg.Client({ host: url.hostname, port: Number(url.port) || 5432, user: decodeURIComponent(url.username) || 'postgres', database: 'ph_isolated_ja_template' });
await c.connect();
for (const t of process.argv.slice(2)) {
  const cols = await c.query(
    `SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`,
    [t],
  );
  console.log(`\n== ${t}`);
  console.log('required:', cols.rows.filter((r) => r.is_nullable === 'NO' && r.column_default == null).map((r) => `${r.column_name}:${r.data_type}`).join(', '));
  console.log('all:', cols.rows.map((r) => r.column_name).join(', '));
  const ck = await c.query(
    `SELECT pg_get_constraintdef(oid) d FROM pg_constraint WHERE conrelid = $1::regclass AND contype = 'c'`,
    [`public.${t}`],
  );
  for (const r of ck.rows) console.log('check:', r.d.slice(0, 200));
}
await c.end();
