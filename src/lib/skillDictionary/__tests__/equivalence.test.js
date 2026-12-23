/** @jest-environment node */
/**
 * Skill Dictionary Management R4: a stored copy of the built-in dictionary (exact JSON round trip, as written to
 * platform settings) must behave exactly like the built-in dictionary for every function and every input.
 */
const {
  BUILT_IN_SKILL_DICTIONARY,
  BUILT_IN_SKILL_ENTRIES,
  CURATED_SKILL_NAMES,
  canonicalSkillName,
  compileSkillDictionary,
  knownSkillName,
  skillAliases,
  skillKey,
  suggestSkillsFromResumeText,
} = require('@/lib/suggestSkillsFromResume');
const { sanitiseStoredDictionary } = require('@/lib/skillDictionary/rules');
const { EXISTING_SKILL_SETS, corpusTexts } = require('./corpus');

const BUILT = BUILT_IN_SKILL_DICTIONARY;
const roundTrip = () => JSON.parse(JSON.stringify(BUILT_IN_SKILL_ENTRIES));
const STORED = compileSkillDictionary(roundTrip(), { version: 1, source: 'stored' });

const ALL_NAMES = BUILT_IN_SKILL_ENTRIES.flatMap((e) => [e.name, ...e.aliases]);
const UNKNOWN = ['LangChain', 'Pinecone', 'Quantum Basket Weaving', '  data   science ', 'MS-EXCEL', 'node.JS', 'c#', 'C', 'r', 'GO', ''];

/** One sentence per name in several spellings, so every pattern is exercised. */
function generatedTexts() {
  const out = [];
  for (const n of ALL_NAMES) {
    out.push(`Experienced in ${n}.`, `${n.toLowerCase()} and ${n.toUpperCase()}`, `Used ${n.replace(/\s+/g, '-')} daily`);
  }
  out.push(ALL_NAMES.join(', '), ALL_NAMES.map((n) => n.toLowerCase()).join(' | '));
  return out;
}

describe('the built-in dictionary as data', () => {
  test('305 entries and 421 names, in the original order, with every match-case setting', () => {
    expect(BUILT_IN_SKILL_ENTRIES).toHaveLength(305);
    expect(ALL_NAMES).toHaveLength(421);
    expect(BUILT_IN_SKILL_ENTRIES.filter((e) => e.matchCase).map((e) => e.name)).toEqual([
      'Java', 'Rust', 'Swift', 'Bootstrap', 'React', 'Flask', 'Spring', 'SAS', 'Tally', 'SAP',
      'Microsoft Excel', 'Microsoft Word', 'Microsoft Access', 'Agile',
    ]);
    expect(CURATED_SKILL_NAMES).toEqual(BUILT.names);
    expect(BUILT.entryCount).toBe(305);
    expect(BUILT.nameCount).toBe(421);
  });

  test('a stored round trip compiles to identical patterns, indexes and names', () => {
    expect(STORED.compiled.map((c) => [c.display, c.re.source, c.re.flags])).toEqual(BUILT.compiled.map((c) => [c.display, c.re.source, c.re.flags]));
    expect([...STORED.nameIndex]).toEqual([...BUILT.nameIndex]);
    expect([...STORED.aliasesByDisplay]).toEqual([...BUILT.aliasesByDisplay]);
    expect(STORED.names).toEqual(BUILT.names);
  });

  test('the same round trip after the stored-data checks is still identical', () => {
    const clean = sanitiseStoredDictionary({ schema: 1, version: 3, updatedAt: 'x', entries: roundTrip() });
    expect(clean.useBuiltIn).toBe(false);
    expect(clean.skipped).toBe(0);
    const again = compileSkillDictionary(clean.entries, { version: 3, source: 'stored' });
    expect(again.compiled.map((c) => [c.display, c.re.source, c.re.flags])).toEqual(BUILT.compiled.map((c) => [c.display, c.re.source, c.re.flags]));
    expect([...again.nameIndex]).toEqual([...BUILT.nameIndex]);
  });
});

describe('identical results for every function and input', () => {
  test.each([...ALL_NAMES, ...UNKNOWN])('name "%s": same known name, key, display name and aliases', (name) => {
    expect(knownSkillName(name, STORED)).toBe(knownSkillName(name));
    expect(skillKey(name, STORED)).toBe(skillKey(name));
    expect(canonicalSkillName(name, STORED)).toBe(canonicalSkillName(name));
    expect(skillAliases(name, STORED)).toEqual(skillAliases(name));
  });

  const texts = [...corpusTexts(), ...generatedTexts()];
  test(`keyword suggestions are identical on ${texts.length} texts × ${EXISTING_SKILL_SETS.length} existing-skill sets, capped and uncapped`, () => {
    let compared = 0;
    for (const text of texts) {
      for (const existing of EXISTING_SKILL_SETS) {
        for (const max of [12, 100]) {
          const a = suggestSkillsFromResumeText(text, existing, max);
          const b = suggestSkillsFromResumeText(text, existing, max, STORED);
          if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`Differs for ${JSON.stringify(text.slice(0, 80))}: ${a} vs ${b}`);
          compared += 1;
        }
      }
    }
    expect(compared).toBe(texts.length * EXISTING_SKILL_SETS.length * 2);
  });

  test('default calls are the built-in dictionary (existing callers unaffected)', () => {
    const t = corpusTexts()[0];
    expect(suggestSkillsFromResumeText(t, [], 12)).toEqual(suggestSkillsFromResumeText(t, [], 12, BUILT));
    expect(skillKey('MS Excel')).toBe(skillKey('MS Excel', BUILT));
  });
});
