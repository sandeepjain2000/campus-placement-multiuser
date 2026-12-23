'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getPasswordValidationError, PASSWORD_MIN_LENGTH, PASSWORD_REQUIREMENTS_HINT } from '@/lib/validators';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import BrandMark from '@/components/BrandMark';

export default function CompleteCollegeRegistrationPage() {
  const router = useRouter();
  const [token, setToken] = useState('');
  const [setup, setSetup] = useState(null);
  const [checking, setChecking] = useState(true);
  const [form, setForm] = useState({ firstName: '', lastName: '', city: '', state: '', password: '', confirmPassword: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('token') || '';
    setToken(t);
    if (!t) {
      setError('This setup link is incomplete. Open the link from your email again.');
      setChecking(false);
      return;
    }
    fetch(`/api/registration/complete?token=${encodeURIComponent(t)}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error || 'This setup link cannot be used.');
          return;
        }
        setSetup(data);
        setForm((f) => ({
          ...f,
          firstName: data.firstName || '',
          lastName: data.lastName || '',
          city: data.city || '',
          state: data.state || '',
        }));
      })
      .catch(() => setError('Something went wrong. Please try again.'))
      .finally(() => setChecking(false));
  }, []);

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    const passwordErr = getPasswordValidationError(form.password);
    if (passwordErr) {
      setError(passwordErr);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/registration/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, ...form }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Something went wrong.');
        return;
      }
      router.push(data.nextUrl || '/login?verify=success-pending-platform');
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-muted/30 flex min-h-screen items-center justify-center p-4">
      <div className="flex w-full max-w-md flex-col gap-6">
        <Card className="w-full gap-6 py-6">
          <CardHeader className="gap-6 px-6">
            <Link href="/login" className="inline-flex items-center gap-3 no-underline">
              <BrandMark size={40} />
              <span className="text-foreground text-lg font-semibold tracking-tight">PlacementHub</span>
            </Link>
            <div>
              <CardTitle className="mb-2 text-2xl font-semibold">Complete your registration</CardTitle>
              <CardDescription className="text-base">
                {setup?.collegeName
                  ? `Confirm your details and choose a password for ${setup.collegeName}.`
                  : 'Confirm your details and choose a password.'}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 px-6">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {checking ? <p className="text-muted-foreground text-sm">Checking your link…</p> : null}

            {setup ? (
              <form onSubmit={handleSubmit} id="complete-registration-form">
                <FieldGroup className="gap-4">
                  <Field className="gap-2">
                    <FieldLabel htmlFor="complete-email">Email</FieldLabel>
                    <Input id="complete-email" type="email" value={setup.email} readOnly disabled />
                  </Field>
                  <Field className="gap-2">
                    <FieldLabel htmlFor="complete-first-name">First name</FieldLabel>
                    <Input id="complete-first-name" value={form.firstName} onChange={update('firstName')} required autoComplete="given-name" />
                  </Field>
                  <Field className="gap-2">
                    <FieldLabel htmlFor="complete-last-name">Last name</FieldLabel>
                    <Input id="complete-last-name" value={form.lastName} onChange={update('lastName')} autoComplete="family-name" />
                  </Field>
                  <Field className="gap-2">
                    <FieldLabel htmlFor="complete-city">City</FieldLabel>
                    <Input id="complete-city" value={form.city} onChange={update('city')} autoComplete="address-level2" />
                  </Field>
                  <Field className="gap-2">
                    <FieldLabel htmlFor="complete-state">State</FieldLabel>
                    <Input id="complete-state" value={form.state} onChange={update('state')} autoComplete="address-level1" />
                  </Field>
                  <Field className="gap-2">
                    <FieldLabel htmlFor="complete-password">Password</FieldLabel>
                    <Input
                      id="complete-password"
                      type="password"
                      value={form.password}
                      onChange={update('password')}
                      required
                      minLength={PASSWORD_MIN_LENGTH}
                      autoComplete="new-password"
                    />
                    <FieldDescription>{PASSWORD_REQUIREMENTS_HINT}</FieldDescription>
                  </Field>
                  <Field className="gap-2">
                    <FieldLabel htmlFor="complete-confirm-password">Confirm password</FieldLabel>
                    <Input
                      id="complete-confirm-password"
                      type="password"
                      value={form.confirmPassword}
                      onChange={update('confirmPassword')}
                      required
                      minLength={PASSWORD_MIN_LENGTH}
                      autoComplete="new-password"
                    />
                  </Field>
                  <Button type="submit" className="w-full" disabled={saving || !form.password || !form.confirmPassword}>
                    {saving ? 'Saving…' : 'Complete registration'}
                  </Button>
                  <FieldDescription>
                    After this, PlacementHub reviews and approves your college. You can sign in once it is approved.
                  </FieldDescription>
                </FieldGroup>
              </form>
            ) : null}

            {!checking && !setup ? (
              <Button className="w-full" variant="outline" render={<Link href="/login" />} nativeButton={false}>
                Back to sign in
              </Button>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
