'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { Download, FileSearch, RefreshCw, Search, Send } from 'lucide-react';
import { useToast } from '@/components/ToastProvider';
import AdminFilterSelect from '@/components/AdminFilterSelect';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const API = '/api/admin/email-logs/queue';

const STATUS = {
  pending: { label: 'Pending', tone: 'amber' },
  sending: { label: 'Sending', tone: 'blue' },
  sent: { label: 'Sent', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
  unknown: { label: 'Unconfirmed', tone: 'red' },
  cancelled: { label: 'Cancelled', tone: 'gray' },
  expired: { label: 'Expired', tone: 'gray' },
};
const PRIORITY_TONE = { Critical: 'red', High: 'amber', Important: 'indigo', Normal: 'blue', Low: 'gray' };
const VERDICT_TONE = { candidate: 'amber', review: 'blue', completed: 'green', obsolete: 'gray' };

const FILTERS = [
  { label: 'Needs attention', value: 'active' },
  ...Object.entries(STATUS).map(([value, s]) => ({ label: s.label, value })),
  { label: 'All queued emails', value: 'all' },
];

const fetcher = async (url) => {
  const res = await fetch(url, { credentials: 'include' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || 'Could not load the email queue');
  return json;
};

const when = (v) => (v ? new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
const typeLabel = (c) => String(c || '').replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());
const retries = (i) => `${i.retry_count} of ${i.max_retries}`;

export function MailQueueBadge({ status }) {
  const s = STATUS[status] || { label: status || 'Unknown', tone: 'gray' };
  return <StatusBadge tone={s.tone} showDot>{s.label}</StatusBadge>;
}

export function MailQueueDetails({ item }) {
  const rows = [
    ['Queue status', <MailQueueBadge key="s" status={item.status} />],
    ['Retries', retries(item)],
    ['Last attempt', when(item.last_attempt_at)],
    ['Next attempt', when(item.next_attempt_at)],
    ['Reason', item.failure_reason || '—'],
  ];
  return (
    <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="m-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function runSummary(r) {
  const parts = [`${r.sent} sent`];
  if (r.retry) parts.push(`${r.retry} will retry later`);
  if (r.failed + r.unknown) parts.push(`${r.failed + r.unknown} need review`);
  if (r.cancelled + r.expired) parts.push(`${r.cancelled + r.expired} no longer needed`);
  return `${parts.join(', ')}.${r.noCapacity ? " Today's sending capacity is used up." : ''}`;
}

function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function downloadReport(report) {
  const cols = [['type', 'Email type'], ['recipient', 'Recipient'], ['role', 'Role'], ['organisation', 'College'],
    ['timesMissed', 'Times missed'], ['lastMissedAt', 'Last missed'], ['missedBecause', 'Missed because'],
    ['verdictLabel', 'Outcome'], ['reason', 'Reason'], ['action', 'Suggested action']];
  const csv = [cols.map((c) => csvCell(c[1])).join(','), ...report.items.map((i) => cols.map((c) => csvCell(i[c[0]])).join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `missed-emails-${report.generatedAt.slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function ReconciliationDialog({ open, onClose }) {
  const { data, error, isLoading } = useSWR(open ? `${API}?view=reconciliation` : null, fetcher, { revalidateOnFocus: false });
  const [verdict, setVerdict] = useState('');
  const items = (data?.items || []).filter((i) => !verdict || i.verdict === verdict);
  const t = data?.totals || {};
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Previously missed emails</DialogTitle>
          <DialogDescription>
            Important emails that were skipped or failed before automatic retry existed. This report only reads data. Nothing here is sent.
          </DialogDescription>
        </DialogHeader>
        {isLoading ? <p className="text-muted-foreground m-0" role="status">Checking earlier emails…</p> : null}
        {error ? <Alert variant="destructive"><AlertDescription>{error.message}</AlertDescription></Alert> : null}
        {data && !data.items.length ? <p className="text-muted-foreground m-0">No earlier important emails were missed.</p> : null}
        {data?.items.length ? (
          <div className="flex min-w-0 flex-col gap-3">
            <p className="m-0">
              {data.items.length} emails checked ({data.missedAttempts} missed attempts): {t.candidate} still needed, {t.review} need review, {t.completed} already completed, {t.obsolete} no longer needed.
            </p>
            <AdminFilterSelect
              aria-label="Filter by outcome"
              value={verdict}
              onValueChange={setVerdict}
              items={[
                { label: 'All outcomes', value: 'all' },
                { label: 'Still needed', value: 'candidate' },
                { label: 'Needs review', value: 'review' },
                { label: 'Already completed', value: 'completed' },
                { label: 'No longer needed', value: 'obsolete' },
              ]}
            />
            {items.length ? (
              <Table>
                <TableHeader><TableRow>
                  {['Recipient', 'Email', 'Last missed', 'Outcome', 'Reason and suggested action'].map((h) => <TableHead key={h}>{h}</TableHead>)}
                </TableRow></TableHeader>
                <TableBody>
                  {items.map((i) => (
                    <TableRow key={`${i.context}:${i.recipient}`}>
                      <TableCell className="align-top">
                        <div className="font-mono text-xs">{i.recipient}</div>
                        {i.organisation ? <div className="text-muted-foreground text-xs">{i.organisation}</div> : null}
                      </TableCell>
                      <TableCell className="align-top">{i.type}</TableCell>
                      <TableCell className="align-top tabular-nums">{when(i.lastMissedAt)}</TableCell>
                      <TableCell className="align-top"><StatusBadge tone={VERDICT_TONE[i.verdict]}>{i.verdictLabel}</StatusBadge></TableCell>
                      <TableCell className="min-w-64 align-top whitespace-normal">
                        {i.reason}
                        {i.action !== 'None' ? <div className="text-muted-foreground text-xs">{i.action}</div> : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : <p className="text-muted-foreground m-0">No emails have this outcome.</p>}
          </div>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Close</Button>
          {data?.items.length ? (
            <Button type="button" onClick={() => downloadReport(data)}>
              <Download data-icon="inline-start" aria-hidden="true" />Download CSV
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function MailQueuePanel({ onChanged }) {
  const { addToast } = useToast();
  const [status, setStatus] = useState('active');
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);

  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (search) params.set('search', search);
  const { data, error, isLoading, mutate } = useSWR(`${API}?${params}`, fetcher, { refreshInterval: 30_000 });

  const act = async (action, id) => {
    setBusy(id || action);
    try {
      const res = await fetch(API, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, id }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'That did not work. Try again.');
      addToast(action === 'run' ? runSummary(json.result) : action === 'retry' ? 'Email queued for one more attempt.' : 'Email cancelled.', 'success');
    } catch (e) {
      addToast(e.message, 'error');
    } finally {
      setBusy('');
      setConfirm(null);
      await mutate();
      onChanged?.();
    }
  };

  const items = data?.items || [];
  const counts = data?.counts || {};
  const cap = data?.capacity;
  const installed = data?.installed !== false;

  return (
    <Card className="gap-0 py-0" data-testid="mail-queue-panel">
      <CardHeader className="border-b py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle>Email retry queue</CardTitle>
            <CardDescription>
              Emails held back by the daily limit or a temporary problem are sent automatically, most urgent first.
              {cap ? ` ${counts.pending || 0} pending. ${cap.limit == null ? 'No daily limit.' : `${cap.sentToday} of ${cap.limit} sent today. Limit resets ${when(cap.resetsAt)}.`}` : ''}
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setReportOpen(true)}>
              <FileSearch data-icon="inline-start" aria-hidden="true" />Previously missed emails
            </Button>
            {installed ? (
              <Button type="button" size="sm" disabled={Boolean(busy) || !counts.pending} onClick={() => act('run')}>
                <Send data-icon="inline-start" aria-hidden="true" />{busy === 'run' ? 'Sending…' : 'Send due emails now'}
              </Button>
            ) : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 p-4">
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>Could not load the email queue</AlertTitle>
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        ) : null}
        {!installed ? <p className="text-muted-foreground m-0 text-sm">The email retry queue is not set up on this server yet.</p> : null}
        {data?.installed && !data.workerEnabled ? (
          <Alert><AlertDescription>Automatic sending is off on this server. Use Send due emails now to process the queue.</AlertDescription></Alert>
        ) : null}
        {counts.unknown ? (
          <Alert variant="destructive">
            <AlertTitle>{counts.unknown} unconfirmed {counts.unknown === 1 ? 'email' : 'emails'}</AlertTitle>
            <AlertDescription>Sending was interrupted and delivery could not be confirmed. Check with the recipient before retrying.</AlertDescription>
          </Alert>
        ) : null}
        {installed ? (
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(input.trim()); }}>
            <AdminFilterSelect id="mail-queue-status" aria-label="Queue status" value={status} onValueChange={setStatus} items={FILTERS} />
            <div className="flex min-w-56 flex-1 gap-2">
              <Input name="mail-queue-search" aria-label="Search queued emails" autoComplete="off" placeholder="Recipient, subject or reason…" value={input} onChange={(e) => setInput(e.target.value)} />
              <Button type="submit" variant="outline" size="icon" aria-label="Search queued emails"><Search aria-hidden="true" /></Button>
              <Button type="button" variant="outline" size="icon" aria-label="Refresh queue" onClick={() => mutate()}><RefreshCw aria-hidden="true" /></Button>
            </div>
          </form>
        ) : null}
      </CardContent>
      {installed && !error ? (
        isLoading ? <p className="text-muted-foreground m-0 px-4 pb-4" role="status">Loading queued emails…</p>
          : !items.length ? (
            <p className="text-muted-foreground m-0 px-4 pb-4">
              {status === 'active' && !search ? 'No emails are waiting to be sent.' : 'No queued emails match your filters.'}
            </p>
          ) : (
            <Table>
              <TableHeader><TableRow>
                {['Email', 'Priority', 'Status', 'Retries', 'Last attempt', 'Next attempt', 'Reason', 'Actions'].map((h) => <TableHead key={h}>{h}</TableHead>)}
              </TableRow></TableHeader>
              <TableBody>
                {items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="max-w-64 align-top">
                      <div className="font-medium">{typeLabel(i.context)}</div>
                      <div className="truncate font-mono text-xs" title={i.recipient}>{i.recipient}</div>
                      <div className="text-muted-foreground truncate text-xs" title={i.subject || ''}>{i.subject}</div>
                    </TableCell>
                    <TableCell className="align-top"><StatusBadge tone={PRIORITY_TONE[i.priority_label]}>{i.priority_label}</StatusBadge></TableCell>
                    <TableCell className="align-top"><MailQueueBadge status={i.status} /></TableCell>
                    <TableCell className="align-top tabular-nums">{retries(i)}</TableCell>
                    <TableCell className="align-top tabular-nums">{when(i.last_attempt_at)}</TableCell>
                    <TableCell className="align-top tabular-nums">{when(i.next_attempt_at)}</TableCell>
                    <TableCell className="min-w-48 align-top whitespace-normal">{i.failure_reason || '—'}</TableCell>
                    <TableCell className="align-top">
                      <div className="flex gap-1">
                        {['failed', 'unknown'].includes(i.status) && i.retryable ? (
                          <Button type="button" variant="outline" size="sm" disabled={Boolean(busy)}
                            onClick={() => (i.status === 'unknown' ? setConfirm({ action: 'retry', item: i }) : act('retry', i.id))}>Retry</Button>
                        ) : null}
                        {['pending', 'failed', 'unknown'].includes(i.status) ? (
                          <Button type="button" variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => setConfirm({ action: 'cancel', item: i })}>Cancel</Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
      ) : null}

      <Dialog open={Boolean(confirm)} onOpenChange={(o) => { if (!o) setConfirm(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm?.action === 'retry' ? 'Retry this email?' : 'Cancel this email?'}</DialogTitle>
            <DialogDescription>
              {confirm?.action === 'retry'
                ? `${confirm.item.recipient} may already have received it. Retrying could deliver a second copy.`
                : `The ${typeLabel(confirm?.item.context).toLowerCase()} email to ${confirm?.item.recipient} will not be sent.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>Go back</Button>
            <Button type="button" variant={confirm?.action === 'retry' ? 'default' : 'destructive'} disabled={Boolean(busy)}
              onClick={() => act(confirm.action, confirm.item.id)}>
              {confirm?.action === 'retry' ? 'Retry email' : 'Cancel email'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ReconciliationDialog open={reportOpen} onClose={() => setReportOpen(false)} />
    </Card>
  );
}
