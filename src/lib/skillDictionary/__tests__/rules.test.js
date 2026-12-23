/** @jest-environment node */
/** Skill Dictionary Management: validation, conflicts, warnings, changes and stored-data checks (pure). */
const { BUILT_IN_SKILL_ENTRIES } = require('@/lib/suggestSkillsFromResume');
const {
  SKILL_DICTIONARY_LIMITS: L,
  SKILL_DICTIONARY_MESSAGES: M,
  applyDictionaryChange,
  currentEntries,
  entriesForView,
  sanitiseStoredDictionary,
  validateEntryInput,
} = require('@/lib/skillDictionary/rules');

const add = (entry, extra = {}) => applyDictionaryChange(null, { op: 'add', entry, ...extra });
const edit = (key, entry, extra = {}, stored = null) => applyDictionaryChange(stored, { op: 'edit', key, entry, ...extra });

describe('first change copies the whole built-in dictionary', () => {
  test('add: all 305 built-in entries kept unchanged and in order; the new one appended', () => {
    const r = add({ name: 'LangChain', aliases: ['Lang Chain'], matchCase: false });
    expect(r.ok).toBe(true);
    expect(r.entries).toHaveLength(306);
    expect(r.entries.slice(0, 305)).toEqual(BUILT_IN_SKILL_ENTRIES.map((e) => ({ name: e.name, aliases: [...e.aliases], matchCase: e.matchCase })));
    expect(r.entries[305]).toEqual({ name: 'LangChain', aliases: ['Lang Chain'], matchCase: false });
    expect(r).toMatchObject({ before: null, after: { name: 'LangChain' }, summary: 'Added skill "LangChain"' });
  });

  test('the built-in list itself is never modified', () => {
    const r = applyDictionaryChange(null, { op: 'delete', key: 'python' });
    expect(r.entries).toHaveLength(304);
    expect(BUILT_IN_SKILL_ENTRIES).toHaveLength(305);
    expect(currentEntries(null)[0]).toEqual({ name: 'Python', aliases: [], matchCase: false });
  });
});

describe('validation limits (R15)', () => {
  test.each([
    ['empty name', { name: '   ' }, 'name', 'Enter a name.'],
    ['name too long', { name: 'A'.repeat(61) }, 'name', 'Use at most 60 characters.'],
    ['characters outside the allowed set', { name: 'C<script>' }, 'name', "Use letters, digits, spaces and + # . / & - ' only."],
    ['no letter or digit', { name: '+-+' }, 'name', 'Include at least one letter or digit.'],
    ['aliases not a list', { name: 'Kafka Streams', aliases: 'x' }, 'aliases', M.invalid_request],
    ['an invalid alias', { name: 'Kafka Streams', aliases: ['ok', 'bad;alias'] }, 'aliases', '"bad;alias": Use letters, digits'],
    ['more than 20 aliases', { name: 'Kafka Streams', aliases: Array.from({ length: 21 }, (_, i) => `KS alias ${i}`) }, 'aliases', 'Use at most 20 aliases.'],
  ])('%s', (_l, entry, field, message) => {
    const r = validateEntryInput(entry);
    expect(r.ok).toBe(false);
    expect(r.fields[field]).toContain(message);
  });

  test('exactly 60 characters, 20 aliases and every allowed symbol are accepted', () => {
    const r = validateEntryInput({ name: `${'A'.repeat(59)}+`, aliases: [...Array.from({ length: 19 }, (_, i) => `Alias ${i}`), "C#/.NET & Bob's-tool"] });
    expect(r.ok).toBe(true);
    expect(r.entry.aliases).toHaveLength(20);
  });

  test('spaces are trimmed and collapsed; curly apostrophes straightened; blank alias lines ignored', () => {
    expect(validateEntryInput({ name: '  Report   Writing ', aliases: ['', '  ', 'Writer\u2019s  Craft'] }).entry).toEqual({
      name: 'Report Writing', aliases: ["Writer's Craft"], matchCase: false,
    });
  });

  test('exact repeats inside an entry are removed; spelling variants that normalise alike are kept', () => {
    const r = validateEntryInput({ name: 'Report Writing', aliases: ['Report  Writing', 'Report-Writing', 'Report-Writing', 'Report & Writing', 'Report and Writing'] });
    expect(r.entry.aliases).toEqual(['Report-Writing', 'Report & Writing', 'Report and Writing']);
  });

  test('the entry limit (1,000) is enforced on add', () => {
    const stored = Array.from({ length: L.entries }, (_, i) => ({ name: `Skill number ${i}`, aliases: [], matchCase: false }));
    expect(applyDictionaryChange(stored, { op: 'add', entry: { name: 'One more skill' } })).toMatchObject({ ok: false, code: 'too_many_entries' });
  });
});

