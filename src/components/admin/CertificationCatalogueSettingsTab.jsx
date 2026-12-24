'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import AdminFilterSelect from '@/components/AdminFilterSelect';

const API_URL = '/api/admin/settings/certification-catalogue';

async function postJson(body) {
  const res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, json };
}

const emptyForm = { name: '', issuer: '', category: 'cloud', aliasesText: '', description: '', active: true };

export default function CertificationCatalogueSettingsTab() {
  const [view, setView] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [dialogError, setDialogError] = useState('');
  const [notice, setNotice] = useState(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const res = await fetch(API_URL, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Could not load the catalogue.');
      setView(json);
      setConflict(false);
    } catch (err) {
      setLoadError(err.message || 'Could not load the catalogue.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const categoryLabel = useMemo(() => {
    const map = new Map((view?.categories || []).map((c) => [c.id, c.label]));
    return (id) => map.get(id) || id;
  }, [view]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const entries = view?.entries || [];
    if (!q) return entries;
    return entries.filter((e) => [e.name, e.issuer, ...(e.aliases || []), categoryLabel(e.category)].join(' ').toLowerCase().includes(q));
  }, [view, query, categoryLabel]);

  const openAdd = () => {
    setForm(emptyForm);
    setFieldErrors({});
    setDialogError('');
    setDialog({ mode: 'add' });
  };
  const openEdit = (entry) => {
    setForm({
      name: entry.name,
      issuer: entry.issuer || '',
      category: entry.category,
      aliasesText: (entry.aliases || []).join('\n'),
      description: entry.description || '',
      active: entry.active !== false,
    });
    setFieldErrors({});
    setDialogError('');
    setDialog({ mode: 'edit', entry });
  };

  const runOp = async (body) => {
    if (!view) return;
    setSaving(true);
    setDialogError('');
    try {
      const { status, ok, json } = await postJson({ ...body, baseVersion: view.version });
      if (status === 409) {
        setConflict(true);
        setDialogError(json.error || 'The catalogue was changed by someone else. Reload to see the latest version.');
        return;
      }
      if (!ok) {
        setFieldErrors(json.fields || {});
        setDialogError(json.error || 'Could not save the change.');
        return;
      }
      setView(json);
      setDialog(null);
      setNotice(json.summary || 'Saved');
    } catch {
      setDialogError('Could not save the change. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loadError && !view) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{loadError}</AlertDescription>
      </Alert>
    );
  }
  if (!view) {
    return (
      <Card aria-busy="true">
        <CardHeader>
          <CardTitle>Certification catalogue</CardTitle>
          <CardDescription>Loading…</CardDescription>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-40 w-full" />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Certification catalogue</CardTitle>
          <CardDescription>
            Starter names and descriptions students can search when adding a certification. Students may still type a name that is not listed.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">
              {view.counts.entries} entries · {view.counts.active} active
            </span>
            <StatusBadge tone={view.source === 'stored' ? 'blue' : 'gray'}>{view.source === 'stored' ? 'Customised' : 'Built-in list'}</StatusBadge>
            {view.source === 'stored' ? <span className="text-muted-foreground text-sm">Version {view.version}</span> : null}
          </div>
          {notice ? (
            <Alert>
              <AlertDescription>{notice}</AlertDescription>
            </Alert>
          ) : null}
          {conflict ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center gap-2">
                The catalogue was changed by someone else.
                <Button type="button" size="sm" variant="outline" onClick={load}>Reload</Button>
              </AlertDescription>
            </Alert>
          ) : null}
          <div className="flex flex-wrap items-end gap-2">
            <Field className="min-w-56 flex-1">
              <FieldLabel htmlFor="cc-search" className="sr-only">Search certifications</FieldLabel>
              <InputGroup>
                <InputGroupInput id="cc-search" type="search" placeholder="Search certifications…" value={query} onChange={(e) => setQuery(e.target.value)} />
                <InputGroupAddon>
                  <Search aria-hidden="true" />
                </InputGroupAddon>
              </InputGroup>
            </Field>
            <Button type="button" onClick={openAdd}>
              <Plus data-icon="inline-start" aria-hidden="true" />
              Add certification
            </Button>
            <Button type="button" variant="outline" onClick={() => setDialog({ mode: 'restore' })}>
              Restore missing starter entries
            </Button>
            {view.source === 'stored' ? (
              <Button type="button" variant="outline" onClick={() => setDialog({ mode: 'reset' })}>
                <RotateCcw data-icon="inline-start" aria-hidden="true" />
                Reset to built-in catalogue
              </Button>
            ) : null}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Issuer</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>{entry.name}</TableCell>
                  <TableCell>{entry.issuer}</TableCell>
                  <TableCell>{categoryLabel(entry.category)}</TableCell>
                  <TableCell>
                    <StatusBadge tone={entry.active !== false ? 'green' : 'gray'}>{entry.active !== false ? 'Active' : 'Inactive'}</StatusBadge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      <Button type="button" size="icon-sm" variant="outline" aria-label={`Edit ${entry.name}`} onClick={() => openEdit(entry)}>
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void runOp({ op: 'set-active', id: entry.id, active: entry.active === false })}
                      >
                        {entry.active === false ? 'Activate' : 'Deactivate'}
                      </Button>
                      <Button type="button" size="icon-sm" variant="outline" aria-label={`Delete ${entry.name}`} onClick={() => setDialog({ mode: 'delete', entry })}>
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={Boolean(dialog)} onOpenChange={(open) => { if (!open) setDialog(null); }}>
        <DialogContent>
          {dialog?.mode === 'add' || dialog?.mode === 'edit' ? (
            <>
              <DialogHeader>
                <DialogTitle>{dialog.mode === 'add' ? 'Add certification' : 'Edit certification'}</DialogTitle>
                <DialogDescription>Name, issuer, category and description shown to students who search the catalogue.</DialogDescription>
              </DialogHeader>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="cc-name">Certification name</FieldLabel>
                  <Input id="cc-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                  {fieldErrors.name ? <FieldError>{fieldErrors.name}</FieldError> : null}
                </Field>
                <Field>
                  <FieldLabel htmlFor="cc-issuer">Issuing organisation</FieldLabel>
                  <Input id="cc-issuer" value={form.issuer} onChange={(e) => setForm((f) => ({ ...f, issuer: e.target.value }))} />
                  {fieldErrors.issuer ? <FieldError>{fieldErrors.issuer}</FieldError> : null}
                </Field>
                <Field>
                  <FieldLabel>Category</FieldLabel>
                  <AdminFilterSelect
                    items={(view.categories || []).map((c) => ({ label: c.label, value: c.id }))}
                    value={form.category}
                    emptyMapsToAll={false}
                    onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}
                  />
                  {fieldErrors.category ? <FieldError>{fieldErrors.category}</FieldError> : null}
                </Field>
                <Field>
                  <FieldLabel htmlFor="cc-aliases">Aliases (one per line)</FieldLabel>
                  <Textarea id="cc-aliases" rows={3} value={form.aliasesText} onChange={(e) => setForm((f) => ({ ...f, aliasesText: e.target.value }))} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="cc-desc">Description</FieldLabel>
                  <Textarea id="cc-desc" rows={4} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
                  {fieldErrors.description ? <FieldError>{fieldErrors.description}</FieldError> : null}
                </Field>
              </FieldGroup>
              {dialogError ? <Alert variant="destructive"><AlertDescription>{dialogError}</AlertDescription></Alert> : null}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void runOp({
                      op: dialog.mode,
                      id: dialog.entry?.id,
                      entry: {
                        name: form.name,
                        issuer: form.issuer,
                        category: form.category,
                        aliases: form.aliasesText.split(/\r?\n/).map((a) => a.trim()).filter(Boolean),
                        description: form.description,
                        active: form.active,
                      },
                    })
                  }
                >
                  {saving ? 'Saving…' : 'Save'}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>
                  {dialog?.mode === 'delete' ? 'Delete certification' : dialog?.mode === 'reset' ? 'Reset catalogue' : 'Restore missing starter entries'}
                </DialogTitle>
                <DialogDescription>
                  {dialog?.mode === 'delete'
                    ? `Delete "${dialog.entry?.name}" from the catalogue? Saved student certifications are not changed.`
                    : dialog?.mode === 'reset'
                      ? 'Replace the customised catalogue with the built-in starter list.'
                      : 'Add any built-in starter entries that are missing. Existing entries stay as they are.'}
                </DialogDescription>
              </DialogHeader>
              {dialogError ? <Alert variant="destructive"><AlertDescription>{dialogError}</AlertDescription></Alert> : null}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialog(null)}>Cancel</Button>
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void runOp(
                      dialog.mode === 'delete'
                        ? { op: 'delete', id: dialog.entry.id }
                        : { op: dialog.mode === 'reset' ? 'reset' : 'restore-missing-starters' },
                    )
                  }
                >
                  {saving ? 'Saving…' : 'Confirm'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
