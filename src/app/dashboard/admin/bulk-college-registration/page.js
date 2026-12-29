'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ResumeDialog } from '@/components/admin/bulkCollegeRegistration/Dialogs';
import RunProgress from '@/components/admin/bulkCollegeRegistration/RunProgress';
import TrackingPanel from '@/components/admin/bulkCollegeRegistration/TrackingPanel';
import UploadPanel from '@/components/admin/bulkCollegeRegistration/UploadPanel';
import { allowanceText, api, Notice, runGroups } from '@/components/admin/bulkCollegeRegistration/shared';
import { Button, buttonVariants } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function BulkCollegeRegistrationPage() {
  const [tab, setTab] = useState('upload');
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);
  const [batchId, setBatchId] = useState('all');
  // Uploaded files hold passwords, so they stay in this component's memory only.
  const [upload, setUpload] = useState(null);
  const [held, setHeld] = useState(null); // { batchId, file } from a resume
  const [resume, setResume] = useState(null);
  const [run, setRun] = useState(null);
  const stop = useRef(false);
  const running = Boolean(run && !run.end);

  const load = useCallback(() => api('/batches').then(
    (next) => { setInfo(next); setError(null); return next; },
    (e) => { setError(e); return null; },
  ), []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => { stop.current = true; }, []);
  useEffect(() => {
    if (!running) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  const refresh = async () => {
    setVersion((v) => v + 1);
    const next = await load();
    if (!next) return;
    const waiting = (id) => next.batches.find((b) => b.id === id)?.outstanding > 0;
    setHeld((h) => (h && waiting(h.batchId) ? h : null));
    setUpload((u) => {
      if (!u?.saved || waiting(u.saved.batch.id)) return u;
      const left = u.preview.rows.some((r) => r.category === 'eligible' && !u.outcomes[r.rowNumber]);
      return left ? u : { ...u, file: null };
    });
  };

  const heldFileFor = (id) => (held?.batchId === id ? held.file : upload?.saved?.batch.id === id ? upload.file : null);

  const startRun = async ({ batchId: id, file, items, resume: isResume, confirmed, onResults }) => {
    stop.current = false;
    setRun({ batchId: id, total: items.length, results: [], names: Object.fromEntries(items.map((i) => [i.id, i.collegeName])), end: null });
    let end; let message = '';
    try {
      end = await runGroups({
        batchId: id, file, ids: items.map((i) => i.id), resume: isResume, confirmed, shouldStop: () => stop.current,
        onGroup: (out) => {
          setRun((r) => ({ ...r, results: [...r.results, ...out.results] }));
          setInfo((i) => ({ ...i, capacity: out.capacity }));
          onResults?.(out.results);
        },
      });
    } catch (e) { end = 'error'; message = e.message; }
    setRun((r) => ({ ...r, end, error: message }));
    await refresh();
  };

  const header = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="m-0 text-2xl font-semibold tracking-tight">Bulk College Registration</h1>
        <p className="text-muted-foreground mt-1 mb-0 text-sm">Register interested colleges from a spreadsheet and follow their progress.</p>
      </div>
      <Link className={buttonVariants({ size: 'sm', variant: 'outline' })} href="/dashboard/admin/pending-registrations">Onboard colleges & employers</Link>
    </div>
  );

  if (!info) {
    return (
      <div className="animate-fadeIn flex flex-col gap-4 pb-8">
        {header}
        {error ? (
          <>
            <Notice error title={error.code === 'unavailable' ? 'Not available yet' : 'This page could not be loaded'}>{error.message}</Notice>
            <div><Button variant="outline" onClick={load}>Try again</Button></div>
          </>
        ) : <p role="status" className="text-muted-foreground text-sm">Loading…</p>}
      </div>
    );
  }

  return (
    <div className="animate-fadeIn flex min-w-0 flex-col gap-4 pb-8">
      {header}
      {error ? <Notice error title={error.message} /> : null}
      <Notice error={info.capacity.available === 0} title={info.capacity.available === 0 ? 'Today’s allowance is used up' : 'Email allowance'}>{allowanceText(info.capacity)}</Notice>
      {run ? (
        <RunProgress run={run} onStop={() => { stop.current = true; setRun((r) => ({ ...r, stopping: true })); }} onClose={() => setRun(null)}
          onView={() => { setBatchId(run.batchId); setTab('tracking'); setRun(null); }} />
      ) : null}
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-4">
        <TabsList>
          <TabsTrigger value="upload" className="px-3">Upload</TabsTrigger>
          <TabsTrigger value="tracking" className="px-3">Tracking</TabsTrigger>
        </TabsList>
        <TabsContent value="upload" keepMounted className="data-hidden:hidden">
          <UploadPanel upload={upload} setUpload={setUpload} capacity={info.capacity} running={running} onRun={startRun} onResume={setResume} />
        </TabsContent>
        <TabsContent value="tracking">
          <TrackingPanel batchId={batchId} setBatchId={setBatchId} batches={info.batches} capacity={info.capacity} version={version}
            running={running} heldFileFor={heldFileFor} onChanged={refresh} onResume={setResume} onUpload={() => setTab('upload')} />
        </TabsContent>
      </Tabs>
      {resume ? (
        <ResumeDialog batchId={resume.batchId} fileName={resume.fileName} heldFile={resume.file} onClose={() => setResume(null)}
          onStart={({ file, items }) => {
            setResume(null);
            setHeld({ batchId: resume.batchId, file });
            if (upload?.file === file) setUpload(null);
            void startRun({ batchId: resume.batchId, file, items, resume: true });
          }} />
      ) : null}
    </div>
  );
}
