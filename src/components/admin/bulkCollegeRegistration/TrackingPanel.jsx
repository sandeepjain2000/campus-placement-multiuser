'use client';

import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import DataTableToolbar from '@/components/DataTableToolbar';
import { useToast } from '@/components/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EMAIL_LABELS, EMAIL_TONES, REGISTRATION_LABELS, REGISTRATION_TONES, VERIFICATION_LABELS, VERIFICATION_TONES } from '@/lib/bulkCollegeRegistration/statuses';
import { ConfirmDialog, CredentialDialog, HistoryDialog } from './Dialogs';
import { API, api, DownloadLink, FILE_REMINDER, Notice, Pager, Picker, plural, when } from './shared';

const STATUS_OPTIONS = [{ value: 'all', label: 'All statuses' }, { value: 'outstanding', label: 'Outstanding' }, ...Object.entries(REGISTRATION_LABELS).map(([value, label]) => ({ value, label }))];
const EMAIL_OPTIONS = [{ value: 'all', label: 'All email statuses' }, ...['not_sent', 'sending', 'sent', 'failed', 'unknown'].map((value) => ({ value, label: EMAIL_LABELS[value] }))];
const ACTIONS = { register: 'Register', retry: 'Retry', resend: 'Resend', reregister: 'Register again' };
const HEADERS = ['College', 'Actions', 'Contact', 'Email', 'Original status', 'Registration', 'Email status', 'Last triggered', 'Triggers', 'Verification', 'Error details'];
const wrap = 'max-w-52 whitespace-normal break-words';

