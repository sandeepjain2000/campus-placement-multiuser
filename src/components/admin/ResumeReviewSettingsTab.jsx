'use client';

/**
 * SuperAdmin "CV review" tab on Platform Settings (requirements R12, design §15.4).
 * Mounted only while the tab is open (Tabs panels unmount when hidden), so nothing here loads with the
 * General tab. Has its own Save: the page's "Save settings" button never writes these values.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CircleCheck, CircleOff, Info } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { RESUME_REVIEW_SETTINGS_RANGES, validateResumeReviewSettingsInput } from '@/lib/resumeReview/adminSettings';

const SETTINGS_URL = '/api/admin/settings/resume-review';
const USAGE_URL = '/api/admin/resume-review/usage';

const ALLOWANCES = [
  { key: 'localPerHour', id: 'rr-local-hour', label: 'Local reviews per hour', range: 'perHour' },
  { key: 'localPerDay', id: 'rr-local-day', label: 'Local reviews per day', range: 'perDay' },
  { key: 'aiPerHour', id: 'rr-ai-hour', label: 'AI reviews per hour', range: 'perHour' },
  { key: 'aiPerDay', id: 'rr-ai-day', label: 'AI reviews per day', range: 'perDay' },
];

const fmt = (n) => Number(n || 0).toLocaleString('en-IN');

function toForm(settings) {
  return {
    enabled: Boolean(settings?.enabled),
    aiEnabled: Boolean(settings?.aiEnabled),
    localPerHour: String(settings?.localPerHour ?? ''),
    localPerDay: String(settings?.localPerDay ?? ''),
    aiPerHour: String(settings?.aiPerHour ?? ''),
    aiPerDay: String(settings?.aiPerDay ?? ''),
    aiDailyTokenBudget: settings?.aiDailyTokenBudget == null ? '' : String(settings.aiDailyTokenBudget),
  };
}

const sameForm = (a, b) => Object.keys(a).every((k) => a[k] === b[k]);

function ToggleField({ id, label, description, checked, onCheckedChange, disabled }) {
  return (
    <Field orientation="horizontal" data-disabled={disabled ? 'true' : undefined}>
      <div className="flex flex-1 flex-col gap-1">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {description ? <FieldDescription>{description}</FieldDescription> : null}
      </div>
      <Checkbox id={id} checked={Boolean(checked)} onCheckedChange={onCheckedChange} disabled={disabled} />
    </Field>
  );
}

function StatusLine({ testId, label, on, reasons }) {
  const Icon = on ? CircleCheck : CircleOff;
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{label}</span>
        <StatusBadge tone={on ? 'green' : 'gray'} className="gap-1">
          <Icon aria-hidden="true" className="size-3" />
          {on ? 'On' : 'Off'}
        </StatusBadge>
      </div>
      {!on && reasons?.length ? (
        <ul className="text-muted-foreground m-0 flex list-disc flex-col gap-1 pl-5 text-sm">
          {reasons.map((r) => (
            <li key={r.code}>{r.text}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ActivityTable({ usage }) {
  const s = usage.summary;
  const rows = [
    ['Local reviews', fmt(s.reviewsLocal)],
    ['AI reviews', fmt(s.reviewsAi)],
    ['Saved reviews reopened', fmt(s.reused)],
    ['AI requests sent', fmt(s.aiRequests)],
    ['AI requests that failed', fmt(s.providerFailures)],
    ['AI tokens (prompt / completion)', `${fmt(s.promptTokens)} / ${fmt(s.completionTokens)}`],
    ['Estimated AI cost (USD)', `$${Number(s.estimatedCostUsd || 0).toFixed(4)}`],
    ['Refused: allowance reached', fmt(s.refusals.rateLimited)],
    ['Refused: daily token budget reached', fmt(s.refusals.budget)],
    ['Refused: review already running', fmt(s.refusals.inProgress)],
    ['AI busy or unusable answer', fmt(s.refusals.aiBusy + s.refusals.aiInvalidOutput)],
    ['CVs that could not be read', fmt(Object.values(s.extractionFailures).reduce((a, b) => a + b, 0))],
  ];
  return (
    <Table data-testid="rr-activity-table">
      <TableHeader>
        <TableRow>
          <TableHead>Activity</TableHead>
          <TableHead className="text-right">Last {usage.days} days</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(([label, value]) => (
          <TableRow key={label}>
            <TableCell>{label}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">{value}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default function ResumeReviewSettingsTab() {
  const [view, setView] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState(null);
  const [days, setDays] = useState(7);
  const [usage, setUsage] = useState(null);
  const [usageError, setUsageError] = useState('');
  const [noticeBusy, setNoticeBusy] = useState('');
  const [noticeConfirm, setNoticeConfirm] = useState(null);
  const [noticeMessage, setNoticeMessage] = useState(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch(SETTINGS_URL, { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || 'Could not load CV review settings.');
        if (!live) return;
        setView(json);
        setForm(toForm(json.settings));
      } catch (e) {
        if (live) setLoadError(e.message || 'Could not load CV review settings.');
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    setUsage(null);
    setUsageError('');
    (async () => {
      try {
        const res = await fetch(`${USAGE_URL}?days=${days}`, { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || 'Could not load activity.');
        if (live) setUsage(json);
      } catch (e) {
        if (live) setUsageError(e.message || 'Could not load activity.');
      }
    })();
    return () => {
      live = false;
    };
  }, [days]);

  const update = useCallback((key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
    setSaveMessage(null);
  }, []);

  const save = async (event) => {
    event.preventDefault();
    setSaveMessage(null);
    const checked = validateResumeReviewSettingsInput(form);
    if (!checked.ok) {
      setFieldErrors(checked.errors);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(SETTINGS_URL, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(checked.value),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFieldErrors(json?.fields || {});
        throw new Error(json?.error || 'Could not save CV review settings.');
      }
      setView(json);
      setForm(toForm(json.settings));
      setFieldErrors({});
      setSaveMessage({ ok: true, text: 'CV review settings saved. Servers pick up the change within 30 seconds.' });
    } catch (e) {
      setSaveMessage({ ok: false, text: e.message || 'Could not save CV review settings.' });
    } finally {
      setSaving(false);
    }
  };

  const changeNotice = async (target, action, noticeVersion) => {
    setNoticeMessage(null);
    setNoticeBusy(target);
    try {
      const res = await fetch(SETTINGS_URL, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ noticeApproval: { target, action, noticeVersion } }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Could not update this consent notice.');
      setView(json);
      setNoticeConfirm(null);
      setNoticeMessage({
        ok: true,
        text: action === 'approve'
          ? 'Consent notice approved. Servers pick up the change within 30 seconds.'
          : 'SuperAdmin approval for this consent notice was withdrawn.',
      });
    } catch (e) {
      setNoticeMessage({ ok: false, text: e.message || 'Could not update this consent notice.' });
    } finally {
      setNoticeBusy('');
    }
  };

  if (loadError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>CV review settings</AlertTitle>
        <AlertDescription>{loadError}</AlertDescription>
      </Alert>
    );
  }

  if (!view || !form) {
    return (
      <Card aria-busy="true">
        <CardHeader>
          <CardTitle>CV review</CardTitle>
          <CardDescription>Loading…</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-5 w-1/2" />
        </CardContent>
      </Card>
    );
  }

  const { status } = view;
  const r = status.restrictions;
  const savedForm = toForm(view.settings);
  const dirty = !sameForm(form, savedForm);
  const budgetBlank = form.aiDailyTokenBudget.trim() === '';
  const [budgetMin, budgetMax] = RESUME_REVIEW_SETTINGS_RANGES.tokenBudget;

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle>Current status</CardTitle>
          <CardDescription>What students get right now, and why anything is off.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="grid gap-5 md:grid-cols-2">
            <StatusLine testId="rr-status-local" label="CV review (local checks)" on={status.local.on} reasons={status.local.reasons} />
            <StatusLine testId="rr-status-ai" label="AI-enhanced review" on={status.ai.on} reasons={status.ai.reasons} />
          </div>
          <Table data-testid="rr-restrictions">
            <TableHeader>
              <TableRow>
                <TableHead>Server restriction (owner only)</TableHead>
                <TableHead className="text-right">State</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>Emergency switch: CV review</TableCell>
                <TableCell className="text-right">{r.featureEmergencyOff ? 'Stopped' : 'Not set'}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Emergency switch: AI requests</TableCell>
                <TableCell className="text-right">{r.aiEmergencyOff ? 'Stopped' : 'Not set'}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>AI provider key</TableCell>
                <TableCell className="text-right">{r.keyPresent ? 'Configured' : 'Not configured'}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>
                  Privacy release for notice <span className="font-mono text-xs">{r.currentNoticeVersion}</span>
                </TableCell>
                <TableCell className="text-right">{r.currentNoticeApproved ? 'Approved' : 'Not approved'}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card data-testid="rr-notice-approvals">
        <CardHeader>
          <CardTitle>Consent notice approval</CardTitle>
          <CardDescription>
            Approve the current consent notice here when the wording changes. Approval is saved on the platform and does not need a redeploy. The AI switch below still decides whether students can use AI.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {[
            ['resumeReview', 'CV review'],
            ['skillSuggest', 'Suggest Skills'],
          ].map(([target, label]) => {
            const notice = view.notices?.[target];
            if (!notice) return null;
            const confirming = noticeConfirm?.target === target ? noticeConfirm.action : null;
            return (
              <div key={target} className="flex flex-col gap-3" data-testid={`notice-${target}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{label}</span>
                  <span className="font-mono text-xs">{notice.currentNoticeVersion}</span>
                  <StatusBadge tone={notice.currentNoticeApproved ? 'green' : 'gray'}>
                    {notice.currentNoticeApproved ? 'Approved' : 'Not approved'}
                  </StatusBadge>
                </div>
                <div className="text-muted-foreground flex flex-col gap-2 text-sm">
                  {(notice.paragraphs || []).map((paragraph) => (
                    <p key={paragraph} className="m-0">{paragraph}</p>
                  ))}
                </div>
                <p className="text-muted-foreground m-0 text-sm">
                  {notice.approvedByEnv
                    ? 'This version is also approved by the server setting. Withdrawing the SuperAdmin approval does not close it while that server setting remains.'
                    : notice.approvedByAdmin
                      ? 'SuperAdmin approved this version here.'
                      : 'New AI requests for this feature stay closed until this notice is approved.'}
                </p>
                {confirming ? (
                  <Alert>
                    <AlertDescription className="flex flex-col gap-3">
                      <span>
                        {confirming === 'approve'
                          ? `Approve ${label} consent notice ${notice.currentNoticeVersion}? Students will be able to send text to the AI provider under this notice.`
                          : `Withdraw SuperAdmin approval for ${label} consent notice ${notice.currentNoticeVersion}?`}
                      </span>
                      <span className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={Boolean(noticeBusy)}
                          onClick={() => changeNotice(target, confirming, notice.currentNoticeVersion)}
                        >
                          {noticeBusy === target ? 'Saving…' : confirming === 'approve' ? 'Confirm approval' : 'Confirm withdrawal'}
                        </Button>
                        <Button type="button" size="sm" variant="ghost" disabled={Boolean(noticeBusy)} onClick={() => setNoticeConfirm(null)}>
                          Cancel
                        </Button>
                      </span>
                    </AlertDescription>
                  </Alert>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {!notice.approvedByAdmin ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={Boolean(noticeBusy)}
                        onClick={() => setNoticeConfirm({ target, action: 'approve' })}
                      >
                        Approve this notice
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={Boolean(noticeBusy)}
                        onClick={() => setNoticeConfirm({ target, action: 'withdraw' })}
                      >
                        Withdraw approval
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {noticeMessage ? (
            <Alert variant={noticeMessage.ok ? 'default' : 'destructive'} data-testid="rr-notice-message">
              <AlertDescription>{noticeMessage.text}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      <form onSubmit={save} noValidate>
        <Card>
          <CardHeader>
            <CardTitle>Controls</CardTitle>
            <CardDescription>
              These switches cannot override the emergency switches or a missing AI provider key. Changes apply within 30 seconds.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <ToggleField
                id="rr-enabled"
                label="CV review for students"
                description="Local checks run on our servers. Turning this off also hides saved reviews."
                checked={form.enabled}
                onCheckedChange={(v) => update('enabled', Boolean(v))}
              />
              <ToggleField
                id="rr-ai-enabled"
                label="AI-enhanced review"
                description="Lets students send their CV text to the AI provider for a deeper review. Only works while CV review is on. Turning it off stops new AI requests; saved AI findings stay visible."
                checked={form.aiEnabled}
                onCheckedChange={(v) => update('aiEnabled', Boolean(v))}
              />
              <div className="grid gap-5 md:grid-cols-2">
                {ALLOWANCES.map(({ key, id, label, range }) => {
                  const [min, max] = RESUME_REVIEW_SETTINGS_RANGES[range];
                  return (
                    <Field key={key} data-invalid={fieldErrors[key] ? 'true' : undefined}>
                      <FieldLabel htmlFor={id}>{label}</FieldLabel>
                      <Input
                        id={id}
                        type="number"
                        inputMode="numeric"
                        min={min}
                        max={max}
                        step={1}
                        value={form[key]}
                        aria-invalid={fieldErrors[key] ? true : undefined}
                        aria-describedby={`${id}-hint`}
                        onChange={(e) => update(key, e.target.value)}
                      />
                      <FieldDescription id={`${id}-hint`}>Per student, on each server. {min}–{max}.</FieldDescription>
                      <FieldError>{fieldErrors[key]}</FieldError>
                    </Field>
                  );
                })}
              </div>
              <Field data-invalid={fieldErrors.aiDailyTokenBudget ? 'true' : undefined}>
                <FieldLabel htmlFor="rr-token-budget">Daily AI token budget</FieldLabel>
                <Input
                  id="rr-token-budget"
                  type="number"
                  inputMode="numeric"
                  min={budgetMin}
                  max={budgetMax}
                  step={1}
                  placeholder="No cap"
                  value={form.aiDailyTokenBudget}
                  aria-invalid={fieldErrors.aiDailyTokenBudget ? true : undefined}
                  aria-describedby="rr-token-budget-hint"
                  onChange={(e) => update('aiDailyTokenBudget', e.target.value)}
                />
                <FieldDescription id="rr-token-budget-hint">
                  {budgetBlank ? 'No token budget cap configured. ' : ''}
                  Counted separately on each server, so the platform total can be higher. Leave blank for no cap.
                </FieldDescription>
                <FieldError>{fieldErrors.aiDailyTokenBudget}</FieldError>
              </Field>
              {saveMessage ? (
                <Alert variant={saveMessage.ok ? 'default' : 'destructive'} data-testid="rr-save-message">
                  <AlertDescription>{saveMessage.text}</AlertDescription>
                </Alert>
              ) : null}
            </FieldGroup>
          </CardContent>
          <CardFooter className="border-t gap-2">
            <Button type="submit" disabled={saving || !dirty}>
              {saving ? 'Saving…' : 'Save CV review settings'}
            </Button>
            {dirty ? (
              <Button type="button" variant="ghost" disabled={saving} onClick={() => { setForm(savedForm); setFieldErrors({}); }}>
                Discard changes
              </Button>
            ) : null}
          </CardFooter>
        </Card>
      </form>

      <Card>
        <CardHeader>
          <CardTitle>Activity</CardTitle>
          <CardDescription>Hourly summaries written by each server. Contains counts only, never CV content.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex gap-2" role="group" aria-label="Activity period">
            {[7, 30].map((d) => (
              <Button
                key={d}
                type="button"
                size="sm"
                variant={days === d ? 'default' : 'outline'}
                aria-pressed={days === d}
                onClick={() => setDays(d)}
              >
                Last {d} days
              </Button>
            ))}
          </div>
          {usageError ? (
            <Alert variant="destructive">
              <AlertDescription>{usageError}</AlertDescription>
            </Alert>
          ) : usage ? (
            <>
              <ActivityTable usage={usage} />
              {usage.summary.truncated ? (
                <Alert>
                  <AlertDescription>Only the most recent {fmt(usage.summary.rows)} summaries are counted.</AlertDescription>
                </Alert>
              ) : null}
            </>
          ) : (
            <Skeleton className="h-40 w-full" />
          )}
          <Alert>
            <Info aria-hidden="true" />
            <AlertDescription>
              Totals may be incomplete: each server keeps its own counts and writes them only when the hour changes and it
              is used again. Cost is an estimate from the configured prices, not the provider&apos;s bill. Raw summaries are
              under <Link href="/dashboard/admin/error-logs">Error logs</Link> (functionality “CV review — hourly usage summary”).
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    </div>
  );
}
