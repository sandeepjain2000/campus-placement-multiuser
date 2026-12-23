import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/adminAuth';
import { auditNewValues, getRequestClientIp, writeAuditLog } from '@/lib/auditLog';
import { impersonationForbiddenResponse, isImpersonating } from '@/lib/impersonation';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { NO_STORE, buildDictionaryView, loadDictionaryState } from '@/lib/skillDictionary/adminView';
import {
  SKILL_DICTIONARY_MESSAGES as M,
  SKILL_DICTIONARY_SCHEMA,
  applyDictionaryChange,
  currentEntries,
  sanitiseStoredDictionary,
} from '@/lib/skillDictionary/rules';
import { writeSkillDictionary } from '@/lib/skillDictionary/store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * SuperAdmin → Settings → Skill dictionary (Skill Dictionary Management).
 *
 * GET  → the dictionary in use (built-in or stored copy), version and counts.
 * POST { op: 'add' | 'edit' | 'delete' | 'reset', baseVersion, key?, entry?, confirmWarnings? }
 *   One change per request, saved at once, only if nobody else saved since `baseVersion` (409 otherwise).
 *   The first change stores a full copy of the built-in dictionary with the change applied.
 * Every change writes one audit row (the changed entry only). Saved student and employer skills are never touched.
 */

const ACTIONS = Object.freeze({
  add: 'SKILL_DICTIONARY_ADD',
  edit: 'SKILL_DICTIONARY_EDIT',
  delete: 'SKILL_DICTIONARY_DELETE',
  reset: 'SKILL_DICTIONARY_RESET',
});
const STATUS_BY_CODE = Object.freeze({ not_found: 404, invalid: 400, confirm_warnings: 400, too_many_entries: 400, too_large: 400, invalid_request: 400 });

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
  let state;
  try {
    state = await loadDictionaryState();
  } catch {
    return fail(503, 'storage_unavailable', { error: "The skill dictionary couldn't be loaded right now. Try again in a minute." });
  }
  return NextResponse.json(buildDictionaryView(state), { headers: NO_STORE });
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
    state = await loadDictionaryState();
  } catch {
    return fail(503, 'storage_unavailable');
  }
  if (state.clean.version !== baseVersion) return fail(409, 'version_conflict');

  const result = applyDictionaryChange(state.clean.useBuiltIn ? null : state.clean.entries, {
    op: body.op,
    key: typeof body.key === 'string' ? body.key : undefined,
    entry: body.entry,
    confirmWarnings: body.confirmWarnings === true,
  });
  if (!result.ok) {
    return fail(STATUS_BY_CODE[result.code] || 400, result.code, {
      error: result.message,
      ...(result.fields ? { fields: result.fields } : {}),
      ...(result.warnings ? { warnings: result.warnings } : {}),
    });
  }

  const version = baseVersion + 1;
  const updatedAt = new Date().toISOString();
  const value = result.reset
    ? { schema: SKILL_DICTIONARY_SCHEMA, version, updatedAt, updatedBy: String(session.user.id), reset: true }
    : { schema: SKILL_DICTIONARY_SCHEMA, version, updatedAt, updatedBy: String(session.user.id), entries: result.entries };

  try {
    const saved = await writeSkillDictionary({ baseVersion, value });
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
    // The changed entry only (or counts for a reset). Never the whole list, never any test text.
    oldValues: result.reset
      ? { version: baseVersion, source: state.clean.useBuiltIn ? 'built-in' : 'stored', entryCount: state.entries.length }
      : { version: baseVersion, entry: result.before },
    newValues: auditNewValues(
      result.summary,
      result.reset ? { version, source: 'built-in' } : { version, entry: result.after, ...(result.keptAlias ? { keptAlias: result.keptAlias } : {}) },
    ),
    ipAddress: getRequestClientIp(request),
  });

  const clean = sanitiseStoredDictionary(value);
  const entries = clean.useBuiltIn ? currentEntries(null) : clean.entries;
  return NextResponse.json(
    { success: true, summary: result.summary, keptAlias: result.keptAlias || null, ...buildDictionaryView({ clean, entries }) },
    { headers: NO_STORE },
  );
}

const handlers = withApiHandlers(
  { GET: __platform_GET, POST: __platform_POST },
  { context: 'api_admin_skill_dictionary' },
);
export const GET = handlers.GET;
export const POST = handlers.POST;
