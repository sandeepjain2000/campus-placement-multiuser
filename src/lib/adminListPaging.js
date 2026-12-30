/**
 * Shared query helpers for server-paged Super Admin lists.
 * Client-safe: used by API handlers and the screens that read them.
 */

export const ADMIN_LIST_DEFAULT_LIMIT = 50;
export const ADMIN_LIST_MAX_LIMIT = 100;
export const ADMIN_LIST_PAGE_SIZES = [10, 25, 50, 100];
export const ADMIN_LIST_PAGE_SIZE = 25;
export const ADMIN_LIST_MAX_SEARCH = 200;
/** Callers that send no sort keep the original newest-first order. */
export const ADMIN_LIST_DEFAULT_SORT = 'date_desc';
export const ADMIN_LIST_SORTS = ['name_asc', 'name_desc', 'date_desc', 'date_asc'];

const MAX_PAGE = 1000000;

function parsePositiveInt(raw, fallback) {
  const n = Number.parseInt(String(raw ?? ''), 10);
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

/** Collapse whitespace so names stored with tabs or double spaces still match. */
export function normalizeListSearch(raw) {
  return String(raw ?? '')
    .replace(/\u0000/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ADMIN_LIST_MAX_SEARCH);
}

/** Escape LIKE wildcards so user input is matched literally. */
export function likeContains(value) {
  return `%${value.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

/** @returns {{ page: number, limit: number, offset: number, sort: string, status: string, q: string } | { error: string }} */
export function parseAdminListQuery(searchParams, statuses) {
  const page = Math.min(MAX_PAGE, parsePositiveInt(searchParams.get('page'), 1));
  const limit = Math.min(ADMIN_LIST_MAX_LIMIT, parsePositiveInt(searchParams.get('limit'), ADMIN_LIST_DEFAULT_LIMIT));
  const rawSort = searchParams.get('sort') || '';
  const sort = ADMIN_LIST_SORTS.includes(rawSort) ? rawSort : ADMIN_LIST_DEFAULT_SORT;
  const status = String(searchParams.get('status') || '').trim();
  if (status && !statuses.includes(status)) return { error: 'Invalid status filter' };
  return { page, limit, offset: (page - 1) * limit, sort, status, q: normalizeListSearch(searchParams.get('q')) };
}

export function adminListUrl(path, { page = 1, limit = ADMIN_LIST_PAGE_SIZE, sort, status, q } = {}) {
  const p = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (sort) p.set('sort', sort);
  if (status) p.set('status', status);
  if (q) p.set('q', q);
  return `${path}?${p.toString()}`;
}

/**
 * Every row matching `filters`, read page by page. Used for CSV export and pickers.
 * `fetchPage(url)` returns the parsed body or throws.
 */
export async function fetchAllAdminListRows(path, key, fetchPage, filters = {}) {
  const seen = new Map();
  for (let page = 1; ; page += 1) {
    const json = await fetchPage(adminListUrl(path, { ...filters, page, limit: ADMIN_LIST_MAX_LIMIT }));
    const batch = Array.isArray(json?.[key]) ? json[key] : [];
    const before = seen.size;
    for (const row of batch) seen.set(row.id, row);
    const total = Number.isFinite(json?.total) ? json.total : 0;
    if (batch.length < ADMIN_LIST_MAX_LIMIT || seen.size >= total || seen.size === before) break;
  }
  return [...seen.values()];
}
