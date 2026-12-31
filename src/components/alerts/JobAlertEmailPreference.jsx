'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { useToast } from '@/components/ToastProvider';

async function fetcher(url) {
  const res = await fetch(url);
  if (res.status === 401 || res.status === 403) return { pilotEligible: false };
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not load your email alert setting.');
  return data;
}

/**
 * The student's own switch for job-alert email. Shown only to people a Super Admin has confirmed for the email
 * pilot; everyone else sees nothing here and is promised nothing. In-app alerts and other email are unaffected.
 */
export default function JobAlertEmailPreference() {
  const { addToast } = useToast();
  const { data, mutate } = useSWR('/api/student/alert-preferences', fetcher, {
    shouldRetryOnError: false,
    revalidateOnFocus: false,
  });
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  if (!data?.pilotEligible) return null;

  const change = async (next) => {
    setSaving(true);
    setStatus('');
    try {
      const res = await fetch('/api/student/alert-preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emailEnabled: Boolean(next) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not save your choice.');
      await mutate(body, { revalidate: false });
      setStatus(next ? 'Email alerts are on.' : 'Email alerts are off.');
    } catch (e) {
      addToast(e.message || 'Could not save your choice.', 'warning');
      setStatus('Your choice was not saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card data-testid="job-alert-email-preference">
      <CardHeader>
        <CardTitle>Email about new alerts</CardTitle>
        <CardDescription>
          You are part of a small email pilot. We send at most one email a day, and it never names the opportunity.
          Your in-app alerts and your other emails are not affected.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Field orientation="horizontal">
          <div className="flex flex-col gap-1">
            <FieldLabel htmlFor="job-alert-email-toggle">Email me when new alerts arrive</FieldLabel>
            <FieldDescription>
              Sent to your sign-in address, {data.maskedAddress}. Turn it off at any time.
            </FieldDescription>
          </div>
          <Checkbox
            id="job-alert-email-toggle"
            checked={Boolean(data.emailEnabled)}
            disabled={saving}
            onCheckedChange={(v) => change(Boolean(v))}
          />
        </Field>
        {data.communicationDiffers ? (
          <Alert>
            <AlertDescription>
              Your profile has a different contact email. Alert emails go to your sign-in address only, so your
              contact email will not receive them. You can always read every alert here.
            </AlertDescription>
          </Alert>
        ) : null}
        <p className="sr-only" role="status" aria-live="polite">{status}</p>
      </CardContent>
    </Card>
  );
}
