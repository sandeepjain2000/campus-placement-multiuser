import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/adminAuth';
import { auditNewValues, getRequestClientIp, writeAuditLog } from '@/lib/auditLog';
import { impersonationForbiddenResponse, isImpersonating } from '@/lib/impersonation';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import {
  CERTIFICATION_CATALOGUE_MESSAGES as M,
  CERTIFICATION_CATALOGUE_SCHEMA,
  applyCatalogueChange,
  sanitiseStoredCatalogue,
} from '@/lib/certificationCatalogue/rules';
import { buildCatalogueAdminView, loadCatalogueState, writeCertificationCatalogue } from '@/lib/certificationCatalogue/store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE = { 'Cache-Control': 'no-store' };
const ACTIONS = Object.freeze({
  add: 'CERTIFICATION_CATALOGUE_ADD',
  edit: 'CERTIFICATION_CATALOGUE_EDIT',
  'set-active': 'CERTIFICATION_CATALOGUE_SET_ACTIVE',
  delete: 'CERTIFICATION_CATALOGUE_DELETE',
  reset: 'CERTIFICATION_CATALOGUE_RESET',
  'restore-missing-starters': 'CERTIFICATION_CATALOGUE_RESTORE',
});
const STATUS_BY_CODE = Object.freeze({ not_found: 404, invalid: 400, too_many_entries: 400, invalid_request: 400 });

const fail = (status, code, extra = {}) =>
  NextResponse.json({ error: M[code] || M.invalid_request, code, ...extra }, { status, headers: NO_STORE });

async function authorise() {
  const auth = await requireSuperAdmin();
  if (auth.error) return { response: NextResponse.json({ error: auth.error }, { status: auth.status }) };
  if (isImpersonating(auth.session)) return { response: impersonationForbiddenResponse() };
  return { session: auth.session };
}

async function __platform_GET() {
  const { response } = await authorise();
  if (response) return response;
  try {
    const state = await loadCatalogueState();
    return NextResponse.json(buildCatalogueAdminView(state), { headers: NO_STORE });
  } catch {
    return fail(503, 'storage_unavailable');
  }
}

async function __platform_POST(request) {
  const { session, response } = await authorise();
  if (response) return response;
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'invalid_request');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || !ACTIONS[body.op]) return fail(400, 'invalid_request');
  const baseVersion = body.baseVersion;
  if (!Number.isInteger(baseVersion) || baseVersion < 0) return fail(400, 'invalid_request');

  let state;
  try {
    state = await loadCatalogueState();
  } catch {
    return fail(503, 'storage_unavailable');
  }
  if (state.clean.version !== baseVersion) return fail(409, 'version_conflict');

  const result = applyCatalogueChange(state.clean.useBuiltIn ? null : state.clean.entries, {
    op: body.op,
    id: typeof body.id === 'string' ? body.id : undefined,
    entry: body.entry,
    active: body.active,
  });
  if (!result.ok) {
    return fail(STATUS_BY_CODE[result.code] || 400, result.code, {
      error: result.message,
      ...(result.fields ? { fields: result.fields } : {}),
    });
  }

  const version = baseVersion + 1;
  const updatedAt = new Date().toISOString();
  const value = result.reset
    ? { schema: CERTIFICATION_CATALOGUE_SCHEMA, version, updatedAt, updatedBy: String(session.user.id), reset: true }
    : { schema: CERTIFICATION_CATALOGUE_SCHEMA, version, updatedAt, updatedBy: String(session.user.id), entries: result.entries };

  try {
    const saved = await writeCertificationCatalogue({ baseVersion, value });
    if (!saved.ok) return fail(409, 'version_conflict');
  } catch {
    return fail(503, 'storage_unavailable');
  }

  void writeAuditLog({
    userId: session.user.id,
    tenantId: null,
    action: ACTIONS[body.op],
    entityType: 'platform_settings',
    entityId: null,
    oldValues: { version: baseVersion, entry: result.before },
    newValues: auditNewValues(result.summary, { version, entry: result.after }),
    ipAddress: getRequestClientIp(request),
  });

  const clean = sanitiseStoredCatalogue(value);
  return NextResponse.json(
    { success: true, summary: result.summary, ...buildCatalogueAdminView({ clean, entries: clean.entries }) },
    { headers: NO_STORE },
  );
}

const handlers = withApiHandlers({ GET: __platform_GET, POST: __platform_POST }, { context: 'api_admin_certification_catalogue' });
export const GET = handlers.GET;
export const POST = handlers.POST;
