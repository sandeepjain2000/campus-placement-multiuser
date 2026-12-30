'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import DataTableToolbar from '@/components/DataTableToolbar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CATEGORY_LABELS, CATEGORY_TONES, PAGE_SIZE, PASSWORD_LABELS } from '@/lib/bulkCollegeRegistration/statuses';
import { AllowanceNote, ConfirmDialog } from './Dialogs';
import { OUTCOMES } from './RunProgress';
import { API, api, DownloadLink, FILE_REMINDER, FileInput, fileProblem, Notice, Pager, plural } from './shared';

const CORRECTABLE = new Set(['missing', 'invalid_email', 'invalid', 'conflict']);

function liveKey(r, outcomes) {
  const out = outcomes[r.rowNumber];
  if (out === 'initiated') return 'registered';
  if (out === 'failed') return 'failed';
  if (out === 'already_registered') return 'already_registered';
  if (r.pendingElsewhere && r.category === 'eligible' && !out) return 'pending_elsewhere';
  return r.category;
}

const LIVE_LABELS = { ...CATEGORY_LABELS, registered: 'Registered', failed: 'Failed', pending_elsewhere: 'Waiting in earlier upload' };
const LIVE_TONES = { ...CATEGORY_TONES, registered: 'green', failed: 'red', pending_elsewhere: 'amber' };

