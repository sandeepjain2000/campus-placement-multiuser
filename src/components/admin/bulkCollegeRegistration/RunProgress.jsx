'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { Notice } from './shared';

export const OUTCOMES = {
  initiated: ['Registered', 'green'], failed: ['Failed', 'red'], refused: ['Not started', 'red'], already_registered: ['Already registered', 'indigo'],
  in_progress: ['In progress', 'blue'], skipped: ['Skipped', 'gray'], needs_confirmation: ['Needs confirmation', 'amber'], not_found: ['Not found', 'red'],
};
const ENDS = {
  capacity: 'Stopped because today’s email allowance is used up. The remaining colleges are pending. Resume them from Tracking after the allowance resets.',
  stopped: 'Stopped. The remaining colleges are pending and can be resumed from Tracking.',
  error: 'The run was interrupted. Check Tracking and resume the remaining colleges.',
};

export default function RunProgress({ run, onStop, onClose, onView }) {
  const done = run.results.length;
  const pct = run.total ? Math.round((done / run.total) * 100) : 0;
  const ok = run.results.filter((r) => r.outcome === 'initiated').length;
  return (
    <Card aria-live="polite">
      <CardHeader>
        <CardTitle>{run.end ? 'Registration run finished' : 'Registering colleges…'}</CardTitle>
        <CardDescription>{done} of {run.total} processed, {ok} registered.{run.end ? '' : ' Keep this page open.'}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div role="progressbar" aria-label="Registration progress" aria-valuemin={0} aria-valuemax={run.total} aria-valuenow={done} className="bg-muted h-2 overflow-hidden rounded-full">
          <div className="bg-primary h-full transition-all" style={{ width: `${pct}%` }} />
        </div>
        {ENDS[run.end] ? <Notice error={run.end === 'error'} title={ENDS[run.end]}>{run.error}</Notice> : null}
        {done ? (
          <ul className="m-0 max-h-64 list-none divide-y overflow-y-auto p-0 text-sm">
            {run.results.map((r) => {
              const [label, tone] = OUTCOMES[r.outcome] || [r.outcome, 'gray'];
              const mail = r.outcome === 'initiated' ? (r.emailStatus === 'sent' ? 'Email sent' : r.emailStatus === 'unknown' ? 'Email unconfirmed' : 'Email failed') : r.outcome === 'failed' ? 'Email not sent' : '';
              const warn = r.outcome === 'initiated' && r.emailStatus !== 'sent';
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
                  <StatusBadge tone={warn ? 'amber' : tone}>{label}</StatusBadge>
                  {mail ? <StatusBadge tone={r.emailStatus === 'sent' ? 'green' : 'amber'}>{mail}</StatusBadge> : null}
                  <span className="font-medium break-words">{run.names[r.id]}</span>
                  <span className="text-muted-foreground">{r.message}</span>
                </li>
              );
            })}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {run.end ? (
            <>
              <Button size="sm" onClick={onView}>View in Tracking</Button>
              <Button size="sm" variant="outline" onClick={onClose}>Dismiss</Button>
            </>
          ) : (
            <Button size="sm" variant="outline" disabled={run.stopping} onClick={onStop}>{run.stopping ? 'Stopping after this group…' : 'Stop after this group'}</Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
