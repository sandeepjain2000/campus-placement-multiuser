'use client';

import { useRef } from 'react';
import { Upload } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { GROUP_SIZE, MAX_FILE_BYTES } from '@/lib/bulkCollegeRegistration/statuses';

export const API = '/api/admin/bulk-college-registration';

export async function api(path, fields) {
  let init = { cache: 'no-store' };
  if (fields) {
    const body = new FormData();
    for (const [k, v] of Object.entries(fields)) {
      if (v === undefined || v === null || v === false) continue;
      body.append(k, Array.isArray(v) ? JSON.stringify(v) : v);
    }
    init = { ...init, method: 'POST', body };
  }
  let res;
  try { res = await fetch(`${API}${path}`, init); } catch { throw new Error('Could not reach the server. Check the tracking list before trying again.'); }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || 'Something went wrong. Check the tracking list before trying again.'), { code: json.code, status: res.status });
  return json;
}

export function fileProblem(file) {
  if (!/\.(csv|xlsx?)$/i.test(file.name)) return 'Choose a .csv, .xls or .xlsx file.';
  if (file.size > MAX_FILE_BYTES) return 'This file is larger than 2 MB.';
  return '';
}

/** Sends groups of up to GROUP_SIZE, one after another. */
export async function runGroups({ batchId, ids, file, resume, confirmed, shouldStop, onGroup }) {
  let queue = [...ids];
  while (queue.length) {
    if (shouldStop()) return 'stopped';
    const group = queue.slice(0, GROUP_SIZE);
    const out = await api(`/batches/${batchId}/process`, { file, recordIds: group, resume, confirmed });
    onGroup(out);
    if (out.stopReason === 'capacity') return 'capacity';
    if (!out.results.length) return 'error';
    queue = [...out.unprocessed, ...queue.slice(group.length)];
  }
  return 'done';
}

export const plural = (n, word = 'college') => `${n} ${word}${n === 1 ? '' : 's'}`;
export const when = (v) => (v ? new Date(v).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : '—');

export function allowanceText(c) {
  if (!c) return '';
  if (c.available == null) return 'No daily email limit is set.';
  return `${plural(c.available, 'email')} available today for bulk registration (${c.reserve} of the daily ${c.limit} are kept for other email). Resets ${when(c.resetsAt)}.`;
}

export function Notice({ title, children, error }) {
  return (
    <Alert variant={error ? 'destructive' : 'default'} role={error ? 'alert' : 'status'}>
      {title ? <AlertTitle>{title}</AlertTitle> : null}
      {children ? <AlertDescription className="break-words">{children}</AlertDescription> : null}
    </Alert>
  );
}

export function FileInput({ id, onFile, disabled, label = 'Choose file' }) {
  const ref = useRef(null);
  return (
    <div>
      <input id={id} ref={ref} type="file" accept=".csv,.xls,.xlsx" disabled={disabled} className="sr-only" tabIndex={-1}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
      <Button type="button" variant="outline" disabled={disabled} onClick={() => ref.current?.click()}><Upload />{label}</Button>
    </div>
  );
}

export function DownloadLink({ href, children }) {
  return <a href={href} download className={buttonVariants({ variant: 'outline', size: 'sm' })}>{children}</a>;
}

export function Picker({ label, value, onChange, options }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-muted-foreground text-sm font-medium whitespace-nowrap">{label}:</span>
      <Select items={options} value={value} onValueChange={(v) => v != null && onChange(v)}>
        <SelectTrigger className="w-[11.5rem] max-w-[11.5rem]" aria-label={label}><SelectValue /></SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="start" className="w-auto min-w-(--anchor-width) max-w-[min(24rem,calc(100vw-2rem))] p-1">
          {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

export function Pager({ page, pages, total, pageSize, onPage, onPageSize, pageSizes, label = 'row' }) {
  const size = pageSize || total || 1;
  const from = total ? (page - 1) * size + 1 : 0;
  const to = Math.min(page * size, total);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-sm">
      <span className="text-muted-foreground tabular-nums">{total ? `${from}–${to} of ${total}` : `0 ${label}s`} · Page {page} of {pages}</span>
      <div className="flex flex-wrap items-center gap-2">
        {pageSizes && onPageSize ? (
          <Picker label="Rows" value={String(size)} onChange={(v) => onPageSize(Number(v))}
            options={pageSizes.map((n) => ({ value: String(n), label: String(n) }))} />
        ) : null}
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}

export const FILE_REMINDER = 'This file contains passwords. Keep it secure while colleges are still waiting, then delete it or store it safely.';
