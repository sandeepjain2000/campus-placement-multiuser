/**
 * Symbolic date presets resolved in the VIEWER's local time. The AI model never sees today's
 * date; it returns presets and this module resolves them.
 *
 * Deadline semantics match `evaluateApplicationDeadlineEligibility`: a deadline stays open
 * through 23:59:59.999 of its own local day.
 *
 * Window = { preset?: string, from?: 'YYYY-MM-DD', to?: 'YYYY-MM-DD' }.
 */

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const DATE_PRESETS_FIXED = [
  'today',
  'tomorrow',
  'this_week',
  'next_7_days',
  'next_14_days',
  'next_30_days',
  'this_month',
  'next_month',
];

export function startOfLocalDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function endOfLocalDay(d) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/** Real calendar date check for YYYY-MM-DD. Returns a local Date at 00:00 or null. */
export function parseYmd(value) {
  const m = YMD_RE.exec(String(value ?? ''));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date;
}

/** Is this a preset string the schema accepts? */
export function isValidDatePreset(preset) {
  const p = String(preset ?? '');
  if (DATE_PRESETS_FIXED.includes(p)) return true;
  let m = /^within_days:(\d{1,3})$/.exec(p);
  if (m) return Number(m[1]) >= 1 && Number(m[1]) <= 365;
  m = /^month:(\d{1,2})$/.exec(p);
  if (m) return Number(m[1]) >= 1 && Number(m[1]) <= 12;
  return false;
}

/**
 * Normalize an untrusted window value into { preset } | { from, to } or null.
 * A string is treated as a preset.
 */
export function normalizeWindow(value) {
  if (value == null) return null;
  const src = typeof value === 'string' ? { preset: value } : value;
  if (typeof src !== 'object' || Array.isArray(src)) return null;
  if (src.preset != null) {
    return isValidDatePreset(src.preset) ? { preset: String(src.preset) } : null;
  }
  const from = src.from != null ? parseYmd(src.from) : null;
  const to = src.to != null ? parseYmd(src.to) : null;
  if (src.from != null && !from) return null;
  if (src.to != null && !to) return null;
  if (!from && !to) return null;
  if (from && to && from.getTime() > to.getTime()) return null;
  return { ...(from ? { from: String(src.from) } : {}), ...(to ? { to: String(src.to) } : {}) };
}

/**
 * Resolve a window to inclusive local-time bounds. Open ends are null.
 * Week = Monday to Sunday (India). month:N = the next occurrence of that month, counting the
 * current month as "now".
 * @returns {{ start: Date | null, end: Date | null } | null}
 */
export function resolveWindow(window, now = new Date()) {
  const w = normalizeWindow(window);
  if (!w) return null;
  const today = startOfLocalDay(now);

  if (w.preset) {
    const p = w.preset;
    if (p === 'today') return { start: today, end: endOfLocalDay(today) };
    if (p === 'tomorrow') {
      const t = addDays(today, 1);
      return { start: t, end: endOfLocalDay(t) };
    }
    if (p === 'this_week') {
      const dow = (today.getDay() + 6) % 7; // Monday = 0
      const mon = addDays(today, -dow);
      return { start: mon, end: endOfLocalDay(addDays(mon, 6)) };
    }
    if (p === 'next_7_days') return { start: today, end: endOfLocalDay(addDays(today, 7)) };
    if (p === 'next_14_days') return { start: today, end: endOfLocalDay(addDays(today, 14)) };
    if (p === 'next_30_days') return { start: today, end: endOfLocalDay(addDays(today, 30)) };
    if (p === 'this_month') {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      return { start, end: endOfLocalDay(new Date(today.getFullYear(), today.getMonth() + 1, 0)) };
    }
    if (p === 'next_month') {
      const start = new Date(today.getFullYear(), today.getMonth() + 1, 1);
      return { start, end: endOfLocalDay(new Date(today.getFullYear(), today.getMonth() + 2, 0)) };
    }
    let m = /^within_days:(\d+)$/.exec(p);
    if (m) return { start: today, end: endOfLocalDay(addDays(today, Number(m[1]))) };
    m = /^month:(\d+)$/.exec(p);
    if (m) {
      const month = Number(m[1]) - 1;
      const year = month >= today.getMonth() ? today.getFullYear() : today.getFullYear() + 1;
      return { start: new Date(year, month, 1), end: endOfLocalDay(new Date(year, month + 1, 0)) };
    }
    return null;
  }

  return {
    start: w.from ? startOfLocalDay(parseYmd(w.from)) : null,
    end: w.to ? endOfLocalDay(parseYmd(w.to)) : null,
  };
}

/**
 * Parse an item date value to a local Date. Date-only strings are read as LOCAL dates so they
 * do not shift across the UTC boundary.
 */
export function toLocalDate(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const s = String(value);
  const ymd = parseYmd(s.slice(0, 10));
  if (ymd && s.length === 10) return ymd;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Does the item's LOCAL calendar day fall inside the window? Returns null when the item has no
 * usable date (missing data), true or false otherwise.
 */
export function dateInWindow(value, window, now = new Date()) {
  const d = toLocalDate(value);
  if (!d) return null;
  const bounds = resolveWindow(window, now);
  if (!bounds) return null;
  const day = startOfLocalDay(d).getTime();
  if (bounds.start && day < bounds.start.getTime()) return false;
  if (bounds.end && day > bounds.end.getTime()) return false;
  return true;
}

/**
 * Is the application deadline still open? Same rule as evaluateApplicationDeadlineEligibility:
 * open through the end of the deadline's local day. No deadline means open.
 */
export function isDeadlineOpen(deadline, now = new Date()) {
  const d = toLocalDate(deadline);
  if (!d) return true;
  return now.getTime() <= endOfLocalDay(d).getTime();
}

/** Short English label for a window, used by chips. */
export function describeWindow(window) {
  const w = normalizeWindow(window);
  if (!w) return '';
  if (w.preset) {
    const p = w.preset;
    if (p === 'today') return 'today';
    if (p === 'tomorrow') return 'tomorrow';
    if (p === 'this_week') return 'this week';
    if (p === 'next_7_days') return 'in the next 7 days';
    if (p === 'next_14_days') return 'in the next 14 days';
    if (p === 'next_30_days') return 'in the next 30 days';
    if (p === 'this_month') return 'this month';
    if (p === 'next_month') return 'next month';
    let m = /^within_days:(\d+)$/.exec(p);
    if (m) return `within ${m[1]} days`;
    m = /^month:(\d+)$/.exec(p);
    if (m) {
      return `in ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(m[1]) - 1]}`;
    }
  }
  if (w.from && w.to) return `${w.from} to ${w.to}`;
  if (w.from) return `on or after ${w.from}`;
  return `on or before ${w.to}`;
}
