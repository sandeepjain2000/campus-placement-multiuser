'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { allowanceText, api, FileInput, fileProblem, Notice, plural, when } from './shared';

export function Shell({ title, description, busy, onClose, children, footer, wide }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className={`max-h-[90vh] gap-4 overflow-y-auto ${wide ? 'sm:max-w-xl' : ''}`}>
        <DialogHeader>
          <DialogTitle className="pr-8 break-words">{title}</DialogTitle>
          <DialogDescription className="break-words">{description}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>{footer}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AllowanceNote({ count, capacity }) {
  if (!capacity) return null;
  const over = capacity.available != null && count > capacity.available;
  return (
    <Notice title={over ? `Only ${capacity.available} can be registered today` : 'Email allowance'}>
      {allowanceText(capacity)}{over ? ' The rest stay pending and can be resumed later.' : ''}
    </Notice>
  );
}

export function ConfirmDialog({ title, description, confirmLabel, onConfirm, onClose, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true); setError('');
    try { await onConfirm(); } catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <Shell title={title} description={description} busy={busy} onClose={onClose} footer={<>
      <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
      <Button disabled={busy} onClick={go}>{busy ? 'Working…' : confirmLabel}</Button>
    </>}>
      {children}
      {error ? <Notice error title={error} /> : null}
    </Shell>
  );
}

const ACTION_COPY = {
  register: ['Register', 'Register', 'A pending account is created and a verification email is sent.'],
  retry: ['Retry registration for', 'Retry', 'The earlier attempt did not create an account.'],
  reregister: ['Register again:', 'Register again', 'The earlier account was deleted. This creates a new pending account and sends a verification email.'],
};

/** One college. Asks for the file or a password unless the file is still open. */
export function CredentialDialog({ action, record, heldFile, capacity, onDone, onFailed, onClose }) {
  const [useHeld, setUseHeld] = useState(Boolean(heldFile));
  const [file, setFile] = useState(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [title, label, copy] = ACTION_COPY[action];
  const cred = useHeld ? { file: heldFile } : file ? { file } : password ? { password } : null;

  const go = async (e) => {
    e?.preventDefault();
    if (!cred || busy) return;
    setBusy(true); setError('');
    try {
      const confirmed = record.requiresConfirmation || action === 'reregister';
      let out;
      if (action === 'register') {
        const res = await api(`/batches/${record.batchId}/process`, { ...cred, recordIds: [record.id], confirmed });
        if (!res.results.length) throw new Error('Today’s email allowance for bulk registration is used up. Try again tomorrow.');
        out = res.results[0];
        if (out.outcome !== 'initiated' && out.outcome !== 'failed' && out.outcome !== 'already_registered') throw new Error(out.message);
      } else {
        out = await api(`/records/${record.id}/${action}`, { ...cred, confirmed });
      }
      setPassword('');
      onDone(out);
    } catch (err) {
      setError(err.message); setBusy(false);
      if (useHeld) setUseHeld(false);
      if (err.status && err.status !== 400) onFailed?.();
    }
  };

  return (
    <Shell title={`${title} ${record.collegeName}`} description={copy} busy={busy} onClose={onClose} footer={<>
      <Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
      <Button disabled={!cred || busy || capacity?.available === 0} onClick={go}>{busy ? 'Working…' : label}</Button>
    </>}>
      {record.requiresConfirmation ? <Notice title="An earlier account for this college was deleted">Confirm only if you want to create a new one.</Notice> : null}
      <AllowanceNote count={1} capacity={capacity} />
      {useHeld ? (
        <p className="m-0 break-words">The password comes from <strong>{heldFile.name}</strong>, which is still open on this page.</p>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={go} autoComplete="off">
          <Field>
            <FieldLabel htmlFor="bcr-password">Original password</FieldLabel>
            <Input id="bcr-password" type="password" autoComplete="new-password" value={password} disabled={busy || Boolean(file)} onChange={(e) => setPassword(e.target.value)} />
            <FieldDescription>Passwords are not kept. Enter the one from your file.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="bcr-one-file">Or choose the original file</FieldLabel>
            {file ? (
              <div className="flex items-center gap-2"><span className="min-w-0 break-all">{file.name}</span><Button type="button" size="sm" variant="ghost" onClick={() => setFile(null)}>Remove</Button></div>
            ) : (
              <FileInput id="bcr-one-file" disabled={busy} onFile={(f) => { const p = fileProblem(f); setError(p); if (!p) { setFile(f); setPassword(''); } }} />
            )}
          </Field>
        </form>
      )}
      {error ? <Notice error title={error} /> : null}
    </Shell>
  );
}

function RowList({ title, rows }) {
  if (!rows.length) return null;
  return (
    <div>
      <p className="m-0 mb-1 font-medium">{title} ({rows.length})</p>
      <ul className="m-0 max-h-40 list-none overflow-y-auto rounded-md border p-2">
        {rows.map((r) => <li key={r.id || r.rowNumber} className="py-0.5 break-words">Row {r.rowNumber}: {r.collegeName}{r.message ? <span className="text-muted-foreground"> — {r.message}</span> : null}</li>)}
      </ul>
    </div>
  );
}

export function ResumeDialog({ batchId, fileName, heldFile, onStart, onResolved, onClose }) {
  const [file, setFile] = useState(heldFile || null);
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(Boolean(heldFile));
  const [error, setError] = useState('');

  const compare = useCallback((f) => api(`/batches/${batchId}/reconcile`, { file: f })
    .then(setSummary, (e) => { setError(e.message); setFile(null); })
    .finally(() => setBusy(false)), [batchId]);
  useEffect(() => { if (heldFile) void compare(heldFile); }, [heldFile, compare]);
  const check = (f) => {
    const p = fileProblem(f);
    setSummary(null); setError(p); setFile(p ? null : f);
    if (p) return;
    setBusy(true);
    void compare(f);
  };

  const n = summary?.outstanding.length || 0;
  const resolvedOnly = Boolean(summary && !n && summary.nowRegistered);
  const facts = summary ? [
    ['Ready to continue', n], ['Completed, skipped', summary.completed], ['In progress, skipped', summary.inProgress],
    ['Now registered elsewhere, skipped', summary.nowRegistered], ['Need their own confirmation', summary.needsConfirmation],
    ['Excluded or already registered', summary.skipped],
  ].filter(([, v], i) => i < 2 || v > 0) : [];

  return (
    <Shell wide title="Resume registration" description={`Completed colleges in ${fileName} are skipped. Only outstanding ones continue.`} onClose={onClose} footer={<>
      <Button variant="outline" onClick={onClose}>Cancel</Button>
      {resolvedOnly ? (
        <Button disabled={busy} onClick={async () => { await api(`/batches/${batchId}/resolve`, {}); onResolved?.(); onClose(); }}>Update tracking</Button>
      ) : (
        <Button disabled={!n || busy || summary.capacity?.available === 0} title={summary?.capacity?.available === 0 ? 'Today’s email allowance is used up.' : undefined}
          onClick={() => onStart({ file, items: summary.outstanding })}>Resume {plural(n)}</Button>
      )}
    </>}>
      <Field>
        <FieldLabel htmlFor="bcr-resume-file">Original file</FieldLabel>
        <FileInput id="bcr-resume-file" disabled={busy} onFile={check} />
        <FieldDescription>{file ? `Using ${file.name}.` : 'Passwords are not kept, so the file is needed again.'} To type a password instead, use the action on a single row.</FieldDescription>
      </Field>
      {busy ? <p role="status" className="m-0">Comparing with earlier progress…</p> : null}
      {error ? <Notice error title={error} /> : null}
      {summary ? (
        <>
          <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
            {facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="m-0 text-right font-semibold tabular-nums">{v}</dd></div>)}
          </dl>
          <RowList title="Will continue" rows={summary.outstanding} />
          <RowList title="Cannot continue with this file" rows={summary.blocked} />
          <RowList title="Not part of this upload, ignored" rows={summary.unmatched} />
          {n ? <AllowanceNote count={n} capacity={summary.capacity} /> : resolvedOnly ? <Notice title="Some colleges registered elsewhere">Update tracking to close those outstanding rows. No account is created and no email is sent.</Notice> : <Notice title="Nothing in this file can be resumed." />}
        </>
      ) : null}
    </Shell>
  );
}

