'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import DataTableToolbar from '@/components/DataTableToolbar';
import { useToast } from '@/components/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  EMAIL_LABELS, EMAIL_TONES, REGISTRATION_LABELS, REGISTRATION_TONES, TRACKING_PAGE_SIZE, TRACKING_PAGE_SIZES,
  VERIFICATION_FILTERS, VERIFICATION_LABELS, VERIFICATION_TONES,
} from '@/lib/bulkCollegeRegistration/statuses';
import { ConfirmDialog, CredentialDialog, HistoryDialog } from './Dialogs';
import { API, api, DownloadLink, FILE_REMINDER, Notice, Pager, Picker, plural, when } from './shared';

const STATUS_OPTIONS = [{ value: 'all', label: 'All statuses' }, { value: 'outstanding', label: 'Outstanding' }, ...Object.entries(REGISTRATION_LABELS).map(([value, label]) => ({ value, label }))];
const EMAIL_OPTIONS = [{ value: 'all', label: 'All email statuses' }, ...['not_sent', 'sending', 'sent', 'failed', 'unknown'].map((value) => ({ value, label: EMAIL_LABELS[value] }))];
const VERIFY_OPTIONS = [{ value: 'all', label: 'All verification statuses' }, ...Object.entries(VERIFICATION_FILTERS).map(([value, label]) => ({ value, label }))];
const ACTIONS = { register: 'Register', retry: 'Retry', resend: 'Resend', reregister: 'Register again' };
const HEADERS = ['College', 'Actions', 'Contact', 'Email', 'Original status', 'Registration', 'Email status', 'Last triggered', 'Triggers', 'Verification', 'Error details'];
const wrap = 'max-w-52 whitespace-normal break-words';
const MAIL_ACTIONS = new Set(['register', 'retry', 'resend', 'reregister']);

