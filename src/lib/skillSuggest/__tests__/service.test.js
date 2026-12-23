/** @jest-environment node */
/**
 * Suggest Skills flow (PH-SEC-02) with injected fakes: consent, allowances, lock, fallbacks, redaction, merge.
 * No database, no storage, no network (DeepSeek is a mocked fetch).
 */
const { readSkillSuggestConfig } = require('@/lib/skillSuggest/config');
const { SKILL_SUGGEST_MESSAGES: M, SKILL_SUGGEST_NOTICE_VERSION: V, SKILL_SUGGEST_UNREADABLE_MESSAGES: U } = require('@/lib/skillSuggest/notice');
const { __resetSkillSuggestLimitsForTests, parseMode, suggestSkillsForStudent } = require('@/lib/skillSuggest/service');
const { __resetReviewLimitsForTests } = require('@/lib/resumeReview/limits');
const { CVS, IDS } = require('./syntheticCvs');

const KEY = 'sk-test-0123456789abcdef';
const ENV_ON = { DEEPSEEK_API_KEY: KEY, SKILL_SUGGEST_AI_APPROVED_NOTICE: V };
const cfg = (env = ENV_ON) => readSkillSuggestConfig(env);

function deps({ config = cfg(), cvText = CVS.management, profileText = '', hasCv = true, cvExtract, skills = [], fetchImpl, now } = {}) {
  const loadContext = jest.fn(async () => ({
    skills,
    hasCv,
    cvExtract: cvExtract ?? (cvText ? { ok: true, partialReason: null } : { ok: false, reason: 'unsupported_format' }),
    cvText,
    profileText,
  }));
  const loadIdentifiers = jest.fn(async () => ({ identifiers: IDS.management }));
  return {
    config,
    q: jest.fn(),
    now,
    loadContext,
    loadIdentifiers,
    fetchImpl: fetchImpl || jest.fn(),
  };
}
const aiReply = (skills) =>
  jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ skills }) }, finish_reason: 'stop' }] }) }));
const run = (body, d, userId = 'u1') => suggestSkillsForStudent({ studentId: 's1', userId, body, deps: d });

beforeEach(() => {
  __resetSkillSuggestLimitsForTests();
  __resetReviewLimitsForTests();
});

describe('input and consent (server-enforced)', () => {
  test('parseMode: legacy {} is keywords only; anything unknown is refused', () => {
    expect(parseMode({})).toBe('keywords');
    expect(parseMode({ mode: 'ai' })).toBe('ai');
    expect(parseMode({ mode: 'llm' })).toBeNull();
    expect(parseMode(null)).toBeNull();
    expect(parseMode([])).toBeNull();
  });

  test('invalid input → 400, nothing read', async () => {
    const d = deps();
    const r = await run({ mode: 'everything' }, d);
    expect(r).toEqual({ status: 400, body: { ok: false, failure: { code: 'invalid_input', message: M.invalid_input } } });
    expect(d.loadContext).not.toHaveBeenCalled();
  });

  test.each([[undefined], [null], ['skills-v0-old'], ['x'.repeat(65)]])('AI with notice %p → 409 before anything is read or sent', async (noticeVersion) => {
    const d = deps();
    const r = await run({ mode: 'ai', noticeVersion }, d);
    expect(r.status).toBe(409);
    expect(r.body.failure.code).toBe('notice_outdated');
    expect(d.loadContext).not.toHaveBeenCalled();
    expect(d.fetchImpl).not.toHaveBeenCalled();
  });

  test('keywords mode never calls the provider, even with a valid notice', async () => {
    const d = deps();
    const r = await run({ mode: 'keywords', noticeVersion: V }, d);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, source: 'cv', aiUsed: false });
    expect(d.fetchImpl).not.toHaveBeenCalled();
    expect(d.loadIdentifiers).not.toHaveBeenCalled();
    expect(r.body.suggestions).toEqual(expect.arrayContaining(['Social Media Marketing', 'Google Ads', 'Market Research']));
  });
});

