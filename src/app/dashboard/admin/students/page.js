'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DataTableToolbar from '@/components/DataTableToolbar';
import { COMMON_SORT_OPTIONS, FILTER_ALL } from '@/lib/tableQueryPresets';
import { ExportCsvSplitButton } from '@/components/export/ExportCsvSplitButton';
import { ChevronLeft, ChevronRight, GraduationCap } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const PAGE_SIZE = 50;
/** API max per request; used when exporting every page. */
const EXPORT_PAGE_SIZE = 100;
const DEFAULT_SORT = 'name_asc';
const SEARCH_DEBOUNCE_MS = 300;

const CSV_HEADERS = [
  'Name',
  'Email',
  'College',
  'System ID',
  'Department',
  'Branch',
  'Batch',
  'Placement status',
  'Verified',
  'Account',
];

function placementTone(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'placed') return 'green';
  if (s === 'offer' || s === 'offered') return 'indigo';
  if (s === 'blocked' || s === 'ineligible') return 'red';
  return 'blue';
}

function studentToCsvRow(s) {
  return [
    s.name,
    s.email,
    s.collegeName,
    s.systemId || s.roll || '',
    s.dept,
    s.branch,
    s.batchYear != null ? String(s.batchYear) : '',
    s.placementStatus || '',
    s.verified ? 'Yes' : 'No',
    s.accountActive === false ? 'Inactive' : 'Active',
  ];
}

function buildQuery({ page, limit, sort, collegeId, q }) {
  const p = new URLSearchParams({ page: String(page), limit: String(limit), sort });
  if (collegeId) p.set('collegeId', collegeId);
  if (q) p.set('q', q);
  return `/api/admin/students?${p.toString()}`;
}

async function fetchStudents(url, signal) {
  const res = await fetch(url, { credentials: 'include', signal });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || 'Failed to load students');
  return json;
}

