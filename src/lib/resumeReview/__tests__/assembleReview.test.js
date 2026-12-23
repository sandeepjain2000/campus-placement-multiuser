const { assembleReview, CATEGORIES } = require('../assembleReview');
const { LOCAL_CHECKS } = require('../localChecks');
const { categoryStatusLine } = require('../messages');

const CV = { id: 'cv-1', label: 'Product CV', uploadedAt: '2026-12-01T10:00:00.000Z' };
const AT = '2026-12-15T10:00:00.000Z';
const ALL_LOCAL = Object.keys(LOCAL_CHECKS);
const EXTRACT_OK = { ok: true, kind: 'pdf', pagesTotal: 1, pagesRead: 1, truncated: false, lowDensity: false, partialReason: null };
const EXTRACT_PARTIAL = { ...EXTRACT_OK, pagesTotal: 9, pagesRead: 6, truncated: true, partialReason: 'pages' };

const localF = (category, type, severity = 'recommended') => ({ id: `local:${type}`, category, type, severity, section: 'Whole CV', quote: null, issue: 'i', suggestion: 's', source: 'local' });
const aiF = (category, type, severity = 'recommended') => ({ id: `ai:${type}`, category, type, severity, section: 'Projects', quote: 'q', issue: 'i', suggestion: 's', source: 'ai' });

const run = (over) => assembleReview({ cv: CV, reviewedAt: AT, extraction: EXTRACT_OK, local: { findings: [], ran: ALL_LOCAL, skipped: [] }, ai: { status: 'done', findings: [] }, ...over });

describe('assembleReview — statuses (R10)', () => {
  test('full AI review with nothing found: every category "No issues found"', () => {
    const r = run();
    for (const c of CATEGORIES) expect(r.categories[c]).toMatchObject({ status: 'none', count: 0, note: null });
    expect(r.localOnly).toBe(false);
  });

  test('issues are counted per category, Fix first; no total or score anywhere', () => {
    const r = run({
      local: { findings: [localF('missing_details', 'missing_email', 'fix'), localF('best_practices', 'length_pages')], ran: ALL_LOCAL, skipped: [] },
      ai: { status: 'done', findings: [aiF('spelling_grammar', 'spelling', 'recommended'), aiF('spelling_grammar', 'grammar', 'fix'), aiF('best_practices', 'vague_description')] },
    });
    expect(r.categories.best_practices).toMatchObject({ status: 'issues', count: 2 });
    expect(r.categories.spelling_grammar).toMatchObject({ status: 'issues', count: 2 });
    expect(r.categories.spelling_grammar.findings[0].severity).toBe('fix');
    expect(r.categories.missing_details).toMatchObject({ status: 'issues', count: 1 });
    expect(JSON.stringify(r)).not.toMatch(/"(score|total|grade|percent|rank)/i);
  });

  test('Check without AI: spelling is "Could not check", mixed categories never say "No issues found" (B1, AC7.8)', () => {
    const r = run({ ai: { status: 'not_requested' } });
    expect(r.localOnly).toBe(true);
    expect(r.categories.spelling_grammar).toMatchObject({ status: 'not_checked', count: 0 });
    expect(r.categories.spelling_grammar.note).toMatch(/Not checked: spelling, grammar/);
    expect(r.categories.best_practices.status).toBe('none_limited');
    expect(r.categories.best_practices.note).toMatch(/vague descriptions/);
    expect(r.categories.missing_details.status).toBe('none_limited');
    expect(r.categories.missing_details.note).toMatch(/entries without descriptions/);
    for (const c of CATEGORIES) expect(r.categories[c].status).not.toBe('none');
  });

  test('local findings still show when AI is unavailable, with "not checked" notes (AC10.4)', () => {
    const r = run({ local: { findings: [localF('best_practices', 'mixed_date_formats', 'optional')], ran: ALL_LOCAL, skipped: [] }, ai: { status: 'timeout' } });
    expect(r.categories.best_practices).toMatchObject({ status: 'issues', count: 1 });
    expect(r.categories.best_practices.note).toMatch(/Not checked/);
    expect(r.ai.message).toMatch(/too long/);
  });

  test('partly read text: no "No issues found" without the partial wording (AC10.2, N4.6)', () => {
    const skipped = ['missing_degree', 'missing_education_years', 'missing_experience_any', 'missing_skills', 'no_headings'];
    const r = run({ extraction: EXTRACT_PARTIAL, local: { findings: [], ran: ALL_LOCAL.filter((t) => !skipped.includes(t)), skipped } });
    expect(r.extraction).toMatchObject({ readable: true, partial: true, partialMessage: 'We read the first 6 of 9 pages.' });
    for (const c of CATEGORIES) expect(['none_partial', 'none_limited']).toContain(r.categories[c].status);
    expect(r.categories.spelling_grammar.status).toBe('none_partial');
    expect(r.categories.missing_details.status).toBe('none_limited');
  });

  test('AI saw only part of the text: no plain "No issues found" for AI categories', () => {
    const r = run({ ai: { status: 'partial', findings: [] } });
    expect(r.categories.spelling_grammar.status).toBe('none_limited');
    expect(r.categories.spelling_grammar.note).toMatch(/first part/);
  });

  test('findings on partly read text say there may be more', () => {
    const r = run({ extraction: EXTRACT_PARTIAL, ai: { status: 'done', findings: [aiF('spelling_grammar', 'spelling', 'fix')] } });
    expect(r.categories.spelling_grammar.note).toMatch(/may be more/);
  });

  test('AI findings are ignored unless the AI step ran', () => {
    const r = run({ ai: { status: 'unavailable', findings: [aiF('spelling_grammar', 'spelling')] } });
    expect(r.categories.spelling_grammar.count).toBe(0);
  });
});

describe('assembleReview — unreadable file', () => {
  test('every category "Could not check"; the reason is kept', () => {
    const r = assembleReview({ cv: CV, reviewedAt: AT, extraction: { ok: false, reason: 'no_text' }, ai: { status: 'not_requested' } });
    expect(r.extraction).toEqual({ readable: false, reason: 'no_text' });
    for (const c of CATEGORIES) expect(r.categories[c]).toEqual({ status: 'not_checked', count: 0, note: null, findings: [] });
  });
});

describe('status lines', () => {
  test('every status has a line', () => {
    expect(categoryStatusLine({ status: 'none_limited' })).toBe('No issues found by the checks that ran');
  });
});