describe('AI path', () => {
  test('redacted text only; evidenced AI skills merged after keyword skills; invented ones dropped', async () => {
    const fetchImpl = aiReply([
      { name: 'Volunteer Coordination', evidence: 'Coordinated a team of six volunteers' },
      { name: 'Team Leadership', evidence: 'Coordinated a team of six volunteers' }, // "leadership" not shown → dropped
      { name: 'Presentation Skills', evidence: 'presented findings to the regional sales head' },
      { name: 'Python', evidence: 'wrote Python scripts' }, // not in the CV → dropped
      { name: 'MBA', evidence: 'MBA (Marketing)' }, // qualification → dropped
      { name: 'Google Ads', evidence: 'Google Ads campaigns' }, // keywords also find it → listed once
    ]);
    const d = deps({ fetchImpl, skills: ['Leadership'] });
    const r = await run({ mode: 'ai', noticeVersion: V }, d);

    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, aiUsed: true, source: 'cv' });
    expect(r.body.suggestions).toContain('Volunteer Coordination');
    expect(r.body.suggestions).not.toContain('Team Leadership');
    expect(r.body.suggestions).toContain('Presentation Skills');
    expect(r.body.suggestions).not.toContain('Python');
    expect(r.body.suggestions).not.toContain('MBA');
    expect(r.body.suggestions).not.toContain('Leadership'); // already on the profile
    expect(r.body.suggestions.filter((s) => s === 'Google Ads')).toHaveLength(1);
    // AI is the primary source: its skills come first; keyword results fill the remaining places up to 12.
    expect(r.body.suggestions.slice(0, 3)).toEqual(['Volunteer Coordination', 'Presentation Skills', 'Google Ads']);
    expect(r.body.suggestions).toHaveLength(12);
    expect(r.body.suggestions).toContain('Social Media Marketing'); // keyword-only skill still included
    expect(r.body.message).toMatch(/^Found \d+ skills in your CV \(AI\)\. Add the ones that apply\.$/);
    expect(r.body.recommendations).toEqual([]);
    expect(r.body.notes).toContain(M.review_before_saving);

    const sent = fetchImpl.mock.calls[0][1].body;
    for (const secret of ['Rohan', 'Placeholder', 'rohan.placeholder@example.com', '99887 76655', 'Example School of Management']) {
      expect(sent).not.toContain(secret);
    }
    // Existing skill names are sent as context for recommendations (names only).
    expect(JSON.parse(JSON.parse(sent).messages[1].content).existingSkills).toEqual(['Leadership']);
    expect(d.loadIdentifiers).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['no key', { SKILL_SUGGEST_AI_APPROVED_NOTICE: V }],
    ['emergency off', { ...ENV_ON, SKILL_SUGGEST_AI_ENABLED: 'off' }],
    ['notice not approved', { DEEPSEEK_API_KEY: KEY }],
  ])('AI unavailable (%s) → keyword result with a note; nothing sent', async (_l, env) => {
    const d = deps({ config: cfg(env) });
    const r = await run({ mode: 'ai', noticeVersion: V }, d);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, aiUsed: false });
    expect(r.body.notes).toContain(M.ai_unavailable);
    expect(d.fetchImpl).not.toHaveBeenCalled();
    expect(d.loadIdentifiers).not.toHaveBeenCalled();
  });

  test('AI failure or timeout → keyword result with a fixed note (no provider text)', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 503, json: async () => ({ error: 'provider echo' }) }));
    const r = await run({ mode: 'ai', noticeVersion: V }, deps({ fetchImpl }));
    expect(r.body).toMatchObject({ ok: true, aiUsed: false });
    expect(r.body.notes).toContain(M.ai_failed);
    expect(JSON.stringify(r.body)).not.toMatch(/provider echo|503|sk-test/);
  });

  test('AI allowance (5 per hour by default) → then keywords with a note; separate from the overall allowance', async () => {
    const fetchImpl = aiReply([]);
    const d = deps({ fetchImpl, now: 1_000_000 });
    for (let i = 0; i < 5; i += 1) await run({ mode: 'ai', noticeVersion: V }, d);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
    const sixth = await run({ mode: 'ai', noticeVersion: V }, d);
    expect(sixth.status).toBe(200);
    expect(sixth.body.notes).toContain(M.ai_rate_limited);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
    // Another student is not affected.
    await run({ mode: 'ai', noticeVersion: V }, d, 'u2');
    expect(fetchImpl).toHaveBeenCalledTimes(6);
  });
});