/** `upload` = { file, preview, requestKey, saved, outcomes } lives in page memory only. */
export default function UploadPanel({ upload, setUpload, capacity, running, onRun, onResume, onViewTracking }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(() => new Set());
  const [confirm, setConfirm] = useState(null);

  const choose = async (file) => {
    const problem = fileProblem(file);
    if (problem) { setError(problem); return; }
    setBusy(true);
    try {
      const preview = await api('/preview', { file });
      setUpload({ file, preview, requestKey: crypto.randomUUID(), saved: null, outcomes: {} });
      setSelected(new Set()); setSearch(''); setCategory('all'); setPage(1);
      setError('');
    } catch (e) { setError(e.message); }
    setBusy(false);
  };

  const picker = (
    <Card>
      <CardHeader>
        <CardTitle>Upload a college list</CardTitle>
        <CardDescription>Nothing is saved or sent until you confirm registration.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          <DownloadLink href={`${API}/template?format=xlsx`}><Download />Excel template</DownloadLink>
          <DownloadLink href={`${API}/template?format=csv`}><Download />CSV template</DownloadLink>
        </div>
        <Field className="max-w-xl">
          <FieldLabel htmlFor="bcr-file">College list</FieldLabel>
          <FileInput id="bcr-file" label={upload ? 'Choose another file' : 'Choose file'} disabled={busy || running} onFile={choose} />
          <FieldDescription>
            .csv, .xls or .xlsx up to 2 MB, 1,000 rows and 200 eligible colleges. Only rows with Status set to “Interested” are eligible. Status is case-sensitive.
            Each password needs at least 10 characters with upper and lower case letters, a number and a special character, and no more than 72 bytes. Colleges can share the same password.
          </FieldDescription>
        </Field>
        {busy ? <p role="status" className="m-0 text-sm">Checking the file…</p> : null}
        {error ? <Notice error title="This file could not be used">{error}</Notice> : null}
      </CardContent>
    </Card>
  );

  if (!upload) {
    return (
      <div className="flex flex-col gap-4">
        {picker}
        <Card>
          <CardHeader>
            <CardTitle>Registration preview</CardTitle>
            <CardDescription>No file selected. Upload a college list to preview registration eligibility and validation results.</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const { preview: p, outcomes, saved } = upload;
  const open = (r) => r.category === 'eligible' && !r.pendingElsewhere && Boolean(upload.file) && (!outcomes[r.rowNumber] || outcomes[r.rowNumber] === 'refused');
  const groupable = (r) => open(r) && !r.requiresConfirmation;
  const all = p.rows.filter(groupable);
  const chosen = all.filter((r) => selected.has(r.rowNumber));
  const needsOwn = p.rows.filter((r) => open(r) && r.requiresConfirmation);
  const q = search.trim().toLowerCase();
  const keyed = p.rows.map((r) => ({ ...r, live: liveKey(r, outcomes) }));
  const liveCounts = keyed.reduce((acc, r) => { acc[r.live] = (acc[r.live] || 0) + 1; return acc; }, {});
  const rows = keyed.filter((r) => (category === 'all' || r.live === category) && (!q || `${r.collegeName} ${r.contactName} ${r.email}`.toLowerCase().includes(q)));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const cats = Object.entries(liveCounts).filter(([, n]) => n > 0);
  const blocked = running || capacity?.available === 0;
  const correctable = p.rows.filter((r) => CORRECTABLE.has(r.category)).length;
  const already = liveCounts.already_registered || 0;
  const outstanding = p.resumable?.outstanding || 0;
  const waitingElsewhere = liveCounts.pending_elsewhere || 0;
  const selectedOutside = chosen.filter((r) => !visible.some((v) => v.rowNumber === r.rowNumber)).length;
  const pageEligible = visible.filter(groupable);

  const toggle = (n, on) => setSelected((s) => { const next = new Set(s); if (on) next.add(n); else next.delete(n); return next; });
  const setFilter = (v) => { setCategory(v); setPage(1); };

  const start = async () => {
    const batch = saved || await api('/batches', { file: upload.file, requestKey: upload.requestKey });
    const list = confirm;
    setUpload((u) => ({ ...u, saved: batch }));
    setConfirm(null); setSelected(new Set());
    const byId = Object.fromEntries(list.map((r) => [batch.recordIds[r.rowNumber], r]));
    void onRun({
      batchId: batch.batch.id, file: upload.file, confirmed: list.length === 1 && list[0].requiresConfirmation,
      items: Object.entries(byId).map(([id, r]) => ({ id, collegeName: r.collegeName })),
      onResults: (results) => setUpload((u) => u && ({ ...u, outcomes: { ...u.outcomes, ...Object.fromEntries(results.map((x) => [byId[x.id].rowNumber, x.outcome])) } })),
    });
  };

  const action = (() => {
    if (capacity?.available === 0) return { kind: 'tracking', title: 'Today’s email allowance is used up', body: 'Registration, retry, resume and resend stay unavailable until the allowance resets. Tracking, history and export still work.' };
    if (p.resumable && !saved) {
      const update = p.resumable.needsUpdate || 0;
      return {
        kind: 'resume',
        title: outstanding ? `${plural(outstanding, 'registration')} waiting to continue` : 'Some colleges registered elsewhere',
        body: `${outstanding ? 'An earlier upload of this file has outstanding registrations. Resume that upload to continue only those original outstanding colleges. Newly eligible rows from a corrected file can be registered after that outstanding work is finished.' : 'An earlier upload of this file still has rows to close in Tracking.'}${update ? ` ${plural(update)} already registered elsewhere.` : ''}${already ? ` ${plural(already)} already registered. Their existing accounts will remain unchanged.` : ''}${all.length ? '' : ' No new registrations are currently eligible from this preview.'}`,
      };
    }
    if (chosen.length) return { kind: 'selected', title: `${plural(chosen.length)} selected`, body: selectedOutside ? `${selectedOutside} selected ${selectedOutside === 1 ? 'college is' : 'colleges are'} outside the current page or filter.` : 'Confirm to register the selected colleges.' };
    if (all.length) return { kind: 'all', title: `${plural(all.length)} ready to register`, body: already ? `${plural(already)} already registered. Their accounts are left unchanged.` : 'Confirm to create pending accounts and send verification emails.' };
    if (needsOwn.length) return { kind: 'individual', title: 'Individual confirmation required', body: 'Some colleges can only be registered one at a time after you confirm an earlier deleted account.' };
    if (correctable) return { kind: 'review', title: 'Review validation issues', body: 'Some Interested rows need missing or invalid details corrected before they can be registered.' };
    if (!p.counts.interested) return { kind: 'another', title: 'No Interested colleges', body: 'Only rows with Status set to “Interested” are eligible. Status is case-sensitive.' };
    if (saved) return { kind: 'tracking', title: 'This upload is saved', body: 'Open Tracking to follow registration, email and verification.' };
    if (already && !all.length) return { kind: 'tracking', title: 'All relevant colleges are already registered', body: 'Their existing accounts will remain unchanged.' };
    return { kind: 'another', title: 'Nothing to register from this preview', body: waitingElsewhere ? 'Matching colleges are already waiting in an earlier upload.' : 'Upload another list if you want to check a different file.' };
  })();

  return (
    <div className="flex flex-col gap-4">
      {picker}
      <Card>
        <CardHeader>
          <CardTitle className="break-all">{p.fileName}</CardTitle>
          {p.sheetName ? (
            <p className="m-0 text-sm break-words">
              <strong>Imported worksheet: {p.sheetName}</strong>
              {p.ignoredSheets.length ? ` · ${plural(p.ignoredSheets.length, 'other worksheet')} ignored (${p.ignoredSheets.join(', ')})` : ''}
            </p>
          ) : null}
          {p.ignoredColumns.length ? <CardDescription className="break-words">Ignored columns: {p.ignoredColumns.join(', ')}</CardDescription> : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="m-0 flex flex-wrap gap-x-8 gap-y-3">
            {[['Total rows', p.counts.total], ['Interested', p.counts.interested], ['Excluded', p.counts.excluded]].map(([k, v]) => (
              <div key={k}><dt className="text-muted-foreground text-sm">{k} (from file)</dt><dd className="m-0 text-2xl font-semibold tabular-nums">{v}</dd></div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            {cats.map(([k, n]) => (
              <button key={k} type="button" className="rounded-md focus-visible:ring-ring/50 focus-visible:ring-3" onClick={() => setFilter(k)} aria-pressed={category === k}>
                <StatusBadge tone={LIVE_TONES[k] || 'gray'}>{LIVE_LABELS[k] || k}: {n}</StatusBadge>
              </button>
            ))}
          </div>
          <Notice title={action.title}>{action.body}</Notice>
          <p className="text-muted-foreground m-0 text-sm">{FILE_REMINDER}</p>
          <div className="flex flex-wrap items-center gap-2">
            {action.kind === 'resume' ? (
              <>
                {outstanding ? <Button disabled={running} onClick={() => onResume({ batchId: p.resumable.batchId, fileName: p.fileName, file: upload.file })}>Resume earlier upload ({outstanding})</Button> : null}
                <Button variant="outline" onClick={() => onViewTracking(p.resumable.batchId)}>View earlier upload</Button>
              </>
            ) : null}
            {action.kind === 'selected' ? <Button disabled={blocked} onClick={() => setConfirm(chosen)}>Register selected ({chosen.length})</Button> : null}
            {action.kind === 'all' || action.kind === 'selected' ? <Button variant={action.kind === 'selected' ? 'outline' : 'default'} disabled={blocked || !all.length} onClick={() => setConfirm(all)}>Register all eligible ({all.length})</Button> : null}
            {action.kind === 'review' ? <Button variant="outline" onClick={() => setFilter(p.rows.find((r) => CORRECTABLE.has(r.category))?.category || 'all')}>Review validation issues</Button> : null}
            {action.kind === 'individual' ? <Button variant="outline" onClick={() => setFilter('eligible')}>Review relevant individual rows</Button> : null}
            {action.kind === 'tracking' ? <Button onClick={() => onViewTracking(saved?.batch?.id || p.resumable?.batchId)}>View in Tracking</Button> : null}
            {action.kind === 'another' ? <Button variant="outline" disabled={running} onClick={() => setUpload(null)}>Upload another list</Button> : null}
            {chosen.length ? <span className="text-muted-foreground text-sm">{plural(chosen.length)} selected{selectedOutside ? ` · ${selectedOutside} outside this page or filter` : ''}</span> : null}
            {all.length ? <Button size="sm" variant="ghost" onClick={() => setSelected(new Set([...selected, ...pageEligible.map((r) => r.rowNumber)]))}>Select all eligible on this page</Button> : null}
            {selected.size ? <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button> : null}
            <Button variant="ghost" disabled={running} onClick={() => setUpload(null)}>Close file</Button>
          </div>
        </CardContent>
      </Card>

      <DataTableToolbar search={search} onSearchChange={(v) => { setSearch(v); setPage(1); }} searchPlaceholder="Search college, contact, or email…"
        filter={category} onFilterChange={setFilter} filterLabel="Result"
        filterOptions={[{ value: 'all', label: 'All rows' }, ...cats.map(([k, n]) => ({ value: k, label: `${LIVE_LABELS[k] || k} (${n})` }))]}
        filteredCount={rows.length} totalCount={p.rows.length} hasActiveFilters={Boolean(search) || category !== 'all'}
        onClear={() => { setSearch(''); setCategory('all'); setPage(1); }} />

      <Card className="gap-0 py-0">
        <CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead className="pl-4"><span className="sr-only">Select</span></TableHead>
              {['Row', 'College', 'Result', 'Action', 'Contact', 'Email', 'Phone', 'Status', 'Password', 'Details'].map((h) => <TableHead key={h}>{h}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>
              {visible.map((r) => {
                const out = OUTCOMES[outcomes[r.rowNumber]];
                const name = r.collegeName || `row ${r.rowNumber}`;
                const live = r.live;
                return (
                  <TableRow key={r.rowNumber}>
                    <TableCell className="pl-4">{groupable(r) ? <Checkbox className="border-muted-foreground" aria-label={`Select ${name}`} checked={selected.has(r.rowNumber)} onCheckedChange={(v) => toggle(r.rowNumber, v)} /> : null}</TableCell>
                    <TableCell className="tabular-nums">{r.rowNumber}</TableCell>
                    <TableCell className="max-w-56 min-w-36 font-medium break-words whitespace-normal">{r.collegeName || '—'}</TableCell>
                    <TableCell><StatusBadge tone={out ? out[1] : r.requiresConfirmation ? 'amber' : LIVE_TONES[live]}>{out ? out[0] : LIVE_LABELS[live]}</StatusBadge></TableCell>
                    <TableCell>{open(r) ? <Button size="sm" variant="outline" disabled={blocked} aria-label={`Register ${name}`} onClick={() => setConfirm([r])}>Register</Button> : null}</TableCell>
                    <TableCell className="min-w-28 max-w-40 break-words whitespace-normal">{r.contactName || '—'}</TableCell>
                    <TableCell className="max-w-56 min-w-44 break-all whitespace-normal">{r.email || '—'}</TableCell>
                    <TableCell>{r.phone || '—'}</TableCell>
                    <TableCell className="max-w-32 break-words whitespace-normal">{r.status || '—'}</TableCell>
                    <TableCell>{r.passwordStatus ? <StatusBadge tone={r.passwordStatus === 'valid' ? 'green' : 'red'}>{PASSWORD_LABELS[r.passwordStatus]}</StatusBadge> : '—'}</TableCell>
                    <TableCell className="min-w-48 text-sm whitespace-normal">{[r.pendingElsewhere ? `Waiting in earlier upload, row ${r.pendingElsewhere.rowNumber}.` : '', r.message, r.warning].filter(Boolean).join(' ') || '—'}</TableCell>
                  </TableRow>
                );
              })}
              {!visible.length ? <TableRow><TableCell colSpan={11} className="text-muted-foreground h-24 text-center">No rows match your search or filter.</TableCell></TableRow> : null}
            </TableBody>
          </Table>
          <Pager page={current} pages={pages} total={rows.length} pageSize={PAGE_SIZE} onPage={setPage} />
        </CardContent>
      </Card>

      {confirm ? (
        <ConfirmDialog
          title={confirm.length === 1 ? `Register ${confirm[0].collegeName}?` : `Register ${plural(confirm.length)}?`}
          description={`This will register ${plural(confirm.length)}, including any selected colleges that are not on the current page. Each college gets a pending account and a verification email. You still approve them in Onboard colleges & employers.`}
          confirmLabel={`Register ${plural(confirm.length)}`} onConfirm={start} onClose={() => setConfirm(null)}>
          {confirm[0].requiresConfirmation ? <Notice title="An earlier account for this college was deleted">Confirm only if you want to create a new one.</Notice> : null}
          <AllowanceNote count={confirm.length} capacity={capacity} />
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