export default function AdminStudentsPage() {
  const [students, setStudents] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalAll, setTotalAll] = useState(0);
  const [colleges, setColleges] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  // Server-side query state. Any filter change goes back to page 1.
  const [page, setPage] = useState(1);
  const [sort, setSortState] = useState(DEFAULT_SORT);
  const [collegeId, setCollegeIdState] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Debounce typing so each keystroke is not a request.
  useEffect(() => {
    const next = searchInput.trim();
    if (next === search) return undefined;
    const t = setTimeout(() => {
      setSearch(next);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchInput, search]);

  const setSort = useCallback((value) => {
    setSortState(value || DEFAULT_SORT);
    setPage(1);
  }, []);

  const setCollegeId = useCallback((value) => {
    setCollegeIdState(value || '');
    setPage(1);
  }, []);

  const reqId = useRef(0);
  useEffect(() => {
    const controller = new AbortController();
    const id = ++reqId.current;
    setIsLoading(true);
    setError('');
    fetchStudents(buildQuery({ page, limit: PAGE_SIZE, sort, collegeId, q: search }), controller.signal)
      .then((json) => {
        if (id !== reqId.current) return;
        const nextTotal = Number.isFinite(json.total) ? json.total : 0;
        const lastPage = Math.max(1, Math.ceil(nextTotal / PAGE_SIZE));
        // Page beyond the end (e.g. rows removed since): jump to the last real page.
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setStudents(Array.isArray(json.students) ? json.students : []);
        setTotal(nextTotal);
        setTotalAll(Number.isFinite(json.totalAll) ? json.totalAll : nextTotal);
        setColleges(Array.isArray(json.colleges) ? json.colleges : []);
        setIsLoading(false);
      })
      .catch((e) => {
        if (controller.signal.aborted || id !== reqId.current) return;
        setError(e.message || 'Failed to load');
        setStudents([]);
        setTotal(0);
        setIsLoading(false);
      });
    return () => controller.abort();
  }, [page, sort, collegeId, search]);

  const collegeFilterOptions = useMemo(
    () => [FILTER_ALL, ...colleges.map((c) => ({ value: c.id, label: c.name }))],
    [colleges],
  );

  const hasActiveFilters = Boolean(search || collegeId || sort !== DEFAULT_SORT);
  const clearFilters = useCallback(() => {
    setSearchInput('');
    setSearch('');
    setSortState(DEFAULT_SORT);
    setCollegeIdState('');
    setPage(1);
  }, []);

  // Export fetches every page for the chosen scope (filtered or all).
  const getExportRows = useCallback(
    async (scope) => {
      const filters = scope === 'current' ? { sort, collegeId, q: search } : { sort: DEFAULT_SORT, collegeId: '', q: '' };
      const rows = [];
      for (let p = 1; ; p += 1) {
        const json = await fetchStudents(buildQuery({ page: p, limit: EXPORT_PAGE_SIZE, ...filters }));
        const batch = Array.isArray(json.students) ? json.students : [];
        rows.push(...batch.map(studentToCsvRow));
        if (batch.length < EXPORT_PAGE_SIZE || rows.length >= (json.total ?? 0)) break;
      }
      return { headers: CSV_HEADERS, rows };
    },
    [sort, collegeId, search],
  );

  const firstRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const lastRow = Math.min(total, page * PAGE_SIZE);

  return (
    <div className="animate-fadeIn flex flex-col gap-4 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="m-0 flex items-center gap-3 text-2xl font-semibold tracking-tight">
            <GraduationCap className="text-muted-foreground size-7" aria-hidden />
            Students
          </h1>
          <p className="text-muted-foreground mt-1 mb-0 max-w-2xl text-sm">
            Active students across all colleges. View and search only — colleges manage add, edit, and import.
          </p>
        </div>
        <ExportCsvSplitButton
          filenameBase="admin_students"
          currentCount={total}
          fullCount={totalAll}
          getRows={getExportRows}
        />
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {totalAll > 0 || hasActiveFilters ? (
        <DataTableToolbar
          search={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder="Search student, college, or ID…"
          sort={sort}
          onSortChange={setSort}
          sortOptions={COMMON_SORT_OPTIONS}
          filter={collegeId}
          onFilterChange={setCollegeId}
          filterOptions={collegeFilterOptions}
          filterLabel="College"
          filteredCount={total}
          totalCount={totalAll}
          hasActiveFilters={hasActiveFilters}
          onClear={clearFilters}
        />
      ) : null}

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>Directory</CardTitle>
          <CardDescription aria-live="polite">
            {isLoading
              ? 'Loading…'
              : total === 0
                ? '0 students'
                : `Showing ${firstRow.toLocaleString()}–${lastRow.toLocaleString()} of ${total.toLocaleString()} student${total === 1 ? '' : 's'}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                {['Student', 'College', 'System ID', 'Department', 'Batch', 'Status'].map((label) => (
                  <TableHead key={label} className={label === 'Status' ? 'min-w-[6.5rem]' : undefined}>
                    {label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground h-24 text-center">
                    Loading…
                  </TableCell>
                </TableRow>
              ) : null}
              {!isLoading && !error && total === 0 && totalAll > 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground h-24 text-center">
                    No students match your search or filters.
                  </TableCell>
                </TableRow>
              ) : null}
              {!isLoading && !error && totalAll === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground h-24 text-center">
                    No active students on the platform yet.
                  </TableCell>
                </TableRow>
              ) : null}
              {!isLoading &&
                students.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <div className="font-semibold">{s.name}</div>
                      <div className="text-muted-foreground text-sm">{s.email || '—'}</div>
                    </TableCell>
                    <TableCell>{s.collegeName || '—'}</TableCell>
                    <TableCell className="font-mono text-sm">{s.systemId || s.roll || '—'}</TableCell>
                    <TableCell>
                      <div>{s.dept || '—'}</div>
                      {s.branch ? <div className="text-muted-foreground text-xs">{s.branch}</div> : null}
                    </TableCell>
                    <TableCell>{s.batchYear != null ? s.batchYear : '—'}</TableCell>
                    <TableCell className="min-w-[6.5rem]">
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge tone={placementTone(s.placementStatus)}>
                          {s.placementStatus || '—'}
                        </StatusBadge>
                        {s.verified ? <StatusBadge tone="green">Verified</StatusBadge> : null}
                        {s.accountActive === false ? <StatusBadge tone="red">Inactive</StatusBadge> : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </CardContent>
        {total > PAGE_SIZE ? (
          <nav
            aria-label="Students pagination"
            className="flex flex-wrap items-center justify-end gap-3 border-t px-4 py-3"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoading || page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft data-icon="inline-start" aria-hidden />
              Previous
            </Button>
            <span className="text-muted-foreground text-sm" aria-current="page">
              Page {page} of {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoading || page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
              <ChevronRight data-icon="inline-end" aria-hidden />
            </Button>
          </nav>
        ) : null}
      </Card>
    </div>
  );
}
