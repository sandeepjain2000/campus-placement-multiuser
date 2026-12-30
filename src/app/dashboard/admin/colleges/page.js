'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import DataTableToolbar from '@/components/DataTableToolbar';
import { TablePagination } from '@/components/table/TablePagination';
import { COMMON_SORT_OPTIONS, STATUS_FILTER_OPTIONS } from '@/lib/tableQueryPresets';
import {
  ADMIN_COLLEGES_PAGE_SIZE,
  ADMIN_COLLEGES_PAGE_SIZES,
  adminCollegesUrl,
  fetchAllAdminColleges,
  normalizeCollegeSearch,
} from '@/lib/adminCollegesList';
import { ExportCsvSplitButton } from '@/components/export/ExportCsvSplitButton';
import { StandardTableIconAction } from '@/components/ui/StandardTableIconAction';
import { collegePlacementRate } from '@/lib/adminCollegeProfile';
import {
  collegePlatformStatusLabel,
  collegePlatformStatusTone,
} from '@/lib/collegePlatformStatus';
import { startAdminImpersonation } from '@/lib/adminImpersonationClient';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const DEFAULT_SORT = 'name_asc';
const SEARCH_DEBOUNCE_MS = 300;
const CSV_HEADERS = ['College', 'City', 'NAAC', 'Students', 'Placed', 'Rate', 'Status'];

function collegeStatusKey(c) {
  return c.platformStatus || (c.active ? 'active' : 'inactive');
}

function collegeToCsvRow(c) {
  return [
    c.name,
    c.city,
    c.naac,
    String(c.students),
    String(c.placed),
    `${collegePlacementRate(c.students, c.placed)}%`,
    collegePlatformStatusLabel(collegeStatusKey(c)),
  ];
}

async function fetchColleges(url, signal) {
  const res = await fetch(url, { credentials: 'include', signal });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || 'Failed to load colleges');
  return json;
}

