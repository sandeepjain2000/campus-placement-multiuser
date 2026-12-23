import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/adminAuth';
import { impersonationForbiddenResponse, isImpersonating } from '@/lib/impersonation';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { NO_STORE, loadDictionaryState } from '@/lib/skillDictionary/adminView';
import { SKILL_DICTIONARY_LIMITS, SKILL_DICTIONARY_MESSAGES as M, applyDictionaryChange } from '@/lib/skillDictionary/rules';
import { resolveSkillDictionary } from '@/lib/skillDictionary/store';
import {
  compileSkillDictionary,
  explainSkillMatches,
  suggestSkillsFromResumeText,
} from '@/lib/suggestSkillsFromResume';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAX_SUGGESTIONS = 12;

/**
 * SuperAdmin "Test text": runs the real keyword matcher (education-entry masking and the 12-suggestion limit
 * included) on pasted text, against the saved dictionary or an unsaved draft of one entry.
 * No AI call, no database write, no audit row; the text is never stored or logged.
 *
 * POST { text: string, draft?: { op: 'add' | 'edit', key?, entry } }
 */

const fail = (status, code, extra = {}) =>
  NextResponse.json({ error: M[code] || M.invalid_request, code, ...extra }, { status, headers: NO_STORE });

async function __platform_POST(request) {
  const auth = await requireSuperAdmin();
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (isImpersonating(auth.session)) return impersonationForbiddenResponse();

  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'invalid_request');
  }
  const text = typeof body?.text === 'string' ? body.text : '';
  if (!text.trim()) return fail(400, 'invalid', { error: 'Paste some text to test.', fields: { text: 'Paste some text to test.' } });
  if (text.length > SKILL_DICTIONARY_LIMITS.testTextMaxLength) {
    const max = SKILL_DICTIONARY_LIMITS.testTextMaxLength.toLocaleString('en-IN');
    return fail(400, 'invalid', { error: `Use at most ${max} characters.`, fields: { text: `Use at most ${max} characters.` } });
  }

  let state;
  try {
    state = await loadDictionaryState();
  } catch {
    return fail(503, 'storage_unavailable', { error: "The skill dictionary couldn't be loaded right now. Try again in a minute." });
  }

  let dict = resolveSkillDictionary(state.raw);
  let usingDraft = false;
  if (body.draft != null) {
    const draft = body.draft;
    if (!draft || typeof draft !== 'object' || !['add', 'edit'].includes(draft.op)) return fail(400, 'invalid_request');
    const applied = applyDictionaryChange(state.clean.useBuiltIn ? null : state.clean.entries, {
      op: draft.op,
      key: typeof draft.key === 'string' ? draft.key : undefined,
      entry: draft.entry,
      confirmWarnings: true, // warnings are shown when saving; testing a draft never saves
    });
    if (!applied.ok) {
      return fail(applied.code === 'not_found' ? 404 : 400, applied.code, {
        error: applied.message,
        ...(applied.fields ? { fields: applied.fields } : {}),
      });
    }
    dict = compileSkillDictionary(applied.entries, { version: state.clean.version, source: 'stored' });
    usingDraft = true;
  }

  const suggestions = suggestSkillsFromResumeText(text, [], MAX_SUGGESTIONS, dict);
  const allSuggestions = suggestSkillsFromResumeText(text, [], 1_000, dict);
  const explained = explainSkillMatches(text, dict);
  const byName = new Map(explained.map((e) => [e.name, e]));
  return NextResponse.json(
    {
      usingDraft,
      suggestions,
      totalFound: allSuggestions.length,
      matches: allSuggestions.map((name) => ({ name, fragments: byName.get(name)?.fragments || [], shown: suggestions.includes(name) })),
      ignoredInEducation: explained.filter((e) => e.ignoredInEducation && !allSuggestions.includes(e.name)).map((e) => e.name),
    },
    { headers: NO_STORE },
  );
}

const handlers = withApiHandlers({ POST: __platform_POST }, { context: 'api_admin_skill_dictionary_test' });
export const POST = handlers.POST;
