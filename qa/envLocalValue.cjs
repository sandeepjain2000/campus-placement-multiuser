/**
 * One place for QA runners (which run outside Next.js) to read a secret.
 * Read, in order, from:
 *   1. the process environment, or
 *   2. the same key in the app's gitignored `.env.local` (the single local secrets file).
 * Values are never stored in source and never printed.
 */
const fs = require('node:fs');
const path = require('node:path');

const ENV_LOCAL = path.join(__dirname, '..', '.env.local');

/** @param {string} key @returns {string} the value, or '' when not set */
function readFromEnvLocal(key) {
  let raw = '';
  try {
    raw = fs.readFileSync(ENV_LOCAL, 'utf8');
  } catch {
    return '';
  }
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (m && m[1] === key) return m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return '';
}

/** @param {string} key @returns {string} env value, else the `.env.local` value, else '' */
function envOrEnvLocal(key) {
  return String(process.env[key] || '').trim() || readFromEnvLocal(key);
}

module.exports = { envOrEnvLocal, ENV_LOCAL };
