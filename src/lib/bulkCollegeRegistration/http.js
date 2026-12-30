/** Request handling shared by every /api/admin/bulk-college-registration route. */
import { NextResponse } from 'next/server';
import { isUuid, requireSuperAdmin } from '@/lib/adminAuth';
import { getRequestClientIp } from '@/lib/auditLog';
import { impersonationForbiddenResponse, isImpersonating } from '@/lib/impersonation';
import { credentialsFromFile, credentialsFromPassword } from './credentials';
import { BulkError } from './errors';
import { resultsFile, templateFile } from './export';
import { parseUpload } from './parse';
import { exportRecords, getCollegeHistory, getRow, listBatches, listRecords, mapRecord, pageSizeOf, tablesReady } from './queries';
import * as service from './service';
import { BATCH_PAGE_SIZE, GROUP_SIZE, MAX_FILE_BYTES, VERIFICATION_FILTERS } from './statuses';

const MAX_BODY = MAX_FILE_BYTES + 64 * 1024;
const NO_STORE = { 'Cache-Control': 'no-store' };
const json = (body, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

function sameOrigin(request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  let host;
  try { host = new URL(origin).host; } catch { return false; }
  const allowed = [request.headers.get('x-forwarded-host'), request.headers.get('host'), new URL(request.url).host].filter(Boolean);
  return allowed.includes(host);
}

function guarded(fn) {
  return async (request, ctx) => {
    try {
      const auth = await requireSuperAdmin();
      if (auth.error) return json({ error: auth.error }, auth.status);
      if (isImpersonating(auth.session)) return impersonationForbiddenResponse();
      if (request.method !== 'GET' && !sameOrigin(request)) return json({ error: 'Request refused.' }, 403);
      if (!(await tablesReady())) return json({ error: 'Bulk college registration is not available on this server yet.', code: 'unavailable' }, 503);
      const params = ctx?.params ? await ctx.params : {};
      if (params.id !== undefined && !isUuid(params.id)) throw new BulkError('Not found.', 404, 'not_found');
      const actor = { id: auth.session.user.id, ip: getRequestClientIp(request) };
      const out = await fn({ request, actor, id: params.id, search: new URL(request.url).searchParams });
      return out instanceof Response ? out : json(out);
    } catch (e) {
      if (e instanceof BulkError) return json({ error: e.message, code: e.code }, e.status);
      // Only the code is logged: request contents may include passwords.
      console.error('Bulk college registration error:', e?.code || e?.name || 'error');
      return json({ error: 'Something went wrong. Check the tracking list before trying again.' }, 500);
    }
  };
}

/** Reads the body with a hard size cap. */
async function readForm(request) {
  const type = request.headers.get('content-type') || '';
  if (!type.startsWith('multipart/form-data')) throw new BulkError('Send the upload as a form.');
  const tooBig = new BulkError('This file is larger than 2 MB.', 413, 'file_too_large');
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw tooBig;
  const chunks = []; let size = 0;
  try {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BODY) { await reader.cancel(); throw tooBig; }
      chunks.push(value);
    }
    return await new Response(Buffer.concat(chunks), { headers: { 'content-type': type } }).formData();
  } catch (e) {
    if (e instanceof BulkError) throw e;
    throw new BulkError('The upload could not be read. Try again.');
  }
}

const text = (form, k) => (typeof form.get(k) === 'string' ? form.get(k) : '');
const hasFile = (form) => typeof form.get('file')?.arrayBuffer === 'function';

async function readFile(form) {
  if (!hasFile(form)) throw new BulkError('Choose a file to upload.');
  const f = form.get('file');
  return parseUpload(f.name, Buffer.from(await f.arrayBuffer()));
}

async function readCredentials(form, count = 1) {
  if (hasFile(form)) return credentialsFromFile(await readFile(form));
  const pw = text(form, 'password');
  if (!pw) throw new BulkError('Supply the original file or the password.', 400, 'password_required');
  if (count !== 1) throw new BulkError('A typed password works for one college at a time.');
  return credentialsFromPassword(pw);
}