export function HistoryDialog({ record, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => { api(`/records/${record.id}`).then(setData, (e) => setError(e.message)); }, [record.id]);
  const timeline = data?.timeline || [];
  const loadOlder = async () => {
    if (!data?.historyCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const more = await api(`/records/${record.id}?historyBeforeId=${encodeURIComponent(data.historyCursor)}`);
      setData((prev) => {
        const seen = new Set((prev.timeline || []).map((e) => e.id));
        return { ...more, timeline: [...(prev.timeline || []), ...(more.timeline || []).filter((e) => !seen.has(e.id))] };
      });
      setError('');
    } catch (e) { setError(e.message); }
    setLoadingMore(false);
  };
  return (
    <Shell wide title={`History: ${record.collegeName || `Row ${record.rowNumber}`}`}
      description="Registration events for this college, newest first. Each line names the upload and row it belongs to."
      onClose={onClose} footer={<Button variant="outline" onClick={onClose}>Done</Button>}>
      {error ? <Notice error title={error} /> : !data ? <p role="status" className="m-0">Loading…</p> : !timeline.length ? (
        <p className="text-muted-foreground m-0">No registration history is available for this college yet.</p>
      ) : (
        <>
          <ol className="m-0 flex list-none flex-col divide-y p-0">
            {timeline.map((h) => (
              <li key={h.id} className="flex flex-col gap-1 py-2">
                <div className="flex flex-wrap justify-between gap-x-4">
                  <strong>{h.title}</strong>
                  <span className="text-muted-foreground">{[h.actor, h.at ? when(h.at) : ''].filter(Boolean).join(' · ')}</span>
                </div>
                <span className="text-muted-foreground text-sm">{h.detail}{h.late ? ' Arrived late, not applied.' : ''}</span>
              </li>
            ))}
          </ol>
          {data.timelineHasMore ? (
            <Button variant="outline" disabled={loadingMore} onClick={loadOlder}>{loadingMore ? 'Loading…' : 'Load older history'}</Button>
          ) : null}
        </>
      )}
    </Shell>
  );
}
