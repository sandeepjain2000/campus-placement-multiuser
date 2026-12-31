/**
 * Accepts only a same-site absolute path (for example `/dashboard/student/drives`). Used before navigating to a
 * link stored on a notification, by both the Alerts inbox and the notification bell.
 *
 * Rejects: other origins, protocol-relative `//host`, any scheme, backslashes, control characters and whitespace,
 * dot segments, encoded dots, slashes or backslashes in the path, empty values, and anything over 255 characters
 * (the `notifications.link` column size).
 *
 * @param {unknown} value
 * @returns {string | null} the path to navigate to, or null when it must be ignored
 */
export function safeInternalPath(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v || v.length > 255) return null;
  if (v[0] !== '/' || v[1] === '/') return null;
  if (/[\\\u0000-\u001f\u007f\s]/.test(v)) return null;
  const pathOnly = v.split(/[?#]/)[0];
  if (pathOnly.split('/').some((seg) => seg === '.' || seg === '..')) return null;
  if (/%2e|%2f|%5c|%00/i.test(pathOnly)) return null;
  try {
    const u = new URL(v, 'https://placementhub.invalid');
    if (u.origin !== 'https://placementhub.invalid') return null;
  } catch {
    return null;
  }
  return v;
}