describe('duplicates and conflicting aliases (R16)', () => {
  test.each([
    ['name equal to another entry\'s alias', { name: 'MS Excel' }, 'name', '"MS Excel" is already used by "Microsoft Excel".'],
    ['name equal after normalisation (case, hyphen)', { name: 'ms-excel' }, 'name', 'already used by "Microsoft Excel"'],
    ['name equal to another entry\'s name', { name: 'python' }, 'name', '"python" is already used by "Python".'],
    ['alias equal to another entry\'s alias', { name: 'Spreadsheets', aliases: ['Excel'] }, 'aliases', '"Excel" is already used by "Microsoft Excel".'],
    ['alias equal to another entry\'s name after "&" normalisation', { name: 'Costing Work', aliases: ['Estimation and Costing'] }, 'aliases', 'already used by "Estimation and Costing"'],
  ])('%s → refused, naming the other entry', (_l, entry, field, message) => {
    const r = add(entry);
    expect(r).toMatchObject({ ok: false, code: 'invalid' });
    expect(r.fields[field]).toContain(message);
  });

  test('an entry may keep its own spelling variants ("&" and "and")', () => {
    const r = edit('estimation and costing', { name: 'Estimation and Costing', aliases: ['Estimation & Costing'], matchCase: false });
    expect(r.ok).toBe(true);
  });
});

describe('false-positive warnings (R17): warn, then save only with confirmation', () => {
  test.each([
    ['short single word', { name: 'Dbt' }, 'short'],
    ['only generic words', { name: 'Advanced Skills' }, 'generic'],
    ['ordinary English word without match case', { name: 'Shell' }, 'common_word'],
    ['nothing long enough to match alone', { name: 'Qt' }, 'duplicate_check_only'],
  ])('%s', (_l, entry, code) => {
    const first = add(entry);
    expect(first).toMatchObject({ ok: false, code: 'confirm_warnings', message: M.confirm_warnings });
    expect(first.warnings.map((w) => w.code)).toContain(code);
    expect(add(entry, { confirmWarnings: true })).toMatchObject({ ok: true });
  });

  test('match case removes the ordinary-word and short-word warnings', () => {
    expect(add({ name: 'Shell', matchCase: true })).toMatchObject({ ok: true });
    expect(add({ name: 'Dbt', matchCase: true })).toMatchObject({ ok: true });
  });

  test('unchanged names are not warned about again when an entry is edited', () => {
    // "Java" (4 letters, ordinary word) is unchanged; only a long new alias is added.
    expect(edit('java', { name: 'Java', aliases: ['Java SE'], matchCase: true })).toMatchObject({ ok: true });
    // Turning match case off on "Java" is warned.
    expect(edit('java', { name: 'Java', aliases: [], matchCase: false }).warnings.map((w) => w.code)).toContain('common_word');
  });
});

