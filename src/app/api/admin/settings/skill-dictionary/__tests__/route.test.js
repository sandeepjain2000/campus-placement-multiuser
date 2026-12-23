/** @jest-environment node */
/**
 * SuperAdmin Skill dictionary routes, end to end against an in-memory platform_settings row (isolated data; no real
 * database). The fake applies the same version-checked write as the real statement.
 */
const mockAuth = jest.fn();
jest.mock('@/lib/adminAuth', () => ({ requireSuperAdmin: (...a) => mockAuth(...a) }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const mockAudit = jest.fn();
jest.mock('@/lib/auditLog', () => ({
  writeAuditLog: (...a) => mockAudit(...a),
  getRequestClientIp: () => '127.0.0.1',
  auditNewValues: jest.requireActual('@/lib/auditLog').auditNewValues,
}));
const mockInvalidate = jest.fn();
jest.mock('@/lib/platformSettings', () => ({ getPlatformSettings: async () => ({}), invalidatePlatformSettingsCache: () => mockInvalidate() }));

// ---- In-memory platform_settings row ----
const world = { settings: { platformName: 'PlacementHub', resumeReview: { enabled: true } }, failNext: null, sql: [] };
const mockQuery = jest.fn(async (sql, params = []) => {
  world.sql.push(sql);
  if (world.failNext) {
    const e = world.failNext;
    world.failNext = null;
    throw e;
  }
  if (/^SELECT settings -> 'skillDictionary' AS sd FROM platform_settings WHERE id = 1$/.test(sql.trim())) {
    return { rows: [{ sd: world.settings.skillDictionary ?? null }] };
  }
  if (/INSERT INTO platform_settings/.test(sql) && /skillDictionary,version/.test(sql)) {
    const v = world.settings.skillDictionary?.version;
    const stored = Number.isInteger(v) ? v : 0;
    if (stored !== params[0]) return { rows: [] };
    world.settings = { ...world.settings, skillDictionary: JSON.parse(params[1]) };
    return { rows: [{ id: 1 }] };
  }
  throw new Error(`unexpected query: ${sql.slice(0, 60)}`);
});
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));

const { GET, POST } = require('../route');
const { POST: TEST } = require('../test/route');
const { __resetSkillDictionaryMemoForTests } = require('@/lib/skillDictionary/store');
const { SKILL_DICTIONARY_MESSAGES: M } = require('@/lib/skillDictionary/rules');

const ADMIN = { session: { user: { id: '00000000-0000-4000-8000-000000000001', role: 'super_admin' } } };
const req = (body) => ({ json: async () => body, headers: { get: () => null } });
const badJson = { json: async () => { throw new SyntaxError('bad'); }, headers: { get: () => null } };
const view = async () => (await GET()).json();
const change = async (body) => {
  const res = await POST(req(body));
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  world.settings = { platformName: 'PlacementHub', resumeReview: { enabled: true } };
  world.failNext = null;
  world.sql = [];
  mockAuth.mockResolvedValue(ADMIN);
  mockAudit.mockClear();
  mockInvalidate.mockClear();
  __resetSkillDictionaryMemoForTests();
});

