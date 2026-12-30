/**
 * Query helpers for the paged Super Admin colleges list (`GET /api/admin/colleges`).
 * Client-safe: shared by the API handler and the screens that read it.
 */
import {
  ADMIN_LIST_DEFAULT_LIMIT,
  ADMIN_LIST_DEFAULT_SORT,
  ADMIN_LIST_MAX_LIMIT,
  ADMIN_LIST_MAX_SEARCH,
  ADMIN_LIST_PAGE_SIZE,
  ADMIN_LIST_PAGE_SIZES,
  ADMIN_LIST_SORTS,
  adminListUrl,
  fetchAllAdminListRows,
  normalizeListSearch,
  parseAdminListQuery,
} from '@/lib/adminListPaging';

const PATH = '/api/admin/colleges';

export const ADMIN_COLLEGES_DEFAULT_LIMIT = ADMIN_LIST_DEFAULT_LIMIT;
export const ADMIN_COLLEGES_MAX_LIMIT = ADMIN_LIST_MAX_LIMIT;
export const ADMIN_COLLEGES_PAGE_SIZES = ADMIN_LIST_PAGE_SIZES;
export const ADMIN_COLLEGES_PAGE_SIZE = ADMIN_LIST_PAGE_SIZE;
export const ADMIN_COLLEGES_MAX_SEARCH = ADMIN_LIST_MAX_SEARCH;
export const ADMIN_COLLEGES_STATUSES = ['active', 'inactive'];
export const ADMIN_COLLEGES_DEFAULT_SORT = ADMIN_LIST_DEFAULT_SORT;
export const ADMIN_COLLEGES_SORTS = ADMIN_LIST_SORTS;

export const normalizeCollegeSearch = normalizeListSearch;

export function parseAdminCollegesQuery(searchParams) {
  return parseAdminListQuery(searchParams, ADMIN_COLLEGES_STATUSES);
}

export function adminCollegesUrl(query = {}) {
  return adminListUrl(PATH, query);
}

/** Every college matching `filters`, read page by page. */
export function fetchAllAdminColleges(fetchPage, filters = {}) {
  return fetchAllAdminListRows(PATH, 'colleges', fetchPage, filters);
}
