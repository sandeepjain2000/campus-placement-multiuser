'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { Check, X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import AdminFilterSelect from '@/components/AdminFilterSelect';
import { useToast } from '@/components/ToastProvider';

const MODE_ITEMS = [
  { label: 'Off', value: 'off' },
  { label: 'In-app only', value: 'in_app' },
  { label: 'In-app and email', value: 'in_app_and_email' },
];

const KIND_LABEL = {
  drive: 'Drive', internship: 'Internship', project: 'Project', hackathon: 'Hackathon', alumni_job: 'Alumni job',
};

/** Plain-language reason a cutover rule left an opportunity out. */
export function skipReasonLabel(reason) {
  const r = String(reason || '');
  if (r === 'predates_activation') return 'Published before alerts were switched on for this campus';
  if (r === 'approved_before_activation') return 'Approved before alerts were switched on';
  if (r.startsWith('prior_visibility_evidence')) return 'Students had already seen or acted on it';
  if (r === 'not_open') return 'No longer open when it was approved';
  if (r === 'tie_up_inactive') return 'Employer partnership was not active';
  if (r === 'drive_date_passed') return 'The drive date had passed';
  return 'Left out to avoid repeating an old alert';
}

async function fetcher(url) {
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not load job alert settings.');
  return data;
}

function Ready({ ok, yes = 'Ready', no = 'Missing' }) {
  return (
    <StatusBadge tone={ok ? 'green' : 'red'}>
      {ok ? <Check aria-hidden className="mr-1 size-3" /> : <X aria-hidden className="mr-1 size-3" />}
      {ok ? yes : no}
    </StatusBadge>
  );
}