describe('allowance, lock and fallbacks', () => {
  test('overall allowance (20 per hour by default) → 429 with retryAfterSec, nothing read', async () => {
    const d = deps({ now: 5_000_000 });
    for (let i = 0; i < 20; i += 1) expect((await run({ mode: 'keywords' }, d)).status).toBe(200);
    const r = await run({ mode: 'keywords' }, d);
    expect(r.status).toBe(429);
    expect(r.body.failure).toEqual({ code: 'rate_limited', message: M.rate_limited });
    expect(r.body.retryAfterSec).toBeGreaterThan(0);
    expect(d.loadContext).toHaveBeenCalledTimes(20);
  });

  test('one run per student at a time → 409 in_progress; the lock is released afterwards', async () => {
    let release;
    const ctx = { skills: [], hasCv: true, cvExtract: { ok: true }, cvText: CVS.tech, profileText: '' };
    const d = deps();
    // First call waits until released; later calls answer at once.
    d.loadContext = jest
      .fn(async () => ctx)
      .mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(ctx); }));
    const first = run({ mode: 'keywords' }, d);
    await new Promise((r) => setImmediate(r));
    const second = await run({ mode: 'keywords' }, d);
    expect(second).toMatchObject({ status: 409, body: { failure: { code: 'in_progress' } } });
    release();
    expect((await first).status).toBe(200);
    expect((await run({ mode: 'keywords' }, d)).status).toBe(200);
  });

  test('CV unreadable → profile text used, and the student is told why', async () => {
    const d = deps({ cvText: '', cvExtract: { ok: false, reason: 'unsupported_format' }, profileText: 'Built dashboards in Power BI and Tableau.' });
    const r = await run({ mode: 'keywords' }, d);
    expect(r.body).toMatchObject({ ok: true, source: 'profile', suggestions: ['Power BI', 'Tableau'] });
    expect(r.body.notes[0]).toBe(`${M.used_profile_cv_unreadable} ${U.unsupported_format}`);
    expect(r.body.message).toMatch(/^Found 2 skills in your profile \(extracted\)\. Add the ones that apply\.$/);
  });

  test('no default CV → profile text with its own note', async () => {
    const d = deps({ hasCv: false, cvText: '', cvExtract: null, profileText: 'Used Figma for wireframing.' });
    const r = await run({ mode: 'keywords' }, d);
    expect(r.body).toMatchObject({ ok: true, source: 'profile' });
    expect(r.body.notes[0]).toBe(M.used_profile_no_cv);
  });

  test('partial CV read → note', async () => {
    const r = await run({ mode: 'keywords' }, deps({ cvExtract: { ok: true, partialReason: 'pages' } }));
    expect(r.body.notes).toContain(M.cv_partial);
  });

  test('no text anywhere → ok:false no_text with the CV reason', async () => {
    const r = await run({ mode: 'keywords' }, deps({ cvText: '', cvExtract: { ok: false, reason: 'no_text' }, profileText: '' }));
    expect(r).toEqual({ status: 200, body: { ok: false, failure: { code: 'no_text', message: M.no_text }, notes: [U.no_text] } });
  });

  test('nothing new found → ok:false no_matches', async () => {
    const r = await run({ mode: 'keywords' }, deps({ cvText: 'Used Python.', skills: ['Python'] }));
    expect(r.body).toMatchObject({ ok: false, failure: { code: 'no_matches', message: M.no_matches } });
  });

  test('no posting-term or extra database lookups: only the context loader reads data', async () => {
    const d = deps({ cvText: 'Configured Salesforce CRM dashboards. General category.' });
    const r = await run({ mode: 'keywords' }, d);
    expect(r.body.suggestions).toEqual(['Salesforce', 'Customer Relationship Management']);
    expect(d.q).not.toHaveBeenCalled();
    expect(d.loadContext).toHaveBeenCalledTimes(1);
  });

  test('keyword-only results say they may be less complete; AI results do not', async () => {
    const kw = await run({ mode: 'keywords' }, deps());
    expect(kw.body.notes).toContain(M.keywords_less_comprehensive);
    const none = await run({ mode: 'keywords' }, deps({ cvText: 'Used Python.', skills: ['Python'] }));
    expect(none.body.notes).toContain(M.keywords_less_comprehensive);
    __resetReviewLimitsForTests();
    const ai = await run({ mode: 'ai', noticeVersion: V }, deps({ fetchImpl: aiReply([]) }));
    expect(ai.body.aiUsed).toBe(true);
    expect(ai.body.notes).not.toContain(M.keywords_less_comprehensive);
  });
});