export default function AdminCollegesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectedView = useRef(false);
  const [colleges, setColleges] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalAll, setTotalAll] = useState(0);
  const [settled, setSettled] = useState({ key: '', error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [proxyBusyId, setProxyBusyId] = useState('');
  const [proxyError, setProxyError] = useState('');

  // Server-side query state. Any search, filter, sort or page size change goes back to page 1.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(ADMIN_COLLEGES_PAGE_SIZE);
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [filter, setFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const openCollege = (id, mode = 'view') => {
    const base = `/dashboard/admin/colleges/${id}`;
    router.push(mode === 'edit' ? `${base}?mode=edit` : base);
  };

  useEffect(() => {
    const next = normalizeCollegeSearch(searchInput);
    if (next === search) return undefined;
    const t = setTimeout(() => {
      setSearch(next);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchInput, search]);

  const listUrl = adminCollegesUrl({ page, limit: pageSize, sort, status: filter, q: search });
  const requestKey = `${reloadKey}:${listUrl}`;
  const isLoading = settled.key !== requestKey;
  const listError = isLoading ? '' : settled.error;

  useEffect(() => {
    const controller = new AbortController();
    fetchColleges(listUrl, controller.signal)
      .then((json) => {
        if (controller.signal.aborted) return;
        const nextTotal = Number.isFinite(json.total) ? json.total : 0;
        const lastPage = Math.max(1, Math.ceil(nextTotal / pageSize));
        // Page beyond the end (rows removed since): jump to the last real page.
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setColleges(Array.isArray(json.colleges) ? json.colleges : []);
        setTotal(nextTotal);
        setTotalAll(Number.isFinite(json.totalAll) ? json.totalAll : nextTotal);
        setSettled({ key: requestKey, error: '' });
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setColleges([]);
        setTotal(0);
        setSettled({ key: requestKey, error: e.message || 'Failed to load colleges' });
      });
    return () => controller.abort();
  }, [listUrl, requestKey, page, pageSize]);

  const loginAsCollege = async (college) => {
    if (!college?.id || !college.hasActiveCollegeAdmin) return;
    setProxyError('');
    setProxyBusyId(college.id);
    const result = await startAdminImpersonation({ type: 'college', id: college.id });
    if (!result.ok) {
      setProxyError(result.error || 'Proxy login failed');
      setProxyBusyId('');
    }
  };

  useEffect(() => {
    if (redirectedView.current) return;
    const viewId = String(searchParams.get('view') || '').trim();
    if (!viewId) return;
    redirectedView.current = true;
    router.replace(`/dashboard/admin/colleges/${viewId}`);
  }, [router, searchParams]);

  const fromFirstPage = (setter, fallback) => (value) => {
    setter(value || fallback);
    setPage(1);
  };

  const hasActiveFilters = Boolean(searchInput.trim() || search || filter || sort !== DEFAULT_SORT);
  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setFilter('');
    setSort(DEFAULT_SORT);
    setPage(1);
  };

  // Export covers every page for the chosen scope (filtered or all).
  const getExportRows = useCallback(
    async (scope = 'current') => {
      const filters = scope === 'full' ? { sort } : { sort, status: filter, q: search };
      const all = await fetchAllAdminColleges((url) => fetchColleges(url), filters);
      return { headers: CSV_HEADERS, rows: all.map(collegeToCsvRow) };
    },
    [sort, filter, search],
  );

  const firstRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastRow = Math.min(total, page * pageSize);
  const noun = total === 1 ? 'college' : 'colleges';

  return (
    <div className="animate-fadeIn flex flex-col gap-4 pb-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="m-0 text-2xl font-semibold tracking-tight">Manage Colleges</h1>
          <p className="text-muted-foreground mt-1 mb-0 text-sm">All registered colleges on the platform</p>
          {proxyError ? <p className="text-destructive mt-1 mb-0 text-sm">{proxyError}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <ExportCsvSplitButton
            filenameBase="admin_colleges"
            currentCount={total}
            fullCount={totalAll}
            getRows={getExportRows}
          />
          <Button variant="outline" render={<Link href="/dashboard/admin/pending-registrations" />}>Onboard colleges & employers</Button>
          <Button render={<Link href="/dashboard/admin/colleges/add" />}>Add College</Button>
        </div>
      </div>

      {listError ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {listError}
            <Button type="button" variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {totalAll > 0 || hasActiveFilters ? (
        <DataTableToolbar
          search={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder="Search college, email, contact, city, or NAAC…"
          filter={filter}
          onFilterChange={fromFirstPage(setFilter, '')}
          filterOptions={STATUS_FILTER_OPTIONS}
          filterLabel="Status"
          sort={sort}
          onSortChange={fromFirstPage(setSort, DEFAULT_SORT)}
          sortOptions={COMMON_SORT_OPTIONS}
          filteredCount={total}
          totalCount={totalAll}
          hasActiveFilters={hasActiveFilters}
          onClear={clearFilters}
        />
      ) : null}

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>College directory</CardTitle>
          <CardDescription aria-live="polite">
            {isLoading
              ? 'Loading…'
              : listError
                ? 'Colleges could not be loaded'
                : total === 0
                  ? '0 colleges'
                  : `Showing ${firstRow.toLocaleString()}–${lastRow.toLocaleString()} of ${total.toLocaleString()} ${noun}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
        <Table aria-busy={isLoading}>
          <TableHeader>
            <TableRow>
              {['College','City','NAAC','Students','Placed','Rate','Status','Actions'].map((label) => <TableHead key={label}>{label}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={8} className="text-muted-foreground h-24 text-center">
                  Loading…
                </TableCell>
              </TableRow>
            ) : null}
            {!isLoading && !listError && colleges.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-muted-foreground h-24 text-center">
                  {totalAll > 0 ? 'No colleges match your search or filters.' : 'No colleges found.'}
                </TableCell>
              </TableRow>
            ) : null}
            {!isLoading && colleges.map((c) => (
              <TableRow
                key={c.id}
                className="admin-row-clickable"
                tabIndex={0}
                role="button"
                aria-label={`View ${c.name} profile`}
                onClick={() => openCollege(c.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openCollege(c.id);
                  }
                }}
              >
                <TableCell className="max-w-md min-w-56 font-semibold whitespace-normal">
                  <button
                    type="button"
                    className="admin-entity-name-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      openCollege(c.id);
                    }}
                  >
                    {c.name}
                  </button>
                  {c.adminEmail || c.email ? (
                    <div className="text-muted-foreground text-sm font-normal break-all">{c.adminEmail || c.email}</div>
                  ) : null}
                </TableCell>
                <TableCell>{c.city}</TableCell>
                <TableCell><StatusBadge tone="indigo">{c.naac || '—'}</StatusBadge></TableCell>
                <TableCell>{c.students}</TableCell>
                <TableCell>{c.placed}</TableCell>
                <TableCell className="font-bold">{collegePlacementRate(c.students, c.placed)}%</TableCell>
                <TableCell>
                  <StatusBadge tone={collegePlatformStatusTone(collegeStatusKey(c))} showDot>
                    {collegePlatformStatusLabel(collegeStatusKey(c))}
                  </StatusBadge>
                </TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <div className="flex flex-wrap items-center gap-1">
                    <StandardTableIconAction action="view" onClick={() => openCollege(c.id)} />
                    <StandardTableIconAction action="edit" onClick={() => openCollege(c.id, 'edit')} />
                    <StandardTableIconAction
                      action="login"
                      disabled={!c.hasActiveCollegeAdmin || proxyBusyId === c.id}
                      loading={proxyBusyId === c.id}
                      tooltip={
                        c.hasActiveCollegeAdmin
                          ? 'Login as this college'
                          : 'No active college admin to log in as'
                      }
                      onClick={() => void loginAsCollege(c)}
                    />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </CardContent>
        {!listError && total > 0 ? (
          <TablePagination
            label="Colleges pagination"
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={fromFirstPage(setPageSize, ADMIN_COLLEGES_PAGE_SIZE)}
            pageSizes={ADMIN_COLLEGES_PAGE_SIZES}
            disabled={isLoading}
          />
        ) : null}
      </Card>
    </div>
  );
}