export default function TrackingPanel({ batchId, setBatchId, batches, capacity, version, running, heldFileFor, onChanged, onResume, onUpload }) {
  const { addToast } = useToast();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [emailStatus, setEmailStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (status !== 'all') params.set('status', status);
  if (emailStatus !== 'all') params.set('emailStatus', emailStatus);
  if (batchId !== 'all') params.set('batchId', batchId);
  const qs = params.toString();

  useEffect(() => {
    let live = true;
    api(`/records?${qs}&page=${page}`).then((d) => { if (live) { setData(d); setError(''); } }, (e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [qs, page, version]);

  const pick = (set) => (v) => { set(v); setPage(1); };
  const filtered = Boolean(search) || status !== 'all' || emailStatus !== 'all' || batchId !== 'all';
  const clear = () => { setSearch(''); setQ(''); setStatus('all'); setEmailStatus('all'); setBatchId('all'); setPage(1); };
  const resumable = batches.filter((b) => b.outstanding > 0 && (batchId === 'all' || b.id === batchId));
  const close = () => setDialog(null);
  const done = (out) => {
    close();
    addToast(out.message, out.emailStatus === 'sent' ? 'success' : 'error');
    onChanged();
  };

  return (
    <div className="flex flex-col gap-4">
      {resumable.length ? (
        <Notice title="Registrations waiting to continue">
          <ul className="m-0 flex max-h-40 list-none flex-col gap-2 overflow-y-auto p-0 py-2">
            {resumable.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2">
                <Button size="sm" disabled={running} onClick={() => onResume({ batchId: b.id, fileName: b.fileName, file: heldFileFor(b.id) })}>Resume</Button>
                <span className="text-foreground break-all">{b.fileName}</span>
                <span>{plural(b.outstanding)} outstanding · uploaded {when(b.createdAt)}</span>
              </li>
            ))}
          </ul>
          <p>{FILE_REMINDER}</p>
        </Notice>
      ) : null}

      <DataTableToolbar search={search} onSearchChange={setSearch} searchPlaceholder="Search college, contact, or email…"
        filter={status} onFilterChange={pick(setStatus)} filterOptions={STATUS_OPTIONS} filterLabel="Registration"
        hasActiveFilters={filtered} onClear={clear}>
        <Picker label="Email" value={emailStatus} onChange={pick(setEmailStatus)} options={EMAIL_OPTIONS} />
        <Picker label="Upload" value={batchId} onChange={pick(setBatchId)}
          options={[{ value: 'all', label: 'All uploads' }, ...batches.map((b) => ({ value: b.id, label: `${b.fileName} (${when(b.createdAt)})` }))]} />
      </DataTableToolbar>

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onChanged}><RefreshCw />Refresh</Button>
        <DownloadLink href={`${API}/export?${qs}&format=csv`}><Download />Export CSV</DownloadLink>
        <DownloadLink href={`${API}/export?${qs}&format=xlsx`}><Download />Export Excel</DownloadLink>
      </div>

      {error ? <Notice error title="Tracking could not be loaded">{error}</Notice> : null}

      <Card className="gap-0 py-0">
        <CardContent className="p-0">
          {!data || !data.records.length ? (
            <div className="text-muted-foreground flex flex-col items-center gap-3 px-4 py-12 text-center text-sm" role="status">
              {!data ? (error ? 'No data.' : 'Loading…') : filtered ? 'No colleges match your search or filters.' : 'No uploads yet. Colleges appear here after you start a registration.'}
              {data && !filtered ? <Button size="sm" onClick={onUpload}>Upload a list</Button> : null}
            </div>
          ) : (
            <>
              <Table>
                <TableHeader><TableRow>{HEADERS.map((h) => <TableHead key={h} className="first:pl-4">{h}</TableHead>)}</TableRow></TableHeader>
                <TableBody>
                  {data.records.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className={`${wrap} min-w-40 pl-4`}>
                        <div className="font-medium">{r.collegeName || '—'}</div>
                        <div className="text-muted-foreground text-xs break-all">{r.fileName}{r.sheetName ? ` · ${r.sheetName}` : ''} · row {r.rowNumber}</div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          {r.actions.map((a) => <Button key={a} size="sm" variant="outline" disabled={running} aria-label={`${ACTIONS[a]}: ${r.collegeName}`} onClick={() => setDialog({ action: a, record: r })}>{ACTIONS[a]}</Button>)}
                          <Button size="sm" variant="ghost" aria-label={`History: ${r.collegeName || `row ${r.rowNumber}`}`} onClick={() => setDialog({ action: 'history', record: r })}>History</Button>
                        </div>
                      </TableCell>
                      <TableCell className={wrap}>{r.contactName || '—'}{r.phone ? <div className="text-muted-foreground text-xs">{r.phone}</div> : null}</TableCell>
                      <TableCell className="max-w-56 min-w-44 break-all whitespace-normal">{r.email || '—'}</TableCell>
                      <TableCell className="max-w-32 min-w-24 break-words whitespace-normal">{r.sourceStatus || '—'}</TableCell>
                      <TableCell><StatusBadge tone={REGISTRATION_TONES[r.registrationStatus]}>{REGISTRATION_LABELS[r.registrationStatus]}</StatusBadge></TableCell>
                      <TableCell><StatusBadge tone={EMAIL_TONES[r.emailStatus]}>{EMAIL_LABELS[r.emailStatus]}</StatusBadge></TableCell>
                      <TableCell className="text-muted-foreground min-w-28 text-sm whitespace-normal">{when(r.lastTriggeredAt)}</TableCell>
                      <TableCell className="tabular-nums">{r.triggerCount}</TableCell>
                      <TableCell>
                        {r.verification ? <StatusBadge tone={VERIFICATION_TONES[r.verification]}>{VERIFICATION_LABELS[r.verification]}</StatusBadge> : '—'}
                        {r.verificationNote ? <div className="text-muted-foreground mt-1 text-xs">{r.verificationNote}</div> : null}
                      </TableCell>
                      <TableCell className="max-w-64 min-w-36 text-sm break-words whitespace-normal">{r.error || '—'}</TableCell>
                                          </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      {dialog?.action === 'history' ? <HistoryDialog record={dialog.record} onClose={close} /> : null}
      {dialog?.action === 'resend' ? (
        <ConfirmDialog title="Resend verification email?" description={`A new 48-hour link goes to ${dialog.record.email}. The earlier link stops working.`}
          confirmLabel="Resend" onClose={close} onConfirm={async () => done(await api(`/records/${dialog.record.id}/resend`, {}))}>
          {dialog.record.emailStatus === 'unknown' ? <Notice title="The last email may have arrived">Resending could give this college a second email.</Notice> : null}
        </ConfirmDialog>
      ) : null}
      {dialog && !['history', 'resend'].includes(dialog.action) ? (
        <CredentialDialog action={dialog.action} record={dialog.record} heldFile={heldFileFor(dialog.record.batchId)} capacity={capacity} onDone={done} onClose={close} />
      ) : null}
    </div>
  );
}