describe('duplicates across existing skills, keyword and AI suggestions', () => {
  test('aliases count as one skill; stored names are not changed', async () => {
    const cvText = 'Skilled in MS Excel, ReactJS and Tally Prime. Built chatbots with LangChain.';
    const skills = ['Excel'];
    const fetchImpl = aiReply([
      { name: 'Microsoft Excel', evidence: 'Skilled in MS Excel' }, // existing as "Excel"
      { name: 'React', evidence: 'MS Excel, ReactJS and Tally Prime' }, // keyword already gave React
      { name: 'Tally ERP', evidence: 'ReactJS and Tally Prime' }, // keyword already gave Tally
      { name: 'langchain', evidence: 'Built chatbots with LangChain' }, // new, outside the list
      { name: 'LangChain', evidence: 'Built chatbots with LangChain' }, // duplicate of the previous
    ]);
    const r = await run({ mode: 'ai', noticeVersion: V }, deps({ cvText, skills, fetchImpl }));
    // "langchain" takes the student's own spelling from the CV.
    expect(r.body.suggestions).toEqual(['React', 'Tally', 'LangChain']);
    expect(skills).toEqual(['Excel']);
  });
});

describe('"Suggested for you" (AI only)', () => {
  const replyWith = (obj) =>
    jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(obj) }, finish_reason: 'stop' }] }) }));
  const rec = (name, kind = 'to_learn', reason = 'Builds on the Google Ads and Meta Ads campaign work in the CV.') => ({ name, kind, reason });

  test('returned with kind and reason; never a found skill, an existing skill or a CV-named skill', async () => {
    const fetchImpl = replyWith({
      skills: [{ name: 'Google Ads', evidence: 'Google Ads campaigns' }],
      recommendations: [
        rec('Google Analytics', 'may_have', 'Campaign KPI reporting on Google Ads normally uses Google Analytics.'),
        rec('Marketing Automation'),
        rec('Leadership'), // existing skill
        rec('Social Media Marketing'), // found by keywords in the CV
        rec('A/B Testing'),
      ],
    });
    const r = await run({ mode: 'ai', noticeVersion: V }, deps({ fetchImpl, skills: ['Leadership'] }));
    expect(r.body.ok).toBe(true);
    expect(r.body.recommendations).toEqual([
      { name: 'Google Analytics', kind: 'may_have', reason: 'Campaign KPI reporting on Google Ads normally uses Google Analytics.' },
      { name: 'Marketing Automation', kind: 'to_learn', reason: 'Builds on the Google Ads and Meta Ads campaign work in the CV.' },
      { name: 'A/B Testing', kind: 'to_learn', reason: 'Builds on the Google Ads and Meta Ads campaign work in the CV.' },
    ]);
    expect(r.body.suggestions).not.toContain('Google Analytics');
    expect(r.body.message).toMatch(/ \(AI\) and 3 AI-recommended skills\. Add the ones that apply\.$/);
  });

  test('keywords only never has recommendations', async () => {
    const r = await run({ mode: 'keywords' }, deps());
    expect(r.body.recommendations).toEqual([]);
  });

  test('only recommendations and no found skills is still a result', async () => {
    const fetchImpl = replyWith({ skills: [], recommendations: [rec('Marketing Automation')] });
    const r = await run({ mode: 'ai', noticeVersion: V }, deps({ fetchImpl, cvText: 'Interned with the brand team for two months.' }));
    expect(r.body).toMatchObject({ ok: true, suggestions: [] });
    expect(r.body.recommendations.map((x) => x.name)).toEqual(['Marketing Automation']);
  });
});
