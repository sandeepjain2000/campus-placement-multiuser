/**
 * Rebuilds the isolated local TEMPLATE database `ph_isolated_ja_template` from db/schema.sql and every
 * migration (134 included). Each job-alert test suite clones its own throwaway database from it, so the
 * existing suites that own `ph_isolated_test` (they drop and rebuild it) cannot collide with these tests.
 * No seed data and no demo accounts are loaded.
 *
 * Refuses to run unless PH_ISOLATED_TEST_DATABASE_URL points at localhost, database ph_isolated_test.
 * Never reads env files. Never touches any other database.
 *
 *   $env:PH_ISOLATED_TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:54329/ph_isolated_test'
 *   node qa/jobAlerts/setup-isolated-db.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const raw = process.env.PH_ISOLATED_TEST_DATABASE_URL || '';
let url;
try {
  url = new URL(raw);
} catch {
  console.error('PH_ISOLATED_TEST_DATABASE_URL is not set to a valid URL.');
  process.exit(2);
}
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.pathname !== '/ph_isolated_test') {
  console.error('Refusing to run: the URL must be localhost and database ph_isolated_test.');
  process.exit(2);
}

const root = process.cwd();
const admin = new pg.Client({
  host: url.hostname,
  port: Number(url.port) || 5432,
  user: decodeURIComponent(url.username) || 'postgres',
  password: decodeURIComponent(url.password) || undefined,
  database: 'postgres',
});
await admin.connect();
await admin.query('DROP DATABASE IF EXISTS ph_isolated_ja_template WITH (FORCE)');
await admin.query('CREATE DATABASE ph_isolated_ja_template');
await admin.end();

const db = new pg.Client({
  host: url.hostname,
  port: Number(url.port) || 5432,
  user: decodeURIComponent(url.username) || 'postgres',
  password: decodeURIComponent(url.password) || undefined,
  database: 'ph_isolated_ja_template',
});
await db.connect();

const failures = [];
async function run(label, sql) {
  try {
    await db.query('BEGIN');
    await db.query(sql);
    await db.query('COMMIT');
    return true;
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    failures.push(`${label}: ${e.message.split('\n')[0]}`);
    return false;
  }
}

/** Splits SQL into statements, respecting quotes, dollar quoting and comments. */
function splitSql(sql) {
  const out = [];
  let cur = '';
  let i = 0;
  let dollar = null;
  let inStr = false;
  while (i < sql.length) {
    const ch = sql[i];
    const two = sql.slice(i, i + 2);
    if (!inStr && !dollar && two === '--') {
      const nl = sql.indexOf('\n', i);
      const end = nl === -1 ? sql.length : nl;
      cur += sql.slice(i, end);
      i = end;
      continue;
    }
    if (!dollar && ch === "'") {
      inStr = !inStr;
      cur += ch;
      i += 1;
      continue;
    }
    if (!inStr && ch === '$') {
      const m = /^\$[A-Za-z0-9_]*\$/.exec(sql.slice(i));
      if (m) {
        if (!dollar) dollar = m[0];
        else if (dollar === m[0]) dollar = null;
        cur += m[0];
        i += m[0].length;
        continue;
      }
    }
    if (!inStr && !dollar && ch === ';') {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      i += 1;
      continue;
    }
    cur += ch;
    i += 1;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

await db.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
await db.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
{
  // schema.sql has a forward reference (an FK to offers before it exists), so run it statement by statement
  // and retry what failed, as a tolerant psql run would.
  let pending = splitSql(fs.readFileSync(path.join(root, 'db/schema.sql'), 'utf8'));
  for (let pass = 0; pass < 3 && pending.length; pass += 1) {
    const failed = [];
    for (const stmt of pending) {
      try {
        await db.query(stmt);
      } catch (e) {
        failed.push({ stmt, msg: e.message.split('\n')[0] });
      }
    }
    pending = failed.map((f) => f.stmt);
    if (pass === 2) for (const f of failed) failures.push(`schema.sql: ${f.msg} :: ${f.stmt.slice(0, 70).replace(/\s+/g, ' ')}`);
  }
}

const dir = path.join(root, 'db/migrations');
const files = [
  ...fs.readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).map((f) => path.join(dir, f)),
  ...(fs.existsSync(path.join(dir, 'post-deploy'))
    ? fs.readdirSync(path.join(dir, 'post-deploy')).filter((f) => /^\d+_.*\.sql$/.test(f)).map((f) => path.join(dir, 'post-deploy', f))
    : []),
].sort((a, b) => {
  const na = parseInt(path.basename(a), 10);
  const nb = parseInt(path.basename(b), 10);
  return na - nb || path.basename(a).localeCompare(path.basename(b));
});

// 134 is included. Tests that need the tables absent drop them inside their own cloned database.
let applied = 0;
for (const f of files) {
  if (await run(path.relative(root, f), fs.readFileSync(f, 'utf8'))) applied += 1;
}

const tables = (await db.query(`SELECT COUNT(*)::int n FROM information_schema.tables WHERE table_schema='public'`)).rows[0].n;
await db.end();
console.log(`applied ${applied} of ${files.length} migration files; ${tables} tables`);
if (failures.length) {
  console.log('files that did not apply (review, then ignore if unrelated to job alerts):');
  for (const f of failures) console.log(' - ' + f);
}