function formatDate(value) {
  if (!value) return 'Not switched on';
  try { return new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' }); } catch { return ''; }
}

export default function JobAlertsSettingsTab() {
  const { addToast } = useToast();
  const { data, error, isLoading, mutate } = useSWR('/api/admin/job-alerts', fetcher, { revalidateOnFocus: false });
  const [busy, setBusy] = useState('');
  const [pilotEmail, setPilotEmail] = useState('');

  const act = async (key, body, success) => {
    setBusy(key);
    try {
      const res = await fetch('/api/admin/job-alerts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not save the change.');
      await mutate(json, { revalidate: false });
      if (success) addToast(success, 'success');
      return true;
    } catch (e) {
      addToast(e.message || 'Could not save the change.', 'warning');
      return false;
    } finally {
      setBusy('');
    }
  };

  if (isLoading) {
    return <Card aria-busy="true"><CardHeader><CardTitle>Job alerts</CardTitle><CardDescription>Loading…</CardDescription></CardHeader></Card>;
  }
  if (error || !data) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{error?.message || 'Could not load job alert settings.'}</AlertDescription>
      </Alert>
    );
  }

  const { readiness, platformEmailEnabled, campuses, pilot, recentSkipped, maxPilotRecipients } = data;
  const canTurnOnEmail = readiness.migration133 && readiness.migration134 && readiness.providerConfigured;

  return (
    <div className="flex flex-col gap-6" data-testid="job-alerts-settings">
      <Card>
        <CardHeader>
          <CardTitle>Job alerts</CardTitle>
          <CardDescription>
            When a college approves a drive, internship, project, hackathon or alumni job, eligible students get an
            alert. Each campus is switched on separately and starts Off. Switching a campus on never creates alerts
            for anything approved earlier.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <dt className="text-sm">Job alert tables (migration 134)</dt>
            <dd><Ready ok={readiness.migration134} /></dd>
            <dt className="text-sm">Email capacity tables (migration 133)</dt>
            <dd><Ready ok={readiness.migration133} /></dd>
            <dt className="text-sm">Approved email provider is set up on this server</dt>
            <dd><Ready ok={readiness.providerConfigured} yes="Set up" no="Not set up" /></dd>
            <dt className="text-sm">This server is allowed to send job alert email</dt>
            <dd><Ready ok={readiness.runtimeEmailAllowed} yes="Allowed" no="No, only the live site sends" /></dd>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Alert email</CardTitle>
          <CardDescription>
            One switch for the whole platform. It stays off until the owner confirms the email provider can be used for
            these messages. Turning it off is the emergency stop: it takes effect on the next send, on every server.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4">
          <StatusBadge tone={platformEmailEnabled ? 'green' : 'gray'}>
            {platformEmailEnabled ? 'Email is on' : 'Email is off'}
          </StatusBadge>
          {platformEmailEnabled ? (
            <Button
              type="button"
              variant="destructive"
              disabled={busy === 'switch'}
              onClick={() => act('switch', { action: 'set_email_switch', enabled: false }, 'Alert email is off.')}
            >
              Turn off email now
            </Button>
          ) : (
            <Button
              type="button"
              disabled={!canTurnOnEmail || busy === 'switch'}
              onClick={() => {
                if (!window.confirm('Turn on job alert email for the platform? Only campuses set to In-app and email, and only confirmed recipients, will receive anything.')) return;
                act('switch', { action: 'set_email_switch', enabled: true }, 'Alert email is on.');
              }}
            >
              Turn on email
            </Button>
          )}
          {!platformEmailEnabled && !canTurnOnEmail ? (
            <p className="text-sm text-muted-foreground">It cannot be turned on until the tables and the provider above are ready.</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Campuses</CardTitle>
          <CardDescription>
            Off: nothing new. In-app only: targeted alerts replace the old announcement for that campus. In-app and
            email: also email confirmed recipients, when the platform email switch is on.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campus</TableHead>
                <TableHead className="min-w-[11rem]">Mode</TableHead>
                <TableHead>Switched on</TableHead>
                <TableHead>Last 30 days</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campuses.length === 0 ? (
                <TableRow><TableCell colSpan={4} className="text-muted-foreground">No campuses yet.</TableCell></TableRow>
              ) : campuses.map((c) => (
                <TableRow key={c.tenantId}>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell>
                    <AdminFilterSelect
                      aria-label={`Job alert mode for ${c.name}`}
                      items={MODE_ITEMS}
                      value={c.mode}
                      disabled={busy === `mode:${c.tenantId}`}
                      onValueChange={(next) => {
                        if (next === c.mode) return;
                        act(`mode:${c.tenantId}`, { action: 'set_mode', tenantId: c.tenantId, mode: next }, `${c.name}: ${MODE_ITEMS.find((m) => m.value === next)?.label}.`);
                      }}
                    />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(c.activatedAt)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {`${c.events30d.done || 0} alerted, ${c.events30d.skipped || 0} left out, ${c.events30d.error || 0} failed`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Email pilot recipients</CardTitle>
          <CardDescription>
            For now, alert email goes only to recipients you have confirmed here, at their sign-in address. Confirm only
            a genuine mailbox that you know someone monitors. Up to {maxPilotRecipients} recipients.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <Alert>
            <AlertTitle>Why only confirmed recipients</AlertTitle>
            <AlertDescription>
              A verified sign-in does not prove the mailbox belongs to the student, because colleges create many accounts
              for them. Do not confirm test, demo or made-up addresses.
            </AlertDescription>
          </Alert>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Recipient</TableHead>
                <TableHead>Campus</TableHead>
                <TableHead>Confirmed</TableHead>
                <TableHead>Email alerts</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pilot.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-muted-foreground">No recipients confirmed yet.</TableCell></TableRow>
              ) : pilot.map((p) => (
                <TableRow key={p.userId}>
                  <TableCell>
                    <span className="font-medium">{p.name || 'Student'}</span>{' '}
                    <span className="text-muted-foreground">{p.maskedEmail}</span>
                    {!p.addressStillMatches ? <StatusBadge tone="amber" className="ml-2">Sign-in email changed</StatusBadge> : null}
                  </TableCell>
                  <TableCell>{p.campus || '-'}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(p.confirmedAt)}</TableCell>
                  <TableCell>{p.optedIn ? 'On' : 'Off'}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button" variant="outline" size="sm" disabled={busy === `rm:${p.userId}`}
                      onClick={() => act(`rm:${p.userId}`, { action: 'remove_pilot', userId: p.userId }, 'Recipient removed.')}
                    >
                      Remove
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await act('add', { action: 'confirm_pilot', email: pilotEmail.trim() }, 'Recipient confirmed.');
              if (ok) setPilotEmail('');
            }}
          >
            <FieldGroup className="flex-1">
              <Field>
                <FieldLabel htmlFor="job-alert-pilot-email">Sign-in email of a student or alumnus</FieldLabel>
                <Input
                  id="job-alert-pilot-email" type="email" autoComplete="off" value={pilotEmail} placeholder="name@example.com"
                  onChange={(e) => setPilotEmail(e.target.value)} required
                />
                <FieldDescription>The exact address they sign in with. It is not stored; only a one-way check of it is.</FieldDescription>
              </Field>
            </FieldGroup>
            <Button type="submit" disabled={busy === 'add' || !pilotEmail.trim() || pilot.length >= maxPilotRecipients}>
              Confirm recipient
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Opportunities left out</CardTitle>
          <CardDescription>
            To avoid repeating an alert students may already have seen, an approval is skipped when we cannot show it is
            new to the campus. These are the latest ones. Skipping can leave out an opportunity that was genuinely new.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campus</TableHead><TableHead>Type</TableHead><TableHead>Title</TableHead><TableHead>Why</TableHead><TableHead>When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentSkipped.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-muted-foreground">Nothing has been left out.</TableCell></TableRow>
              ) : recentSkipped.map((s) => (
                <TableRow key={`${s.tenantId}:${s.opportunityId}`}>
                  <TableCell>{s.campus}</TableCell>
                  <TableCell>{KIND_LABEL[s.kind] || s.kind}</TableCell>
                  <TableCell className="font-medium">{s.title || 'Untitled'}</TableCell>
                  <TableCell>{skipReasonLabel(s.reason)}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(s.at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
