/**
 * Return to the Alerts page after sign-in (owner decision D11, requirements FR-39).
 *
 * The allowlist is ONE exact string. A destination is never built from the input: the `next` parameter is only
 * compared to it, so nothing can redirect anywhere else. Anything that is not exactly this value after a single
 * decode (extra path, query, trailing slash, double encoding, another dashboard path, an absolute URL, a second
 * `next` value, an empty or very long value) is ignored and the person goes to their role home as before.
 *
 * Edge-safe: no imports, so the middleware can use it.
 */
export const ALERTS_RETURN_PATH = '/dashboard/alerts';

/** @param {URLSearchParams | null | undefined} searchParams */
export function isAlertsReturn(searchParams) {
  if (!searchParams || typeof searchParams.getAll !== 'function') return false;
  const values = searchParams.getAll('next');
  return values.length === 1 && values[0] === ALERTS_RETURN_PATH;
}

/** Query string that carries the allowlisted value, for building a login or continue URL. */
export const ALERTS_RETURN_QUERY = `next=${encodeURIComponent(ALERTS_RETURN_PATH)}`;
