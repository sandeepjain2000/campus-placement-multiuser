import fs from 'node:fs';
import path from 'node:path';

/**
 * Developer Notes / data-entry unlock password. Server only.
 *
 * The password is never stored in source. It is read, in order, from:
 *   1. env DEVELOPER_NOTES_PASSWORD (set on Vercel and AWS), or
 *   2. the local, gitignored file `.local/dev-notes-password.txt` at the app root (local runs and QA).
 * If neither is set, the gate stays locked: every password is refused.
 */
export const DEV_NOTES_PASSWORD_FILE = '.local/dev-notes-password.txt';

/**
 * @param {{ env?: Record<string, string | undefined>, cwd?: string, readFile?: (p: string, enc: string) => string }} [options]
 * @returns {string} the configured password, or '' when none is configured
 */
export function resolveDevNotesPassword(options = {}) {
  const env = options.env ?? process.env;
  const fromEnv = env.DEVELOPER_NOTES_PASSWORD;
  if (typeof fromEnv === 'string' && fromEnv.length > 0) return fromEnv;

  const readFile = options.readFile ?? fs.readFileSync;
  const file = path.join(options.cwd ?? process.cwd(), DEV_NOTES_PASSWORD_FILE);
  try {
    // First line only, without the line break an editor adds.
    return String(readFile(file, 'utf8')).split(/\r?\n/)[0];
  } catch {
    return '';
  }
}

/**
 * Verify the Developer Notes / data-entry gate password (plain string compare).
 * @param {string} password
 * @param {Parameters<typeof resolveDevNotesPassword>[0]} [options]
 */
export function verifyDevNotesPassword(password, options) {
  const candidate = String(password || '');
  if (!candidate) return false;
  const expected = resolveDevNotesPassword(options);
  if (!expected) return false;
  return candidate === expected;
}