function download(f) {
  return new Response(f.body, { headers: { ...NO_STORE, 'Content-Type': f.type, 'Content-Disposition': `attachment; filename="${f.name}"` } });
}

function filters(search) {
  const batchId = search.get('batchId') || '';
  if (batchId && !isUuid(batchId)) throw new BulkError('Unknown upload.');
  const verification = search.get('verification') || '';
  if (verification && !VERIFICATION_FILTERS[verification]) throw new BulkError('Unknown verification filter.');
  return {
    batchId, q: (search.get('q') || '').trim().slice(0, 100), status: search.get('status') || '',
    emailStatus: search.get('emailStatus') || '', verification,
  };
}
const format = (search) => (search.get('format') === 'xlsx' ? 'xlsx' : 'csv');

export const handlers = {
  template: guarded(async ({ search }) => download(templateFile(format(search)))),
  preview: guarded(async ({ request }) => service.preview(await readFile(await readForm(request)))),
  batches: guarded(async ({ search }) => {
    const focusId = search.get('focusId') || '';
    if (focusId && !isUuid(focusId)) throw new BulkError('Unknown upload.');
    return {
      ...(await listBatches({
        q: (search.get('q') || '').trim().slice(0, 100),
        page: parseInt(search.get('page'), 10) || 1,
        pageSize: pageSizeOf(search.get('pageSize'), [BATCH_PAGE_SIZE], BATCH_PAGE_SIZE),
        focusId,
      })),
      capacity: await service.capacity(),
    };
  }),
  createBatch: guarded(async ({ request, actor }) => {
    const form = await readForm(request);
    const key = text(form, 'requestKey');
    if (!isUuid(key)) throw new BulkError('Choose the file again.');
    return service.createBatch(await readFile(form), key, actor);
  }),
  reconcile: guarded(async ({ request, id }) => service.reconcile(id, credentialsFromFile(await readFile(await readForm(request))))),
  resolve: guarded(async ({ actor, id }) => service.finalizeResolved(id, actor)),
  process: guarded(async ({ request, actor, id }) => {
    const form = await readForm(request);
    let ids;
    try { ids = JSON.parse(text(form, 'recordIds')); } catch { ids = null; }
    if (!Array.isArray(ids) || !ids.length || ids.length > GROUP_SIZE || !ids.every((x) => typeof x === 'string' && isUuid(x))) {
      throw new BulkError(`Send between 1 and ${GROUP_SIZE} colleges at a time.`);
    }
    ids = [...new Set(ids)];
    return service.processGroup(actor, id, ids, await readCredentials(form, ids.length), {
      resume: text(form, 'resume') === 'true', confirmed: ids.length === 1 && text(form, 'confirmed') === 'true',
    });
  }),
  records: guarded(async ({ search }) => listRecords(filters(search), parseInt(search.get('page'), 10) || 1, pageSizeOf(search.get('pageSize')))),
  record: guarded(async ({ id, search }) => {
    const historyBeforeId = search.get('historyBeforeId') || '';
    if (historyBeforeId && !isUuid(historyBeforeId)) throw new BulkError('Record not found.', 404, 'not_found');
    const data = await getCollegeHistory(id, { historyBeforeId: historyBeforeId || null });
    if (!data) throw new BulkError('Record not found.', 404, 'not_found');
    return data;
  }),
  retry: guarded(async ({ request, actor, id }) => {
    const form = await readForm(request);
    return service.retry(actor, id, await readCredentials(form), { confirmed: text(form, 'confirmed') === 'true' });
  }),
  resend: guarded(async ({ actor, id }) => service.resend(actor, id)),
  reregister: guarded(async ({ request, actor, id }) => {
    const form = await readForm(request);
    if (text(form, 'confirmed') !== 'true') throw new BulkError('Confirm that you want to register this college again.');
    return service.reregister(actor, id, await readCredentials(form));
  }),
  export: guarded(async ({ search }) => {
    try {
      return download(resultsFile(format(search), await exportRecords(filters(search))));
    } catch (e) {
      if (e?.code === 'export_too_large') throw new BulkError(e.message, 413, 'export_too_large');
      throw e;
    }
  }),
};
