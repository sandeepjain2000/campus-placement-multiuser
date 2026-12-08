/**
 * Sign-in throttle (security report: "Implement login rate limiting").
 *
 * Counts FAILED sign-ins only (unknown account or wrong password) in a rolling window:
 *   - per email: 10 failures in 15 minutes → that email is paused (stops guessing one account)
 *   - per IP:    50 failures in 15 minutes → that address is paused (stops spraying many accounts)
 * While paused, every attempt is refused (even a correct password), otherwise guessing could
 * simply continue. A correct password before the limit clears that email's counter.
 * Captcha mistakes, unverified email and pending-approval accounts are not counted.
 *
 * Storage is in memory. On AWS PlacementHub runs as one PM2 fork process, so this is complete
 * there. On Vercel each warm instance keeps its own count (weaker, still a brake). No DB table,
 * so no schema change is needed.
 */

export const LOGIN_FAIL_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILED_LOGINS_PER_EMAIL = 10;
export const MAX_FAILED_LOGINS_PER_IP = 50;
const MAX_TRACKED_KEYS = 20000;

const LOCKED_MESSAGE =
  'Too many failed sign-in attempts. Wait 15 minutes and try again, or use Forgot Password.';
export { LOCKED_MESSAGE as LOGIN_THROTTLED_MESSAGE };

/** key → array of failure timestamps (ms), oldest first */
const failures = new Map();

function prune(list, now) {
  const cutoff = now - LOGIN_FAIL_WINDOW_MS;
  let i = 0;
  while (i < list.length && list[i] <= cutoff) i += 1;
  return i ? list.slice(i) : list;
}

function recent(key, now) {
  const list = failures.get(key);
  if (!list) return [];
  const kept = prune(list, now);
  if (kept.length === 0) failures.delete(key);
  else if (kept !== list) failures.set(key, kept);
  return kept;
}

/** Keep memory bounded: drop expired keys, then the oldest keys if still too many. */
function enforceCap(now) {
  if (failures.size <= MAX_TRACKED_KEYS) return;
  for (const key of failures.keys()) recent(key, now);
  while (failures.size > MAX_TRACKED_KEYS) {
    failures.delete(failures.keys().next().value);
  }
}

const emailKey = (email) => `e:${String(email || '').trim().toLowerCase()}`;
const ipKey = (ip) => `i:${String(ip || '').trim().toLowerCase()}`;

/**
 * Client IP. nginx on AWS sets X-Real-IP to the real peer address (a client cannot override it).
 * X-Forwarded-For is a fallback; its LAST entry is the one added by our proxy, the first entry
 * can be typed by the client, so it is not trusted.
 * @param {Headers | Record<string, string | string[] | undefined> | undefined} headers
 */
export function clientIpFromHeaders(headers) {
  if (!headers) return null;
  const get = (name) => {
    if (typeof headers.get === 'function') return headers.get(name);
    const v = headers[name] ?? headers[name.toLowerCase()];
    return Array.isArray(v) ? v[v.length - 1] : v;
  };
  const real = String(get('x-real-ip') || '').trim();
  if (real) return real.slice(0, 45);
  const xff = String(get('x-forwarded-for') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return xff.length ? xff[xff.length - 1].slice(0, 45) : null;
}

/**
 * @returns {boolean} true when this email or IP must wait before trying again
 */
export function isLoginThrottled({ email, ip }, now = Date.now()) {
  if (email && recent(emailKey(email), now).length >= MAX_FAILED_LOGINS_PER_EMAIL) return true;
  if (ip && recent(ipKey(ip), now).length >= MAX_FAILED_LOGINS_PER_IP) return true;
  return false;
}

/** Record one failed sign-in (unknown account or wrong password). */
export function recordLoginFailure({ email, ip }, now = Date.now()) {
  for (const key of [email ? emailKey(email) : null, ip ? ipKey(ip) : null]) {
    if (!key) continue;
    const list = recent(key, now);
    list.push(now);
    failures.delete(key); // re-insert so Map order tracks most-recent activity for the cap
    failures.set(key, list.length > 100 ? list.slice(-100) : list);
  }
  enforceCap(now);
}

/** Correct password: forget this email's failures (the IP counter is left as is). */
export function clearLoginFailures({ email }) {
  if (email) failures.delete(emailKey(email));
}

/** Tests only. */
export function __resetLoginThrottleForTests() {
  failures.clear();
}
