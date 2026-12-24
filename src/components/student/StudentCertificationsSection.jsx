'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { emptyCertification, STUDENT_CERTIFICATION_LIMITS } from '@/lib/studentCertifications';
import StudentCertificationsReadOnly from '@/components/student/StudentCertificationsReadOnly';
import CertificationNameCombobox from '@/components/student/CertificationNameCombobox';

export default function StudentCertificationsSection({ editing, onAvailability, onApi }) {
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(true);
  const [revision, setRevision] = useState('empty');
  const [saved, setSaved] = useState([]);
  const [draft, setDraft] = useState([]);
  const [catalogue, setCatalogue] = useState(null);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/student/certifications', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load certifications.');
      const rows = Array.isArray(json.certifications) ? json.certifications : [];
      setAvailable(json.available !== false);
      setRevision(json.revision || 'empty');
      setSaved(rows);
      setDraft(rows);
      setConflict(false);
      onAvailability?.(json.available !== false);
    } catch (err) {
      setError(err.message || 'Could not load certifications.');
    } finally {
      setLoading(false);
    }
  }, [onAvailability]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!editing || catalogue) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/student/certification-catalogue', { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!cancelled) setCatalogue(res.ok ? json.entries || [] : []);
      } catch {
        if (!cancelled) setCatalogue([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [editing, catalogue]);

  useEffect(() => {
    if (!editing) {
      setDraft(saved);
    }
  }, [editing, saved]);

  const save = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/student/certifications', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, certifications: draft }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setConflict(true);
        setError(json.error || 'These certifications were changed in another window. Reload and try again.');
        await load();
        return false;
      }
      if (!res.ok) {
        setError(json.error || 'Could not save certifications.');
        return false;
      }
      const rows = Array.isArray(json.certifications) ? json.certifications : [];
      setSaved(rows);
      setDraft(rows);
      setRevision(json.revision || 'empty');
      return true;
    } catch {
      setError('Could not save certifications.');
      return false;
    }
  }, [draft, load, revision]);

  useEffect(() => {
    onApi?.({ save, reload: load, available });
  }, [onApi, save, load, available]);

  const updateRow = (index, patch) => {
    setDraft((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const pickCatalogue = (index, entry) => {
    updateRow(index, {
      name: entry.name,
      issuer: entry.issuer || '',
      description: entry.description || '',
      catalogueEntryId: entry.id,
    });
  };

  const canAdd = editing && draft.length < STUDENT_CERTIFICATION_LIMITS.maxRows;

  let body;
  if (loading) {
    body = (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  } else if (!available) {
    body = (
      <Alert>
        <AlertTitle>Certifications are not available yet</AlertTitle>
        <AlertDescription>Try again after the database update.</AlertDescription>
      </Alert>
    );
  } else {
    body = (
      <div className="flex flex-col gap-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center gap-2">
              {error}
              {conflict ? (
                <Button type="button" size="sm" variant="outline" onClick={() => void load()}>
                  Reload
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
        {!editing ? <StudentCertificationsReadOnly certifications={saved} /> : null}
        {editing
          ? draft.map((row, index) => (
              <Card key={row.id || `new-${index}`} size="sm" className="overflow-visible bg-muted/30">
                <CardContent>
                  <FieldGroup className="gap-4">
                    <Field>
                      <FieldLabel htmlFor={`cert-name-${index}`}>Certification name</FieldLabel>
                      <CertificationNameCombobox
                        id={`cert-name-${index}`}
                        value={row.name}
                        catalogue={catalogue}
                        catalogueLoading={catalogue == null}
                        onNameChange={(name) => updateRow(index, { name, catalogueEntryId: '' })}
                        onPick={(entry) => pickCatalogue(index, entry)}
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`cert-issuer-${index}`}>Issuing organisation</FieldLabel>
                      <Input id={`cert-issuer-${index}`} value={row.issuer} onChange={(e) => updateRow(index, { issuer: e.target.value })} />
                    </Field>
                    <div className="grid gap-4 md:grid-cols-2">
                      <Field>
                        <FieldLabel htmlFor={`cert-issue-${index}`}>Issue month</FieldLabel>
                        <Input id={`cert-issue-${index}`} type="month" value={row.issueMonth} onChange={(e) => updateRow(index, { issueMonth: e.target.value })} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor={`cert-expiry-${index}`}>Expiry month</FieldLabel>
                        <Input id={`cert-expiry-${index}`} type="month" value={row.expiryMonth} onChange={(e) => updateRow(index, { expiryMonth: e.target.value })} />
                      </Field>
                    </div>
                    <Field>
                      <FieldLabel htmlFor={`cert-id-${index}`}>Credential ID</FieldLabel>
                      <Input id={`cert-id-${index}`} value={row.credentialId} onChange={(e) => updateRow(index, { credentialId: e.target.value })} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`cert-url-${index}`}>Credential URL</FieldLabel>
                      <Input id={`cert-url-${index}`} type="url" value={row.credentialUrl} onChange={(e) => updateRow(index, { credentialUrl: e.target.value })} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`cert-desc-${index}`}>Description</FieldLabel>
                      <Textarea id={`cert-desc-${index}`} rows={4} value={row.description} onChange={(e) => updateRow(index, { description: e.target.value })} />
                    </Field>
                    <Button type="button" variant="destructive" size="sm" className="w-fit" onClick={() => setDraft((list) => list.filter((_, i) => i !== index))}>
                      Remove certification
                    </Button>
                  </FieldGroup>
                </CardContent>
              </Card>
            ))
          : null}
        {canAdd ? (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setDraft((list) => [...list, emptyCertification()])}>
            + Add certification
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <Card className={editing ? 'overflow-visible' : undefined}>
      <CardHeader>
        <CardTitle>Certifications</CardTitle>
        <CardDescription>
          Certifications you add here are entered by you. They are not independently verified. Certificate files stay under Documents.
        </CardDescription>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
