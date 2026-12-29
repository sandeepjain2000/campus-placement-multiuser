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
import { API, api, DownloadLink, FILE_REMINDER, FileInput, fileProblem, Notice, Pager, plural, when } from './shared';

/** `upload` = { file, preview, requestKey, saved, outcomes } lives in page memory only. */
export default function UploadPanel({ upload, setUpload, capacity, running, onRun, onResume }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(() => new Set());
  const [confirm, setConfirm] = useState(null);

  const choose = async (file) => {
    setUpload(null); setSelected(new Set()); setSearch(''); setCategory('all'); setPage(1);
    const problem = fileProblem(file);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const preview = await api('/preview', { file });
      setUpload({ file, preview, requestKey: crypto.randomUUID(), saved: null, outcomes: {} });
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
            .csv, .xls or .xlsx up to 2 MB, 1,000 rows and 200 eligible colleges. Only rows with Status exactly “Interested” are registered.
            Each college needs its own password of at least 10 characters with upper and lower case letters, a number and a special character.
          </FieldDescription>
        </Field>
        {busy ? <p role="status" className="m-0 text-sm">Checking the file…</p> : null}
        {error ? <Notice error title="This file could not be used">{error}</Notice> : null}
      </CardContent>
    </Card>
  );
  if (!upload) return picker;

  const { preview: p, outcomes, saved } = upload;
  const open = (r) => r.category === 'eligible' && Boolean(upload.file) && (!outcomes[r.rowNumber] || outcomes[r.rowNumber] === 'refused');
  const groupable = (r) => open(r) && !r.requiresConfirmation;
  const all = p.rows.filter(groupable);
  const chosen = all.filter((r) => selected.has(r.rowNumber));
  const q = search.trim().toLowerCase();
  const rows = p.rows.filter((r) => (category === 'all' || r.category === category) && (!q || `${r.collegeName} ${r.contactName} ${r.email}`.toLowerCase().includes(q)));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const cats = Object.entries(p.counts.categories).filter(([, n]) => n > 0);
  const blocked = running || capacity?.available === 0;

  const toggle = (n, on) => setSelected((s) => { const next = new Set(s); if (on) next.add(n); else next.delete(n); return next; });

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
              <div key={k}><dt className="text-muted-foreground text-sm">{k}</dt><dd className="m-0 text-2xl font-semibold tabular-nums">{v}</dd></div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            {cats.map(([k, n]) => <StatusBadge key={k} tone={CATEGORY_TONES[k]}>{CATEGORY_LABELS[k]}: {n}</StatusBadge>)}
          </div>
          {p.previousAt && !saved ? <Notice title="Some of this data was processed before">Last processed {when(p.previousAt)}. Colleges that already exist are not registered again.</Notice> : null}
          {p.resumable && !saved ? (
            <Notice title={`An earlier upload of this file has ${plural(p.resumable.outstanding)} outstanding`}>
              <p>Resume it to keep one history for each college.</p>
              <Button size="sm" className="mt-2" disabled={running} onClick={() => onResume({ batchId: p.resumable.batchId, fileName: p.fileName, file: upload.file })}>Resume earlier upload</Button>
            </Notice>
          ) : null}
          {p.counts.categories.already_registered ? <Notice title={`${plural(p.counts.categories.already_registered)} already registered`}>Their accounts are left unchanged.</Notice> : null}
          {!p.counts.categories.eligible ? <Notice title="No colleges in this file can be registered">Correct the problems below and upload the file again.</Notice> : null}
          <p className="text-muted-foreground m-0 text-sm">{FILE_REMINDER}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={blocked || !chosen.length} onClick={() => setConfirm(chosen)}>Register selected ({chosen.length})</Button>
            <Button variant="outline" disabled={blocked || !all.length} onClick={() => setConfirm(all)}>Register all eligible ({all.length})</Button>
            <Button variant="ghost" disabled={running} onClick={() => setUpload(null)}>Close file</Button>
          </div>
        </CardContent>
      </Card>

      <DataTableToolbar search={search} onSearchChange={(v) => { setSearch(v); setPage(1); }} searchPlaceholder="Search college, contact, or email…"
        filter={category} onFilterChange={(v) => { setCategory(v); setPage(1); }} filterLabel="Result"
        filterOptions={[{ value: 'all', label: 'All rows' }, ...cats.map(([k, n]) => ({ value: k, label: `${CATEGORY_LABELS[k]} (${n})` }))]}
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
                return (
                  <TableRow key={r.rowNumber}>
                    <TableCell className="pl-4">{groupable(r) ? <Checkbox className="border-muted-foreground" aria-label={`Select ${name}`} checked={selected.has(r.rowNumber)} onCheckedChange={(v) => toggle(r.rowNumber, v)} /> : null}</TableCell>
                    <TableCell className="tabular-nums">{r.rowNumber}</TableCell>
                    <TableCell className="max-w-56 min-w-36 font-medium break-words whitespace-normal">{r.collegeName || '—'}</TableCell>
                    <TableCell><StatusBadge tone={out ? out[1] : r.requiresConfirmation ? 'amber' : CATEGORY_TONES[r.category]}>{out ? out[0] : CATEGORY_LABELS[r.category]}</StatusBadge></TableCell>
                    <TableCell>{open(r) ? <Button size="sm" variant="outline" disabled={blocked} aria-label={`Register ${name}`} onClick={() => setConfirm([r])}>Register</Button> : null}</TableCell>
                    <TableCell className="min-w-28 max-w-40 break-words whitespace-normal">{r.contactName || '—'}</TableCell>
                    <TableCell className="max-w-56 min-w-44 break-all whitespace-normal">{r.email || '—'}</TableCell>
                    <TableCell>{r.phone || '—'}</TableCell>
                    <TableCell className="max-w-32 break-words whitespace-normal">{r.status || '—'}</TableCell>
                    <TableCell>{r.passwordStatus ? <StatusBadge tone={r.passwordStatus === 'valid' ? 'green' : 'red'}>{PASSWORD_LABELS[r.passwordStatus]}</StatusBadge> : '—'}</TableCell>
                                        <TableCell className="min-w-48 text-sm whitespace-normal">{[r.message, r.warning].filter(Boolean).join(' ') || '—'}</TableCell>
                                      </TableRow>
                );
              })}
              {!visible.length ? <TableRow><TableCell colSpan={11} className="text-muted-foreground h-24 text-center">No rows match your search or filter.</TableCell></TableRow> : null}
            </TableBody>
          </Table>
          <Pager page={current} pages={pages} total={rows.length} onPage={setPage} />
        </CardContent>
      </Card>

      {confirm ? (
        <ConfirmDialog
          title={confirm.length === 1 ? `Register ${confirm[0].collegeName}?` : `Register ${plural(confirm.length)}?`}
          description="Each college gets a pending account and a verification email. You still approve them in Onboard colleges & employers."
          confirmLabel={`Register ${plural(confirm.length)}`} onConfirm={start} onClose={() => setConfirm(null)}>
          {confirm[0].requiresConfirmation ? <Notice title="An earlier account for this college was deleted">Confirm only if you want to create a new one.</Notice> : null}
          <AllowanceNote count={confirm.length} capacity={capacity} />
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