export default function TrackingPanel({
  batchId, setBatchId, batches, outstandingBatches, batchMeta, capacity, version, running, heldFileFor,
  onChanged, onResume, onUpload, refreshing, lastRefreshed, onRecordsSettled,
}) {
  const { addToast } = useToast();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [emailStatus, setEmailStatus] = useState('all');
  const [verification, setVerification] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(TRACKING_PAGE_SIZE);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);
  const [shownKey, setShownKey] = useState('');
  const [batchSearch, setBatchSearch] = useState('');
  const [batchPage, setBatchPage] = useState(1);
  const [batchOptions, setBatchOptions] = useState(batches || []);
  const [batchPages, setBatchPages] = useState(batchMeta?.batchPages || 1);
  const req = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let live = true;
    const params = new URLSearchParams();
    if (batchSearch.trim()) params.set('q', batchSearch.trim());
    params.set('page', String(batchPage));
    if (batchId !== 'all') params.set('focusId', batchId);
    api(`/batches?${params}`).then((d) => {
      if (!live) return;
      setBatchOptions(d.batches || []);
      setBatchPages(d.batchPages || 1);
      if (d.batchPage && d.batchPage !== batchPage) setBatchPage(d.batchPage);
    }, () => {});
    return () => { live = false; };
  }, [batchSearch, batchPage, batchId, version]);

  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (status !== 'all') params.set('status', status);
  if (emailStatus !== 'all') params.set('emailStatus', emailStatus);
  if (verification !== 'all') params.set('verification', verification);
  if (batchId !== 'all') params.set('batchId', batchId);
  params.set('pageSize', String(pageSize));
  const qs = params.toString();
  const requestKey = `${qs}&page=${page}`;

  useEffect(() => {
    const id = ++req.current;
    api(`/records?${qs}&page=${page}`).then((d) => {
      if (id !== req.current) return;
      setData(d); setError(''); setShownKey(`${qs}&page=${d.page}`);
      if (d.page !== page) setPage(d.page);
      onRecordsSettled?.(version);
    }, (e) => {
      if (id !== req.current) return;
      setError(e.message); onRecordsSettled?.(version);
    });
  }, [qs, page, version, requestKey, onRecordsSettled]);

  const pick = (set) => (v) => { set(v); setPage(1); };
  const filtered = Boolean(search) || status !== 'all' || emailStatus !== 'all' || verification !== 'all' || batchId !== 'all';
  const clear = () => { setSearch(''); setQ(''); setStatus('all'); setEmailStatus('all'); setVerification('all'); setBatchId('all'); setPage(1); };
  const resumable = (outstandingBatches || []).filter((b) => b.outstanding > 0 && (batchId === 'all' || b.id === batchId));
  const needsUpdate = (outstandingBatches || []).filter((b) => b.needsUpdate > 0 && (batchId === 'all' || b.id === batchId));
  const close = () => setDialog(null);
  const stale = Boolean(data) && shownKey !== requestKey && !refreshing;
  const allowanceGone = capacity?.available === 0;
  const done = (out) => {
    close();
    addToast(out.message, out.emailStatus === 'sent' ? 'success' : 'error');
    onChanged();
  };
  const failedWrite = () => { onChanged(); };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {needsUpdate.length ? (
        <Notice title="Some colleges registered elsewhere">
          <ul className="m-0 flex max-h-40 list-none flex-col gap-2 overflow-y-auto p-0 py-2">
            {needsUpdate.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2">
                <Button size="sm" disabled={running} onClick={async () => { await api(`/batches/${b.id}/resolve`, {}); onChanged(); }}>Update tracking</Button>
                <span className="text-foreground break-all">{b.fileName}</span>
                <span>{plural(b.needsUpdate)} already registered · uploaded {when(b.createdAt)}</span>
              </li>
            ))}
          </ul>
          <p>Update tracking closes those outstanding rows. No account is created and no email is sent.</p>
        </Notice>
      ) : null}

      {resumable.length ? (
        <Notice title="Registrations waiting to continue">
          <ul className="m-0 flex max-h-40 list-none flex-col gap-2 overflow-y-auto p-0 py-2">
            {resumable.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2">
                <Button size="sm" disabled={running || allowanceGone} title={allowanceGone ? 'Today’s email allowance is used up.' : undefined}
                  onClick={() => onResume({ batchId: b.id, fileName: b.fileName, file: heldFileFor(b.id) })}>Resume</Button>
                <span className="text-foreground break-all">{b.fileName}</span>
                <span>{plural(b.outstanding)} outstanding · uploaded {when(b.createdAt)}</span>
              </li>
            ))}
          </ul>
          {allowanceGone ? <p>Resume is unavailable because today’s email allowance is used up.</p> : null}
          <p>{FILE_REMINDER}</p>
        </Notice>
      ) : null}

      <DataTableToolbar search={search} onSearchChange={setSearch} searchPlaceholder="Search college, contact, or email…"
        filter={status} onFilterChange={pick(setStatus)} filterOptions={STATUS_OPTIONS} filterLabel="Registration"
        hasActiveFilters={filtered} onClear={clear}>
        <Picker label="Email" value={emailStatus} onChange={pick(setEmailStatus)} options={EMAIL_OPTIONS} />
        <Picker label="Verification" value={verification} onChange={pick(setVerification)} options={VERIFY_OPTIONS} />
        <Picker label="Upload" value={batchId} onChange={pick(setBatchId)}
          options={[{ value: 'all', label: 'All uploads' }, ...batchOptions.map((b) => ({ value: b.id, label: `${b.fileName} (${when(b.createdAt)})` }))]} />
      </DataTableToolbar>
      <div className="flex flex-wrap items-center gap-2">
        <Input value={batchSearch} onChange={(e) => { setBatchSearch(e.target.value); setBatchPage(1); }} placeholder="Search uploads…" aria-label="Search uploads" className="max-w-56" />
        <Button size="sm" variant="outline" disabled={batchPage <= 1} onClick={() => setBatchPage((p) => p - 1)}>Earlier uploads</Button>
        <Button size="sm" variant="outline" disabled={batchPage >= batchPages} onClick={() => setBatchPage((p) => p + 1)}>Newer uploads</Button>
        <span className="text-muted-foreground text-sm">Upload list page {batchPage} of {batchPages}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" disabled={refreshing} onClick={onChanged}>
          <RefreshCw className={refreshing ? 'animate-spin' : undefined} />
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </Button>
        <DownloadLink href={`${API}/export?${qs}&format=csv`}><Download />Export CSV</DownloadLink>
        <DownloadLink href={`${API}/export?${qs}&format=xlsx`}><Download />Export Excel</DownloadLink>
        {lastRefreshed ? <span className="text-muted-foreground text-xs">Last refreshed {when(lastRefreshed)}</span> : null}
      </div>

      {error ? <Notice error title="Tracking could not be loaded">{error}</Notice> : null}
      {stale && data ? <p role="status" className="text-muted-foreground m-0 text-sm">Updating results… The rows below still belong to the previous filters.</p> : null}

      <Card className="gap-0 py-0">
        <CardContent className="p-0">
          {data?.records.length ? (
            <div className="border-b">
              <Pager page={data.page} pages={data.pages} total={data.total} pageSize={data.pageSize || pageSize} pageSizes={TRACKING_PAGE_SIZES}
                onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
            </div>
          ) : null}
          {!data || !data.records.length ? (
            <div className="text-muted-foreground flex flex-col items-center gap-3 px-4 py-12 text-center text-sm" role="status">
              {!data ? (error ? 'No data.' : 'Loading…') : filtered ? 'No colleges match your search or filters.' : 'No uploads yet. Colleges appear here after you start a registration.'}
              {data && !filtered ? <Button size="sm" onClick={onUpload}>Upload a list</Button> : null}
            </div>
          ) : (
            <>
              <div className="max-h-[70vh] max-w-full overflow-auto [&_[data-slot=table-container]]:overflow-visible" tabIndex={0} aria-label="Tracking table, scroll horizontally for all columns">
                <Table className="min-w-[92rem]">
                  <TableHeader className="bg-background sticky top-0 z-20">
                    <TableRow>{HEADERS.map((h, i) => (
                      <TableHead key={h} className={`bg-background py-1.5 ${i === 0 ? 'sticky left-0 z-30 min-w-44 border-r pl-4' : ''}`}>{h}</TableHead>
                    ))}</TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.records.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className={`${wrap} bg-background sticky left-0 z-10 min-w-44 border-r py-1.5 pl-4`}>
                          <div className="font-medium">{r.collegeName || '—'}</div>
                          <div className="text-muted-foreground text-xs break-all">{r.fileName}{r.sheetName ? ` · ${r.sheetName}` : ''} · row {r.rowNumber}</div>
                        </TableCell>
                        <TableCell className="min-w-44 py-1.5">
                          <div className="flex flex-row flex-nowrap items-center gap-1">
                            {r.actions.map((a) => (
                              <Button key={a} size="sm" variant="outline" disabled={running || stale || (MAIL_ACTIONS.has(a) && allowanceGone)}
                                title={MAIL_ACTIONS.has(a) && allowanceGone ? 'Today’s email allowance is used up.' : undefined}
                                aria-label={`${ACTIONS[a]}: ${r.collegeName}`} onClick={() => setDialog({ action: a, record: r })}>{ACTIONS[a]}</Button>
                            ))}
                            <Button size="sm" variant="ghost" disabled={stale} aria-label={`History: ${r.collegeName || `row ${r.rowNumber}`}`} onClick={() => setDialog({ action: 'history', record: r })}>History</Button>
                          </div>
                        </TableCell>
                        <TableCell className="min-w-28 py-1.5 whitespace-nowrap">{r.contactName || '—'}{r.phone ? <div className="text-muted-foreground text-xs">{r.phone}</div> : null}</TableCell>
                        <TableCell className="min-w-44 py-1.5 break-all whitespace-normal">{r.email || '—'}</TableCell>
                        <TableCell className="max-w-32 min-w-24 py-1.5 break-words whitespace-normal">{r.sourceStatus || '—'}</TableCell>
                        <TableCell className="py-1.5"><StatusBadge tone={REGISTRATION_TONES[r.registrationStatus]}>{REGISTRATION_LABELS[r.registrationStatus]}</StatusBadge></TableCell>
                        <TableCell className="py-1.5"><StatusBadge tone={EMAIL_TONES[r.emailStatus]}>{EMAIL_LABELS[r.emailStatus]}</StatusBadge></TableCell>
                        <TableCell className="text-muted-foreground min-w-28 py-1.5 text-sm whitespace-nowrap">{when(r.lastTriggeredAt)}</TableCell>
                        <TableCell className="py-1.5 tabular-nums">{r.triggerCount}</TableCell>
                        <TableCell className="py-1.5">
                          {r.verification ? <StatusBadge tone={VERIFICATION_TONES[r.verification]}>{VERIFICATION_LABELS[r.verification]}</StatusBadge> : '—'}
                          {r.verificationNote ? <div className="text-muted-foreground mt-1 text-xs">{r.verificationNote}</div> : null}
                        </TableCell>
                        <TableCell className="max-w-64 min-w-36 py-1.5 text-sm break-words whitespace-normal">{r.error || '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pager page={data.page} pages={data.pages} total={data.total} pageSize={data.pageSize || pageSize} pageSizes={TRACKING_PAGE_SIZES}
                onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} />
            </>
          )}
        </CardContent>
      </Card>

      {dialog?.action === 'history' ? <HistoryDialog record={dialog.record} onClose={close} /> : null}
      {dialog?.action === 'resend' ? (
        <ConfirmDialog title="Resend verification email?" description={`A new 48-hour link goes to ${dialog.record.email}. The earlier link stops working.`}
          confirmLabel="Resend" onClose={close} onConfirm={async () => {
            try { done(await api(`/records/${dialog.record.id}/resend`, {})); }
            catch (e) { failedWrite(); throw e; }
          }}>
          {dialog.record.emailStatus === 'unknown' ? <Notice title="The last email may have arrived">Resending could give this college a second email.</Notice> : null}
          {allowanceGone ? <Notice error title="Today’s email allowance is used up">Resend is unavailable until the allowance resets.</Notice> : null}
        </ConfirmDialog>
      ) : null}
      {dialog && !['history', 'resend'].includes(dialog.action) ? (
        <CredentialDialog action={dialog.action} record={dialog.record} heldFile={heldFileFor(dialog.record.batchId)} capacity={capacity}
          onDone={done} onFailed={failedWrite} onClose={close} />
      ) : null}
    </div>
  );
}
