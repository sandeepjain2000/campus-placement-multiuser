/** @jest-environment node */
/** Skill Dictionary Management: cache use, rebuild-by-version, fallback and the version-checked write. */
const mockInvalidate = jest.fn();
jest.mock('@/lib/platformSettings', () => ({
  getPlatformSettings: jest.fn(async () => ({})),
  invalidatePlatformSettingsCache: (...a) => mockInvalidate(...a),
}));
jest.mock('@/lib/db', () => ({ query: jest.fn(async () => { throw new Error('no database in tests'); }) }));

const { BUILT_IN_SKILL_DICTIONARY, compileSkillDictionary } = require('@/lib/suggestSkillsFromResume');
const {
  SKILL_DICTIONARY_WRITE_SQL,
  __resetSkillDictionaryMemoForTests,
  getSkillDictionary,
  readStoredSkillDictionary,
  resolveSkillDictionary,
  writeSkillDictionary,
} = require('@/lib/skillDictionary/store');

const record = (version, extra = {}) => ({
  schema: 1, version, updatedAt: `2026-12-17T10:00:0${version}.000Z`,
  entries: [{ name: 'Python', aliases: [], matchCase: false }, { name: 'LangChain', aliases: [], matchCase: false }],
  ...extra,
});

beforeEach(() => {
  __resetSkillDictionaryMemoForTests();
  mockInvalidate.mockClear();
});

describe('cache and rebuild (R21)', () => {
  test('patterns are compiled once per stored version, not per request', () => {
    const compile = jest.fn(compileSkillDictionary);
    const a = resolveSkillDictionary(record(1), { compile });
    const b = resolveSkillDictionary(record(1), { compile });
    expect(compile).toHaveBeenCalledTimes(1);
    expect(b).toBe(a);
    expect(a).toMatchObject({ source: 'stored', version: 1, entryCount: 2 });
    resolveSkillDictionary(record(2), { compile });
    expect(compile).toHaveBeenCalledTimes(2);
  });

  test('nothing stored or a reset record → the built-in dictionary (no compile)', () => {
    const compile = jest.fn(compileSkillDictionary);
    expect(resolveSkillDictionary(null, { compile })).toBe(BUILT_IN_SKILL_DICTIONARY);
    expect(resolveSkillDictionary({ schema: 1, version: 3, reset: true }, { compile })).toBe(BUILT_IN_SKILL_DICTIONARY);
    expect(compile).not.toHaveBeenCalled();
  });

  test('unreadable data → built-in, one fixed warning per version, never any content', () => {
    const warn = jest.fn();
    const bad = { schema: 99, version: 5, updatedAt: 'x', entries: [{ name: 'SecretSkillName', aliases: [] }] };
    expect(resolveSkillDictionary(bad, { warn })).toBe(BUILT_IN_SKILL_DICTIONARY);
    resolveSkillDictionary(bad, { warn });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith('[skill-dictionary] stored dictionary unreadable, using the built-in list');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('SecretSkillName');
  });

  test('getSkillDictionary reads through the settings cache and never throws', async () => {
    const stored = await getSkillDictionary({ loadSettings: async () => ({ skillDictionary: record(7) }) });
    expect(stored).toMatchObject({ source: 'stored', version: 7 });
    expect(await getSkillDictionary({ loadSettings: async () => { throw new Error('db down'); } })).toBe(BUILT_IN_SKILL_DICTIONARY);
    expect(await getSkillDictionary({ loadSettings: async () => ({}) })).toBe(BUILT_IN_SKILL_DICTIONARY);
    // Default loader: the platform settings cache (mocked here).
    expect(await getSkillDictionary()).toBe(BUILT_IN_SKILL_DICTIONARY);
  });
});

describe('version-checked write (R19, R23)', () => {
  test('one statement on platform_settings only, conditional on the stored version', async () => {
    const q = jest.fn(async () => ({ rows: [{ id: 1 }] }));
    const value = record(4);
    await expect(writeSkillDictionary({ baseVersion: 3, value }, q)).resolves.toEqual({ ok: true });
    expect(q).toHaveBeenCalledTimes(1);
    const [sql, params] = q.mock.calls[0];
    expect(sql).toBe(SKILL_DICTIONARY_WRITE_SQL);
    expect(params).toEqual([3, JSON.stringify(value)]);
    expect(sql).toMatch(/ON CONFLICT \(id\) DO UPDATE/);
    expect(sql).toMatch(/jsonb_set\(COALESCE\(platform_settings\.settings, '\{\}'::jsonb\), '\{skillDictionary\}'/);
    expect(sql).toMatch(/WHERE \(CASE WHEN \(platform_settings\.settings #>> '\{skillDictionary,version\}'\) ~ '\^\[0-9\]\{1,9\}\$'/);
    expect(sql).toMatch(/ELSE 0 END\) = \$1/);
    // Table names after INTO / FROM / JOIN / UPDATE (not the "DO UPDATE SET" clause of the upsert).
    const tables = [...sql.matchAll(/\b(?:INTO|FROM|JOIN)\s+([a-z_]+)|(?<!DO\s)\bUPDATE\s+(?!SET\b)([a-z_]+)/gi)].map((m) => m[1] || m[2]);
    expect(new Set(tables)).toEqual(new Set(['platform_settings']));
    expect(mockInvalidate).toHaveBeenCalledTimes(1);
  });

  test('someone else saved first → version_conflict, nothing else attempted', async () => {
    const q = jest.fn(async () => ({ rows: [] }));
    await expect(writeSkillDictionary({ baseVersion: 3, value: record(4) }, q)).resolves.toEqual({ ok: false, code: 'version_conflict' });
    expect(q).toHaveBeenCalledTimes(1);
  });

  test('database error propagates (the route answers with a fixed message)', async () => {
    const q = jest.fn(async () => { throw new Error('connection refused'); });
    await expect(writeSkillDictionary({ baseVersion: 0, value: record(1) }, q)).rejects.toThrow('connection refused');
  });

  test('readStoredSkillDictionary reads only the namespace', async () => {
    const q = jest.fn(async () => ({ rows: [{ sd: record(2) }] }));
    expect(await readStoredSkillDictionary(q)).toEqual(record(2));
    expect(q.mock.calls[0][0]).toBe(`SELECT settings -> 'skillDictionary' AS sd FROM platform_settings WHERE id = 1`);
    expect(await readStoredSkillDictionary(jest.fn(async () => ({ rows: [] })))).toBeNull();
    expect(await readStoredSkillDictionary(jest.fn(async () => ({ rows: [{ sd: [1, 2] }] })))).toBeNull();
  });
});