describe('access (R24)', () => {
  test.each([
    ['no session', { error: 'Unauthorized', status: 401 }, 401],
    ['not a SuperAdmin', { error: 'Forbidden', status: 403 }, 403],
  ])('%s → refused on every endpoint, nothing read or written', async (_l, auth, status) => {
    mockAuth.mockResolvedValue(auth);
    expect((await GET()).status).toBe(status);
    expect((await POST(req({ op: 'reset', baseVersion: 0 }))).status).toBe(status);
    expect((await TEST(req({ text: 'Python' }))).status).toBe(status);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  test('impersonating → refused on every endpoint, nothing read or written', async () => {
    mockAuth.mockResolvedValue({ session: { user: { id: 'a1', role: 'super_admin', impersonatorId: '00000000-0000-4000-8000-000000000009' } } });
    expect((await GET()).status).toBe(403);
    expect((await POST(req({ op: 'reset', baseVersion: 0 }))).status).toBe(403);
    expect((await TEST(req({ text: 'Python' }))).status).toBe(403);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('view (R6)', () => {
  test('before any change: the built-in list, version 0, 305 skills and 421 names; no-store', async () => {
    const res = await GET();
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const v = await res.json();
    expect(v).toMatchObject({ source: 'built-in', version: 0, counts: { entries: 305, names: 421 }, cacheSeconds: 30 });
    expect(v.entries[0]).toEqual({ key: 'python', name: 'Python', aliases: [], matchCase: false, duplicateCheckOnly: false });
    expect(world.settings).not.toHaveProperty('skillDictionary');
  });

  test('database unavailable → fixed 503', async () => {
    world.failNext = new Error('connection refused');
    const res = await GET();
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain('connection refused');
  });
});

describe('changes (R3, R9–R14, R19, R25)', () => {
  test('first add stores the full built-in copy plus the new skill; audited with the entry only', async () => {
    const r = await change({ op: 'add', baseVersion: 0, entry: { name: 'LangChain', aliases: ['Lang Chain'], matchCase: false } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ success: true, source: 'stored', version: 1, counts: { entries: 306, names: 423 }, summary: 'Added skill "LangChain"' });
    const sd = world.settings.skillDictionary;
    expect(sd).toMatchObject({ schema: 1, version: 1, updatedBy: ADMIN.session.user.id });
    expect(sd.entries).toHaveLength(306);
    // Other namespaces untouched.
    expect(world.settings.resumeReview).toEqual({ enabled: true });
    expect(mockInvalidate).toHaveBeenCalled();
    expect(mockAudit).toHaveBeenCalledTimes(1);
    const audit = mockAudit.mock.calls[0][0];
    expect(audit).toMatchObject({ action: 'SKILL_DICTIONARY_ADD', entityType: 'platform_settings', entityId: null, tenantId: null, userId: ADMIN.session.user.id });
    expect(audit.oldValues).toEqual({ version: 0, entry: null });
    expect(audit.newValues).toEqual({ version: 1, entry: { name: 'LangChain', aliases: ['Lang Chain'], matchCase: false }, summary: 'Added skill "LangChain"' });
    expect(JSON.stringify(audit).length).toBeLessThan(1_000);
  });

  test('edit with rename keeps the old name; delete; then reset — versions increase every time', async () => {
    let r = await change({ op: 'edit', baseVersion: 0, key: 'power bi', entry: { name: 'Microsoft Power BI', aliases: ['PowerBI'], matchCase: false } });
    expect(r.body).toMatchObject({ version: 1, keptAlias: 'Power BI' });
    expect(r.body.entries.find((e) => e.key === 'microsoft power bi').aliases).toEqual(['PowerBI', 'Power BI']);
    expect(mockAudit.mock.calls[0][0]).toMatchObject({
      action: 'SKILL_DICTIONARY_EDIT',
      oldValues: { version: 0, entry: { name: 'Power BI', aliases: ['PowerBI'], matchCase: false } },
      newValues: { version: 1, keptAlias: 'Power BI' },
    });

    r = await change({ op: 'delete', baseVersion: 1, key: 'microsoft excel' });
    expect(r.body).toMatchObject({ version: 2, counts: { entries: 304 } });
    expect(mockAudit.mock.calls[1][0]).toMatchObject({ action: 'SKILL_DICTIONARY_DELETE', oldValues: { version: 1, entry: { name: 'Microsoft Excel' } }, newValues: { version: 2, entry: null } });

    r = await change({ op: 'reset', baseVersion: 2 });
    expect(r.body).toMatchObject({ source: 'built-in', version: 3, counts: { entries: 305, names: 421 } });
    expect(world.settings.skillDictionary).toMatchObject({ schema: 1, version: 3, reset: true });
    expect(world.settings.skillDictionary).not.toHaveProperty('entries');
    expect(mockAudit.mock.calls[2][0]).toMatchObject({
      action: 'SKILL_DICTIONARY_RESET',
      oldValues: { version: 2, source: 'stored', entryCount: 304 },
      newValues: { version: 3, source: 'built-in', summary: 'Reset the skill dictionary to the built-in list' },
    });

    // After a reset the next change starts from a fresh built-in copy.
    r = await change({ op: 'add', baseVersion: 3, entry: { name: 'Pinecone' } });
    expect(r.body).toMatchObject({ version: 4, counts: { entries: 306 } });
  });

  test('concurrent edits: the second admin, still on the old version, is refused and nothing is written', async () => {
    const first = await change({ op: 'add', baseVersion: 0, entry: { name: 'LangChain' } });
    expect(first.status).toBe(200);
    const before = JSON.stringify(world.settings);
    const second = await change({ op: 'add', baseVersion: 0, entry: { name: 'Pinecone' } });
    expect(second).toEqual({ status: 409, body: { error: M.version_conflict, code: 'version_conflict' } });
    expect(JSON.stringify(world.settings)).toBe(before);
    expect(mockAudit).toHaveBeenCalledTimes(1);
  });

  test('race inside the write itself (version changed between read and write) → 409', async () => {
    const realQuery = mockQuery.getMockImplementation();
    mockQuery.mockImplementationOnce(realQuery).mockImplementationOnce(async (sql, params) => {
      world.settings = { ...world.settings, skillDictionary: { schema: 1, version: 5, reset: true } };
      return realQuery(sql, params);
    });
    const r = await change({ op: 'add', baseVersion: 0, entry: { name: 'LangChain' } });
    expect(r.status).toBe(409);
    expect(mockAudit).not.toHaveBeenCalled();
  });

  test('validation, conflicts and warnings are refused with field messages; nothing written or audited', async () => {
    let r = await change({ op: 'add', baseVersion: 0, entry: { name: 'MS Excel' } });
    expect(r).toMatchObject({ status: 400, body: { code: 'invalid', fields: { name: '"MS Excel" is already used by "Microsoft Excel".' } } });
    r = await change({ op: 'add', baseVersion: 0, entry: { name: 'Shell' } });
    expect(r).toMatchObject({ status: 400, body: { code: 'confirm_warnings', error: M.confirm_warnings } });
    expect(r.body.warnings.map((w) => w.code)).toEqual(['common_word']);
    r = await change({ op: 'edit', baseVersion: 0, key: 'nothing here', entry: { name: 'X ray' } });
    expect(r).toMatchObject({ status: 404, body: { code: 'not_found' } });
    expect(world.settings).not.toHaveProperty('skillDictionary');
    expect(mockAudit).not.toHaveBeenCalled();
    // Confirmed warnings are saved.
    r = await change({ op: 'add', baseVersion: 0, entry: { name: 'Shell' }, confirmWarnings: true });
    expect(r.status).toBe(200);
  });

  test.each([
    ['not JSON', badJson],
    ['unknown op', req({ op: 'merge', baseVersion: 0 })],
    ['missing version', req({ op: 'reset' })],
    ['negative version', req({ op: 'reset', baseVersion: -1 })],
    ['array body', req([])],
  ])('bad request (%s) → 400, nothing read', async (_l, request) => {
    const res = await POST(request);
    expect(res.status).toBe(400);
    expect(world.settings).not.toHaveProperty('skillDictionary');
  });

  test('database error on save → fixed 503; previous dictionary unchanged; no audit', async () => {
    await change({ op: 'add', baseVersion: 0, entry: { name: 'LangChain' } });
    const before = JSON.stringify(world.settings);
    const realQuery = mockQuery.getMockImplementation();
    mockQuery.mockImplementationOnce(realQuery).mockImplementationOnce(async () => { throw new Error('connection reset'); });
    const r = await change({ op: 'add', baseVersion: 1, entry: { name: 'Pinecone' } });
    expect(r).toEqual({ status: 503, body: { error: M.storage_unavailable, code: 'storage_unavailable' } });
    expect(JSON.stringify(world.settings)).toBe(before);
    expect(mockAudit).toHaveBeenCalledTimes(1);
  });

  test('only platform_settings is ever queried (no student, employer or job tables)', async () => {
    await change({ op: 'add', baseVersion: 0, entry: { name: 'LangChain' } });
    await change({ op: 'delete', baseVersion: 1, key: 'python' });
    await GET();
    await TEST(req({ text: 'Python and LangChain' }));
    const tables = new Set(world.sql.flatMap((s) => [...s.matchAll(/\b(?:INTO|FROM|JOIN)\s+([a-z_]+)/gi)].map((m) => m[1])));
    expect(tables).toEqual(new Set(['platform_settings']));
  });
});

describe('Test text (R8)', () => {
  const realFetch = global.fetch;
  beforeEach(() => {
    global.fetch = jest.fn(() => { throw new Error('no network in Test text'); });
  });
  afterEach(() => {
    global.fetch = realFetch;
  });
  const test_ = async (body) => {
    const res = await TEST(req(body));
    return { status: res.status, body: await res.json() };
  };

  test('runs the real matcher with education masking and the 12 limit; no AI, no write, no audit', async () => {
    const text = 'Bachelor of Commerce, Accounting and Taxation\nSkills: Tally, GST, MS Excel, Python, SQL, Java, React, Git, Docker, AWS, Figma, Jira, Linux';
    const r = await test_({ text });
    expect(r.status).toBe(200);
    expect(r.body.usingDraft).toBe(false);
    expect(r.body.suggestions).toHaveLength(12);
    // 13 skills on the Skills line; "Accounting" and "Taxation" sit in the education entry and are ignored.
    expect(r.body.totalFound).toBe(13);
    expect(r.body.matches.find((m) => m.name === 'Microsoft Excel')).toEqual({ name: 'Microsoft Excel', fragments: ['MS Excel'], shown: true });
    expect(r.body.matches.find((m) => m.name === 'Linux')).toMatchObject({ shown: false });
    expect([...r.body.ignoredInEducation].sort()).toEqual(['Accounting', 'Taxation']);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(world.settings).not.toHaveProperty('skillDictionary');
    expect(mockAudit).not.toHaveBeenCalled();
  });

  test('a draft is tested without saving; match case respected', async () => {
    const text = 'Wrote Shell scripts. Collected shell samples.';
    let r = await test_({ text, draft: { op: 'add', entry: { name: 'Shell', matchCase: true } } });
    expect(r.body).toMatchObject({ usingDraft: true, suggestions: ['Shell'] });
    expect(r.body.matches[0].fragments).toEqual(['Shell']);
    r = await test_({ text, draft: { op: 'add', entry: { name: 'Shell', matchCase: false } } });
    expect(r.body.matches[0].fragments).toEqual(['Shell', 'shell']);
    expect(world.settings).not.toHaveProperty('skillDictionary');
    // A draft that would conflict is reported, not tested.
    r = await test_({ text, draft: { op: 'add', entry: { name: 'MS Excel' } } });
    expect(r).toMatchObject({ status: 400, body: { code: 'invalid' } });
  });

  test('text limits and bad drafts', async () => {
    expect((await test_({ text: '   ' })).status).toBe(400);
    expect((await test_({ text: 'x'.repeat(20_001) })).status).toBe(400);
    expect((await test_({ text: 'x'.repeat(20_000) })).status).toBe(200);
    expect((await test_({ text: 'Python', draft: { op: 'delete', key: 'python' } })).status).toBe(400);
  });

  test('the pasted text is never logged', async () => {
    const spies = ['log', 'info', 'warn', 'error'].map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
    await test_({ text: 'UniqueSecretPhrase-7731 with Python' });
    const logged = JSON.stringify(spies.map((s) => s.mock.calls));
    spies.forEach((s) => s.mockRestore());
    expect(logged).not.toContain('UniqueSecretPhrase');
  });
});
