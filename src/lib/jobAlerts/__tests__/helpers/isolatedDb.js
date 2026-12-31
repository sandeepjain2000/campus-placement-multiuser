/**
 * Per-suite throwaway database cloned from the full-schema template `ph_isolated_ja_template`
 * (built by `node qa/jobAlerts/setup-isolated-db.mjs`). Runs only when PH_ISOLATED_TEST_DATABASE_URL points at
 * localhost, database ph_isolated_test (the same convention as the other isolated suites). That database itself is
 * never touched here, because other suites drop and rebuild it.
 */
const { Client } = require('pg');

const RAW = process.env.PH_ISOLATED_TEST_DATABASE_URL || '';
let base = null;
try {
  const u = new URL(RAW);
  if (['127.0.0.1', 'localhost'].includes(u.hostname) && u.pathname === '/ph_isolated_test') base = u;
} catch {
  /* disabled */
}

const ENABLED = Boolean(base);
const TEMPLATE = 'ph_isolated_ja_template';

function cfg(database) {
  return {
    host: base.hostname,
    port: Number(base.port) || 5432,
    user: decodeURIComponent(base.username) || 'postgres',
    password: base.password ? decodeURIComponent(base.password) : undefined,
    database,
  };
}

function urlFor(name) {
  const user = encodeURIComponent(decodeURIComponent(base.username) || 'postgres');
  return `postgresql://${user}@${base.hostname}:${base.port || 5432}/${name}`;
}

async function createSuiteDb() {
  const name = `ph_isolated_ja_${process.pid}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const admin = new Client(cfg('postgres'));
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE}`);
  } finally {
    await admin.end();
  }
  return { name, url: urlFor(name) };
}

async function dropSuiteDb(name) {
  if (!name || !/^ph_isolated_ja_[a-z0-9_]+$/.test(name)) return;
  const admin = new Client(cfg('postgres'));
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  } finally {
    await admin.end();
  }
}

/** A direct connection for fixtures and assertions (separate from the app's pool). */
async function openDirect(name) {
  const c = new Client(cfg(name));
  await c.connect();
  return c;
}

module.exports = { ENABLED, createSuiteDb, dropSuiteDb, openDirect, urlFor, TEMPLATE };
