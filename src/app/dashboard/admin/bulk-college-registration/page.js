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
  const [trackingReset, setTrackingReset] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');
  const [lastRefreshed, setLastRefreshed] = useState(null);
  const [upload, setUpload] = useState(null);
  const [held, setHeld] = useState(null);
  const [resume, setResume] = useState(null);
  const [run, setRun] = useState(null);
  const stop = useRef(false);
  const recordsWait = useRef(null);
  const refreshSeq = useRef(0);
  const versionRef = useRef(0);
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

  const waitForRecords = (need) => new Promise((resolve) => { recordsWait.current = { need, resolve }; });
  const onRecordsSettled = useCallback((settledVersion) => {
    if (recordsWait.current && recordsWait.current.need === settledVersion) {
      recordsWait.current.resolve();
      recordsWait.current = null;
    }
  }, []);

  const refresh = async () => {
    const seq = ++refreshSeq.current;
    setRefreshing(true); setRefreshError('');
    const need = versionRef.current + 1;
    versionRef.current = need;
    const recordsDone = waitForRecords(need);
    setVersion(need);
    const next = await load();
    await recordsDone;
    if (seq !== refreshSeq.current) return next;
    if (!next) { setRefreshError('Tracking could not be refreshed.'); setRefreshing(false); return null; }
    const waiting = (id) => (next.outstandingBatches || next.batches).find((b) => b.id === id)?.outstanding > 0;
    setHeld((h) => (h && waiting(h.batchId) ? h : null));
    setUpload((u) => {
      if (!u?.saved || waiting(u.saved.batch.id)) return u;
      const left = u.preview.rows.some((r) => r.category === 'eligible' && !r.pendingElsewhere && !u.outcomes[r.rowNumber]);
      return left ? u : { ...u, file: null };
    });
    setLastRefreshed(new Date().toISOString());
    setRefreshing(false);
    return next;
  };

  const openTracking = ({ batch = 'all', reset = false } = {}) => {
    if (reset) {
      setBatchId(batch);
      setTrackingReset((n) => n + 1);
    } else if (batch !== 'all') setBatchId(batch);
    setTab('tracking');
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

  const savedId = upload?.saved?.batch?.id;
  const earlierId = upload?.preview?.resumable?.batchId;
  const nav = [];
  if (tab === 'upload') {
    if (run?.end) nav.push({ label: 'View in Tracking', go: () => openTracking({ batch: run.batchId, reset: true }) });
    else if (savedId) nav.push({ label: 'View in Tracking', go: () => openTracking({ batch: savedId, reset: true }) });
    else if (earlierId) nav.push({ label: 'View earlier upload', go: () => openTracking({ batch: earlierId, reset: true }) });
    else if (upload) nav.push({ label: 'Go to Tracking', go: () => openTracking({ batch: 'all', reset: true }) });
  }

  return (
    <div className="animate-fadeIn flex min-w-0 flex-col gap-4 pb-8">
      {header}
      {error ? <Notice error title={error.message} /> : null}
      {refreshError ? <Notice error title={refreshError} /> : null}
      <Notice error={info.capacity.available === 0} title={info.capacity.available === 0 ? 'Today’s allowance is used up' : 'Email allowance'}>{allowanceText(info.capacity)}</Notice>
      {run ? (
        <RunProgress run={run} onStop={() => { stop.current = true; setRun((r) => ({ ...r, stopping: true })); }} onClose={() => setRun(null)}
          onView={() => { openTracking({ batch: run.batchId, reset: true }); setRun(null); }} />
      ) : null}
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-4">
        <div className="bg-background/95 sticky top-16 z-30 flex flex-wrap items-center justify-between gap-2 py-2 backdrop-blur">
          <TabsList>
            <TabsTrigger value="upload" className="px-3">Upload</TabsTrigger>
            <TabsTrigger value="tracking" className="px-3">Tracking</TabsTrigger>
          </TabsList>
          <div className="flex flex-wrap gap-2">
            {nav.map((item) => <Button key={item.label} size="sm" variant="outline" onClick={item.go}>{item.label}</Button>)}
          </div>
        </div>
        <TabsContent value="upload" keepMounted className="data-hidden:hidden">
          <UploadPanel upload={upload} setUpload={setUpload} capacity={info.capacity} running={running} onRun={startRun} onResume={setResume}
            onViewTracking={(id) => openTracking({ batch: id || 'all', reset: true })} />
        </TabsContent>
        <TabsContent value="tracking" keepMounted className="data-hidden:hidden">
          <TrackingPanel key={trackingReset} batchId={batchId} setBatchId={setBatchId} batches={info.batches} outstandingBatches={info.outstandingBatches || []}
            batchMeta={info} capacity={info.capacity} version={version}
            running={running} heldFileFor={heldFileFor} onChanged={refresh} onResume={setResume} onUpload={() => setTab('upload')}
            refreshing={refreshing} lastRefreshed={lastRefreshed} onRecordsSettled={onRecordsSettled} />
        </TabsContent>
      </Tabs>
      {resume ? (
        <ResumeDialog batchId={resume.batchId} fileName={resume.fileName} heldFile={resume.file} onClose={() => setResume(null)}
          onResolved={refresh}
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