describe('editing and renaming (R10, R11)', () => {
  test('rename keeps the previous name as an alias', () => {
    const r = edit('power bi', { name: 'Microsoft Power BI', aliases: ['PowerBI'], matchCase: false });
    expect(r).toMatchObject({ ok: true, keptAlias: 'Power BI' });
    expect(r.after).toEqual({ name: 'Microsoft Power BI', aliases: ['PowerBI', 'Power BI'], matchCase: false });
    expect(r.summary).toBe('Renamed skill "Power BI" to "Microsoft Power BI"; kept the previous name as an alias');
  });

  test('no alias is added when only the capitalisation changes, or when the old name is already listed', () => {
    expect(edit('node.js', { name: 'Node.JS', aliases: ['NodeJS', 'Node js'] }).keptAlias).toBeNull();
    expect(edit('power bi', { name: 'Microsoft Power BI', aliases: ['Power BI'] }).after.aliases).toEqual(['Power BI']);
  });

  test('rename to one of its own aliases: that alias becomes the name and the old name an alias', () => {
    const r = edit('tally', { name: 'Tally Prime', aliases: ['Tally ERP', 'Tally Prime'], matchCase: true }, { confirmWarnings: true });
    expect(r.after).toEqual({ name: 'Tally Prime', aliases: ['Tally ERP', 'Tally'], matchCase: true });
  });

  test('rename at the alias limit asks to remove an alias first', () => {
    const aliases = Array.from({ length: 20 }, (_, i) => `PBI alias ${i}`);
    const r = edit('power bi', { name: 'Microsoft Power BI', aliases });
    expect(r).toMatchObject({ ok: false, code: 'invalid' });
    expect(r.fields.aliases).toBe(M.rename_alias_limit);
  });

  test('a skill that no longer exists', () => {
    expect(edit('no such skill', { name: 'X ray' })).toMatchObject({ ok: false, code: 'not_found', message: M.not_found });
    expect(applyDictionaryChange(null, { op: 'delete', key: 'no such skill' })).toMatchObject({ ok: false, code: 'not_found' });
  });

  test('delete removes only that entry', () => {
    const r = applyDictionaryChange(null, { op: 'delete', key: 'microsoft excel' });
    expect(r.entries.find((e) => e.name === 'Microsoft Excel')).toBeUndefined();
    expect(r.entries).toHaveLength(304);
    expect(r.summary).toBe('Deleted skill "Microsoft Excel"');
    expect(r.before).toEqual({ name: 'Microsoft Excel', aliases: ['MS Excel', 'Excel'], matchCase: true });
  });

  test('reset and invalid operations', () => {
    expect(applyDictionaryChange([], { op: 'reset' })).toMatchObject({ ok: true, reset: true });
    expect(applyDictionaryChange(null, { op: 'merge' })).toMatchObject({ ok: false, code: 'invalid_request' });
    expect(applyDictionaryChange(null, null)).toMatchObject({ ok: false, code: 'invalid_request' });
  });
});

describe('stored-data checks (R22)', () => {
  const good = { schema: 1, version: 4, updatedAt: '2026-12-17T10:00:00.000Z', entries: [{ name: 'Python', aliases: [], matchCase: false }] };

  test('nothing stored, or a reset record → built-in list without a warning', () => {
    expect(sanitiseStoredDictionary(null)).toMatchObject({ useBuiltIn: true, warning: null, version: 0 });
    expect(sanitiseStoredDictionary({ schema: 1, version: 9, reset: true })).toMatchObject({ useBuiltIn: true, warning: null, version: 9 });
  });

  test.each([
    ['not an object', 'text'],
    ['an array', []],
    ['another schema', { ...good, schema: 2 }],
    ['entries not a list', { ...good, entries: { a: 1 } }],
    ['too large', { ...good, entries: [{ name: 'Python', aliases: ['x'.repeat(60)], matchCase: false }], pad: 'y'.repeat(L.storedBytes) }],
  ])('%s → built-in list with a fixed warning', (_l, raw) => {
    const r = sanitiseStoredDictionary(raw);
    expect(r.useBuiltIn).toBe(true);
    expect(r.warning).toBe('stored dictionary unreadable, using the built-in list');
  });

  test('invalid or conflicting entries are skipped; the rest are used', () => {
    const r = sanitiseStoredDictionary({
      ...good,
      entries: [
        { name: 'Python', aliases: ['Py3'], matchCase: false },
        { name: '<bad>', aliases: [], matchCase: false },
        { name: 'Snake lang', aliases: ['py3'], matchCase: false }, // conflicts with Python's alias
        { name: 'Ruby', aliases: 'x' },
        null,
        { name: '  Untrimmed ', aliases: [] }, // validation would change it → treated as invalid
        { name: 'Go', aliases: ['Golang'], matchCase: false },
      ],
    });
    expect(r).toMatchObject({ useBuiltIn: false, skipped: 5, warning: '5 invalid stored entries skipped', version: 4 });
    expect(r.entries.map((e) => e.name)).toEqual(['Python', 'Go']);
  });

  test('a valid empty list is used as an empty dictionary', () => {
    expect(sanitiseStoredDictionary({ ...good, entries: [] })).toMatchObject({ useBuiltIn: false, entries: [], skipped: 0, warning: null });
  });

  test('the admin view marks entries that are only used for duplicate checks', () => {
    const v = entriesForView([{ name: 'Qt', aliases: [], matchCase: false }, { name: 'C', aliases: ['C programming'], matchCase: false }]);
    expect(v).toEqual([
      { key: 'qt', name: 'Qt', aliases: [], matchCase: false, duplicateCheckOnly: true },
      { key: 'c', name: 'C', aliases: ['C programming'], matchCase: false, duplicateCheckOnly: false },
    ]);
  });
});
