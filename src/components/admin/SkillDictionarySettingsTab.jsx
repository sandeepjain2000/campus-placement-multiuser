'use client';

/**
 * SuperAdmin → Settings → Skill dictionary (Skill Dictionary Management).
 * View, search, add, edit, delete, reset and Test text for the keyword dictionary used by Suggest Skills.
 * Every change is saved at once on the server, checked against the version shown here, and audited.
 * Mounted only while the tab is open. Never touches saved student or employer skills.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpenCheck, CircleAlert, FlaskConical, Pencil, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

const API_URL = '/api/admin/settings/skill-dictionary';
const TEST_URL = '/api/admin/settings/skill-dictionary/test';
const PAGE_SIZE = 50;
const fmt = (n) => Number(n || 0).toLocaleString('en-IN');
/** Same idea as the server's name normalisation, for searching only. */
const searchForm = (s) => String(s || '').toLowerCase().replace(/\s*&\s*/g, ' and ').replace(/[\s_-]+/g, ' ').trim();
const aliasesFromText = (text) => String(text || '').split(/\r?\n/).map((a) => a.trim()).filter(Boolean);

function formatWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

async function postJson(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, json };
}

/** Test text: the real keyword matcher on pasted text, against the saved dictionary or a draft entry. No AI. */
function TestTextPanel({ draft = null, idPrefix }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [running, setRunning] = useState(false);
  const run = async () => {
    setRunning(true);
    setError('');
    setResult(null);
    try {
      const { ok, json } = await postJson(TEST_URL, draft ? { text, draft } : { text });
      if (!ok) {
        const firstField = json?.fields ? Object.values(json.fields)[0] : '';
        throw new Error(firstField || json?.error || 'The test could not be run.');
      }
      setResult(json);
    } catch (e) {
      setError(e.message || 'The test could not be run.');
    } finally {
      setRunning(false);
    }
  };
  const hidden = result ? result.matches.filter((m) => !m.shown) : [];
  return (
    <FieldGroup data-testid={`${idPrefix}-test-panel`}>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-test-text`}>{draft ? 'Test this change on sample text' : 'Sample text'}</FieldLabel>
        <Textarea
          id={`${idPrefix}-test-text`}
          rows={5}
          value={text}
          maxLength={20000}
          placeholder="Paste a CV extract or any text…"
          onChange={(e) => setText(e.target.value)}
        />
        <FieldDescription>
          Runs keyword matching only{draft ? ', with this unsaved change applied' : ''}. No AI is used, and the text is not saved or logged.
        </FieldDescription>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={run} disabled={running || !text.trim()} data-testid={`${idPrefix}-test-run`}>
          <FlaskConical data-icon="inline-start" aria-hidden="true" />
          {running ? 'Testing…' : 'Test text'}
        </Button>
      </div>
      {error ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {result ? (
        <div className="flex flex-col gap-3" data-testid={`${idPrefix}-test-result`} aria-live="polite">
          <p className="m-0 text-sm font-medium">
            {result.suggestions.length
              ? `Suggest Skills would add ${result.suggestions.length} skill${result.suggestions.length === 1 ? '' : 's'} (keyword matching):`
              : 'No skills would be suggested from this text.'}
          </p>
          {result.suggestions.length ? (
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Suggested skills">
              {result.suggestions.map((s) => (
                <li key={s}>
                  <StatusBadge tone="indigo">{s}</StatusBadge>
                </li>
              ))}
            </ul>
          ) : null}
          {result.matches.length ? (
            <Table data-testid={`${idPrefix}-test-matches`}>
              <TableHeader>
                <TableRow>
                  <TableHead>Skill</TableHead>
                  <TableHead>Matched text</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.matches.map((m) => (
                  <TableRow key={m.name}>
                    <TableCell className="font-medium">{m.name}{m.shown ? '' : ' (over the limit of 12)'}</TableCell>
                    <TableCell className="text-muted-foreground">{m.fragments.map((f) => `“${f}”`).join(', ')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
          {hidden.length ? (
            <p className="text-muted-foreground m-0 text-sm">
              {hidden.length} more skill{hidden.length === 1 ? '' : 's'} found but not added: Suggest Skills adds at most 12 at a time.
            </p>
          ) : null}
          {result.ignoredInEducation.length ? (
            <p className="text-muted-foreground m-0 text-sm" data-testid={`${idPrefix}-test-ignored`}>
              Ignored because they only appear in education entries (degree or course names): {result.ignoredInEducation.join(', ')}.
            </p>
          ) : null}
        </div>
      ) : null}
    </FieldGroup>
  );
}

const EMPTY_FORM = { name: '', aliasesText: '', matchCase: false };

export default function SkillDictionarySettingsTab() {
  const [view, setView] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState(null); // { mode: 'add' | 'edit' | 'delete' | 'reset' | 'test', entry? }
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [warnings, setWarnings] = useState([]);
  const [dialogError, setDialogError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const res = await fetch(API_URL, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'Could not load the skill dictionary.');
      setView(json);
      setConflict(false);
    } catch (e) {
      setLoadError(e.message || 'Could not load the skill dictionary.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    if (!view) return [];
    const q = searchForm(query);
    if (!q) return view.entries;
    return view.entries.filter((e) => [e.name, ...e.aliases].some((n) => searchForm(n).includes(q)));
  }, [view, query]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageIndex = Math.min(page, pages - 1);
  const rows = filtered.slice(pageIndex * PAGE_SIZE, pageIndex * PAGE_SIZE + PAGE_SIZE);

  const openDialog = (mode, entry = null) => {
    setDialog({ mode, entry });
    setForm(entry ? { name: entry.name, aliasesText: entry.aliases.join('\n'), matchCase: entry.matchCase } : EMPTY_FORM);
    setFieldErrors({});
    setWarnings([]);
    setDialogError('');
    setNotice(null);
  };
  const closeDialog = () => {
    if (!saving) setDialog(null);
  };
  const updateForm = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setFieldErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
    setWarnings([]);
  };
  const formEntry = () => ({ name: form.name, aliases: aliasesFromText(form.aliasesText), matchCase: form.matchCase });
  const draft = dialog && (dialog.mode === 'add' || dialog.mode === 'edit') && form.name.trim()
    ? { op: dialog.mode, key: dialog.entry?.key, entry: formEntry() }
    : null;

  const submit = async (confirmWarnings = false) => {
    if (!dialog || !view) return;
    const { mode, entry } = dialog;
    const body = { op: mode, baseVersion: view.version };
    if (mode === 'edit' || mode === 'delete') body.key = entry.key;
    if (mode === 'add' || mode === 'edit') body.entry = formEntry();
    if (confirmWarnings) body.confirmWarnings = true;
    setSaving(true);
    setDialogError('');
    try {
      const { status, ok, json } = await postJson(API_URL, body);
      if (status === 409) {
        setConflict(true);
        setDialogError(json?.error || 'The dictionary was changed by someone else. Reload to see the latest version.');
        return;
      }
      if (!ok) {
        if (json?.code === 'confirm_warnings') setWarnings(json.warnings || []);
        else setWarnings([]);
        setFieldErrors(json?.fields || {});
        setDialogError(json?.code === 'confirm_warnings' ? '' : json?.error || 'Could not save the change.');
        return;
      }
      setView(json);
      setDialog(null);
      setNotice({ ok: true, text: `${json.summary || 'Saved'}. Suggest Skills uses the change within 30 seconds.` });
    } catch {
      setDialogError('Could not save the change. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loadError && !view) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Skill dictionary</AlertTitle>
        <AlertDescription>{loadError}</AlertDescription>
      </Alert>
    );
  }
  if (!view) {
    return (
      <Card aria-busy="true">
        <CardHeader>
          <CardTitle>Skill dictionary</CardTitle>
          <CardDescription>Loading…</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-40 w-full" />
        </CardContent>
      </Card>
    );
  }

  const customised = view.source === 'stored';
  const isForm = dialog?.mode === 'add' || dialog?.mode === 'edit';
  const renaming = dialog?.mode === 'edit' && form.name.trim() && searchForm(form.name) !== searchForm(dialog.entry.name);

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle>Skill dictionary</CardTitle>
          <CardDescription>
            The list Suggest Skills uses for keyword matching and to recognise the same skill under different names.
            AI suggestions can still find skills that are not listed here. Saved student and employer skills are never changed.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2" data-testid="sd-summary">
            <span className="text-sm font-semibold">
              {fmt(view.counts.entries)} skills · {fmt(view.counts.names)} names
            </span>
            <StatusBadge tone={customised ? 'blue' : 'gray'} className="gap-1">
              <BookOpenCheck aria-hidden="true" className="size-3" />
              {customised ? 'Customised' : 'Built-in list'}
            </StatusBadge>
            {customised ? (
              <span className="text-muted-foreground text-sm">
                Version {view.version}{view.updatedAt ? ` · changed ${formatWhen(view.updatedAt)}` : ''}
              </span>
            ) : null}
          </div>
          <p className="text-muted-foreground m-0 text-sm">Changes are saved at once and reach Suggest Skills on every server within {view.cacheSeconds} seconds.</p>
          {view.skipped ? (
            <Alert>
              <CircleAlert aria-hidden="true" />
              <AlertDescription>{view.skipped} stored entr{view.skipped === 1 ? 'y was' : 'ies were'} invalid and are not used.</AlertDescription>
            </Alert>
          ) : null}
          {notice ? (
            <Alert variant={notice.ok ? 'default' : 'destructive'} data-testid="sd-notice">
              <AlertDescription>{notice.text}</AlertDescription>
            </Alert>
          ) : null}
          {conflict && !dialog ? (
            <Alert variant="destructive" data-testid="sd-conflict">
              <AlertDescription className="flex flex-wrap items-center gap-2">
                The dictionary was changed by someone else.
                <Button type="button" size="sm" variant="outline" onClick={load}>Reload</Button>
              </AlertDescription>
            </Alert>
          ) : null}
          <div className="flex flex-wrap items-end gap-2">
            <Field className="min-w-56 flex-1">
              <FieldLabel htmlFor="sd-search" className="sr-only">Search skills and aliases</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="sd-search"
                  type="search"
                  placeholder="Search skills and aliases…"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(0);
                  }}
                  data-testid="sd-search"
                />
                <InputGroupAddon>
                  <Search aria-hidden="true" />
                </InputGroupAddon>
              </InputGroup>
            </Field>
            <Button type="button" onClick={() => openDialog('add')} data-testid="sd-add">
              <Plus data-icon="inline-start" aria-hidden="true" />
              Add skill
            </Button>
            <Button type="button" variant="outline" onClick={() => openDialog('test')} data-testid="sd-test">
              <FlaskConical data-icon="inline-start" aria-hidden="true" />
              Test text
            </Button>
            {customised ? (
              <Button type="button" variant="outline" onClick={() => openDialog('reset')} data-testid="sd-reset">
                <RotateCcw data-icon="inline-start" aria-hidden="true" />
                Reset to built-in list
              </Button>
            ) : null}
          </div>
          <p className="text-muted-foreground m-0 text-sm" aria-live="polite" data-testid="sd-count">
            {query.trim() ? `${fmt(filtered.length)} of ${fmt(view.counts.entries)} skills match “${query.trim()}”.` : `${fmt(filtered.length)} skills.`}
          </p>
          <div className="overflow-x-auto">
            <Table data-testid="sd-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Skill</TableHead>
                  <TableHead>Aliases</TableHead>
                  <TableHead className="min-w-[7rem]">Match case</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length ? (
                  rows.map((e) => (
                    <TableRow key={e.key} data-testid="sd-row">
                      <TableCell className="font-medium">
                        <div className="flex flex-wrap items-center gap-2">
                          {e.name}
                          {e.duplicateCheckOnly ? <StatusBadge tone="amber">Duplicate check only</StatusBadge> : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground max-w-md whitespace-normal">{e.aliases.length ? e.aliases.join(', ') : '—'}</TableCell>
                      <TableCell>{e.matchCase ? 'Exact' : 'Any'}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Edit ${e.name}`} onClick={() => openDialog('edit', e)}>
                            <Pencil aria-hidden="true" />
                          </Button>
                          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete ${e.name}`} onClick={() => openDialog('delete', e)}>
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={4} className="text-muted-foreground text-center">No skills match this search.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
        {pages > 1 ? (
          <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t">
            <span className="text-muted-foreground text-sm" data-testid="sd-page">Page {pageIndex + 1} of {pages}</span>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" disabled={pageIndex === 0} onClick={() => setPage(pageIndex - 1)}>Previous</Button>
              <Button type="button" size="sm" variant="outline" disabled={pageIndex >= pages - 1} onClick={() => setPage(pageIndex + 1)} data-testid="sd-next">Next</Button>
            </div>
          </CardFooter>
        ) : null}
      </Card>

      <Dialog open={Boolean(dialog)} onOpenChange={(open) => { if (!open) closeDialog(); }}>
        <DialogContent className="flex max-h-[90vh] flex-col gap-4 overflow-y-auto sm:max-w-2xl" data-testid="sd-dialog">
          {isForm ? (
            <form
              noValidate
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                submit(false);
              }}
            >
              <DialogHeader>
                <DialogTitle className="pr-10">{dialog.mode === 'add' ? 'Add skill' : `Edit ${dialog.entry.name}`}</DialogTitle>
                <DialogDescription>
                  Names are matched as whole words in CV and profile text. Aliases are other names for the same skill.
                </DialogDescription>
              </DialogHeader>
              <FieldGroup>
                <Field data-invalid={fieldErrors.name ? 'true' : undefined}>
                  <FieldLabel htmlFor="sd-name">Skill name</FieldLabel>
                  <Input
                    id="sd-name"
                    value={form.name}
                    maxLength={60}
                    autoComplete="off"
                    aria-invalid={fieldErrors.name ? true : undefined}
                    onChange={(e) => updateForm('name', e.target.value)}
                    data-testid="sd-name"
                  />
                  <FieldDescription>Shown to students. Letters, digits, spaces and + # . / &amp; - &apos; · up to 60 characters.</FieldDescription>
                  <FieldError>{fieldErrors.name}</FieldError>
                </Field>
                {renaming ? (
                  <Alert data-testid="sd-rename-note">
                    <AlertDescription>The previous name “{dialog.entry.name}” will be kept as an alias, so CVs that use it still match and saved skills still count as the same skill.</AlertDescription>
                  </Alert>
                ) : null}
                <Field data-invalid={fieldErrors.aliases ? 'true' : undefined}>
                  <FieldLabel htmlFor="sd-aliases">Aliases (one per line)</FieldLabel>
                  <Textarea
                    id="sd-aliases"
                    rows={4}
                    value={form.aliasesText}
                    aria-invalid={fieldErrors.aliases ? true : undefined}
                    onChange={(e) => updateForm('aliasesText', e.target.value)}
                    data-testid="sd-aliases"
                  />
                  <FieldDescription>Up to 20. A name used by another skill is refused.</FieldDescription>
                  <FieldError>{fieldErrors.aliases}</FieldError>
                </Field>
                <Field orientation="horizontal">
                  <Checkbox
                    id="sd-match-case"
                    checked={form.matchCase}
                    onCheckedChange={(v) => updateForm('matchCase', Boolean(v))}
                    data-testid="sd-match-case"
                  />
                  <div className="flex flex-1 flex-col gap-1">
                    <FieldLabel htmlFor="sd-match-case">Match capitalisation exactly</FieldLabel>
                    <FieldDescription>
                      Use for names that are also ordinary words: with this on, “Swift” matches but “swift delivery” does not.
                    </FieldDescription>
                  </div>
                </Field>
              </FieldGroup>
              {warnings.length ? (
                <Alert data-testid="sd-warnings">
                  <CircleAlert aria-hidden="true" />
                  <AlertTitle>Check before saving</AlertTitle>
                  <AlertDescription>
                    <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
                      {warnings.map((w) => (
                        <li key={`${w.code}-${w.name}`}>{w.text}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              ) : null}
              {dialogError ? (
                <Alert variant="destructive" data-testid="sd-dialog-error">
                  <AlertDescription className="flex flex-wrap items-center gap-2">
                    {dialogError}
                    {conflict ? <Button type="button" size="sm" variant="outline" onClick={load}>Reload</Button> : null}
                  </AlertDescription>
                </Alert>
              ) : null}
              <TestTextPanel draft={draft} idPrefix="sd-draft" />
              <DialogFooter className="flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={closeDialog} disabled={saving}>Cancel</Button>
                {warnings.length ? (
                  <Button type="button" onClick={() => submit(true)} disabled={saving} data-testid="sd-save-anyway">
                    {saving ? 'Saving…' : 'Save anyway'}
                  </Button>
                ) : (
                  <Button type="submit" disabled={saving || !form.name.trim()} data-testid="sd-save">
                    {saving ? 'Saving…' : dialog.mode === 'add' ? 'Add skill' : 'Save changes'}
                  </Button>
                )}
              </DialogFooter>
            </form>
          ) : null}

          {dialog?.mode === 'delete' ? (
            <>
              <DialogHeader>
                <DialogTitle className="pr-10">Delete {dialog.entry.name}?</DialogTitle>
                <DialogDescription>
                  Names removed: {[dialog.entry.name, ...dialog.entry.aliases].join(', ')}.
                </DialogDescription>
              </DialogHeader>
              <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm" data-testid="sd-delete-effects">
                <li>Keyword-only suggestions will no longer find these names.</li>
                <li>AI suggestions can still suggest this skill when the CV shows it.</li>
                <li>These names will no longer count as the same skill when checking for duplicates. For example, a student who has “{dialog.entry.aliases[0] || dialog.entry.name}” could be offered a differently written version. Exact, capitalisation and spacing variants are still recognised.</li>
                <li>Skills that students and employers have already saved are not changed.</li>
              </ul>
              {dialogError ? (
                <Alert variant="destructive" data-testid="sd-dialog-error">
                  <AlertDescription className="flex flex-wrap items-center gap-2">
                    {dialogError}
                    {conflict ? <Button type="button" size="sm" variant="outline" onClick={load}>Reload</Button> : null}
                  </AlertDescription>
                </Alert>
              ) : null}
              <DialogFooter className="flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={closeDialog} disabled={saving}>Cancel</Button>
                <Button type="button" variant="destructive" onClick={() => submit(false)} disabled={saving} data-testid="sd-confirm-delete">
                  {saving ? 'Deleting…' : 'Delete skill'}
                </Button>
              </DialogFooter>
            </>
          ) : null}

          {dialog?.mode === 'reset' ? (
            <>
              <DialogHeader>
                <DialogTitle className="pr-10">Reset to the built-in list?</DialogTitle>
                <DialogDescription>
                  All changes made here (version {view.version}, {fmt(view.counts.entries)} skills) are replaced by the built-in list of 305 skills.
                </DialogDescription>
              </DialogHeader>
              <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm">
                <li>Added skills and aliases are removed; edited and deleted skills return as they were.</li>
                <li>The reset is recorded in the audit log. Skills that students and employers have already saved are not changed.</li>
              </ul>
              {dialogError ? (
                <Alert variant="destructive" data-testid="sd-dialog-error">
                  <AlertDescription className="flex flex-wrap items-center gap-2">
                    {dialogError}
                    {conflict ? <Button type="button" size="sm" variant="outline" onClick={load}>Reload</Button> : null}
                  </AlertDescription>
                </Alert>
              ) : null}
              <DialogFooter className="flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={closeDialog} disabled={saving}>Cancel</Button>
                <Button type="button" variant="destructive" onClick={() => submit(false)} disabled={saving} data-testid="sd-confirm-reset">
                  {saving ? 'Resetting…' : 'Reset to built-in list'}
                </Button>
              </DialogFooter>
            </>
          ) : null}

          {dialog?.mode === 'test' ? (
            <>
              <DialogHeader>
                <DialogTitle className="pr-10">Test text</DialogTitle>
                <DialogDescription>See which skills keyword matching would suggest from this text with the saved dictionary.</DialogDescription>
              </DialogHeader>
              <TestTextPanel idPrefix="sd-saved" />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={closeDialog}>Close</Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
