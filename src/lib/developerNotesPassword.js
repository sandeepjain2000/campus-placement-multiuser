/**
 * Developer Notes / data-entry unlock password. Server only.
 *
 * The password is never stored in source. It is read only from env DEVELOPER_NOTES_PASSWORD:
 * `.env.local` for local runs (loaded by Next.js), and the project env on Vercel and AWS.
 * If it is not set, the gate stays locked: every password is refused.
 */

/**
 * @param {{ env?: Record<string, string | undefined> }} [options]
 * @returns {string} the configured password, or '' when none is configured
 */
export function resolveDevNotesPassword(options = {}) {
  const env = options.env ?? process.env;
  const value = env.DEVELOPER_NOTES_PASSWORD;
  return typeof value === 'string' ? value : '';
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
