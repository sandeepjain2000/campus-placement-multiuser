/** @jest-environment node */
/**
 * Skill Dictionary Management R20, R27: edits and deletions change only what they should — keyword matches for the
 * changed names and alias-based duplicate detection for them. The AI step can still suggest a deleted skill with
 * evidence. Nothing here touches stored student or employer skills (there is no such code path to call).
 */
const { compileSkillDictionary, skillKey, suggestSkillsFromResumeText } = require('@/lib/suggestSkillsFromResume');
const { applyDictionaryChange } = require('@/lib/skillDictionary/rules');
const { validateAiSkills } = require('@/lib/skillSuggest/aiSuggest');
const { readSkillSuggestConfig } = require('@/lib/skillSuggest/config');
const { SKILL_SUGGEST_NOTICE_VERSION: V } = require('@/lib/skillSuggest/notice');
const { __resetSkillSuggestLimitsForTests, suggestSkillsForStudent } = require('@/lib/skillSuggest/service');
const { __resetReviewLimitsForTests } = require('@/lib/resumeReview/limits');
const { ALIAS2_CVS, EXISTING_SKILL_SETS, corpusTexts } = require('./corpus');

const dictAfter = (change) => {
  const r = applyDictionaryChange(null, { confirmWarnings: true, ...change });
  if (!r.ok) throw new Error(`change refused: ${JSON.stringify(r)}`);
  return compileSkillDictionary(r.entries, { version: 1, source: 'stored' });
};
const all = (text, existing = [], dict) => suggestSkillsFromResumeText(text, existing, 100, dict);
const TEXTS = corpusTexts();

/** For every corpus text and existing-skill set: results equal the built-in ones after `adjust`. */
function expectOnlyChange(dict, adjust) {
  for (const text of TEXTS) {
    for (const existing of EXISTING_SKILL_SETS) {
      const expected = adjust(all(text, existing), text, existing);
      expect([text.slice(0, 60), all(text, existing, dict)]).toEqual([text.slice(0, 60), expected]);
    }
  }
}

describe('delete', () => {
  const dict = dictAfter({ op: 'delete', key: 'microsoft excel' });

  test('keyword suggestions lose only the deleted skill; everything else is unchanged', () => {
    expectOnlyChange(dict, (list) => list.filter((s) => s !== 'Microsoft Excel'));
    expect(all(ALIAS2_CVS.meera, [], dict)).not.toContain('Microsoft Excel');
    expect(all('Skilled in MS Excel and Excel.', [], dict)).toEqual([]);
  });

  test('duplicate detection: the removed aliases no longer merge; exact, case and spacing variants still do', () => {
    expect(skillKey('MS Excel', dict)).not.toBe(skillKey('Microsoft Excel', dict));
    expect(skillKey('microsoft  EXCEL', dict)).toBe(skillKey('Microsoft Excel', dict));
    // Other skills keep their aliases.
    expect(skillKey('ReactJS', dict)).toBe(skillKey('React', dict));
  });

  test('the AI step can still suggest the deleted skill, but only with evidence', () => {
    const text = 'Built a budget tracker in Microsoft Excel with pivot tables.';
    const ok = validateAiSkills({ skills: [{ name: 'Microsoft Excel', evidence: 'Built a budget tracker in Microsoft Excel' }] }, text, [], dict);
    expect(ok).toEqual(['Microsoft Excel']);
    const invented = validateAiSkills({ skills: [{ name: 'Microsoft Excel', evidence: 'Built a budget tracker' }] }, text, [], dict);
    expect(invented).toEqual([]);
  });
});

describe('add', () => {
  const dict = dictAfter({ op: 'add', entry: { name: 'LangChain', aliases: ['Lang Chain'], matchCase: false } });

  test('the new skill is matched; no other result changes', () => {
    expect(all('Built a chatbot with LangChain and lang-chain agents.', [], dict)).toEqual(['LangChain']);
    expectOnlyChange(dict, (list, text) => {
      if (!/lang[\s-]*chain/i.test(text)) return list;
      throw new Error('corpus unexpectedly contains LangChain');
    });
  });

  test('match case: a capitalised product name does not match the ordinary word', () => {
    const cased = dictAfter({ op: 'add', entry: { name: 'Shell', matchCase: true } });
    expect(all('Wrote Shell scripts.', [], cased)).toContain('Shell');
    expect(all('Collected shell samples on the beach.', [], cased)).toEqual([]);
    const uncased = dictAfter({ op: 'add', entry: { name: 'Shell', matchCase: false } });
    expect(all('Collected shell samples on the beach.', [], uncased)).toEqual(['Shell']);
  });

  test('short names stay duplicate-check only: never matched on their own', () => {
    const d = dictAfter({ op: 'add', entry: { name: 'Qt', matchCase: false } });
    expect(all('Built a Qt desktop app.', [], d)).toEqual([]);
    expect(skillKey('qt', d)).toBe(skillKey('Qt', d));
  });

  test('education-entry masking still applies to added skills', () => {
    const d = dictAfter({ op: 'add', entry: { name: 'Actuarial Science', matchCase: false } });
    expect(all('B.Sc, Actuarial Science, Example University, 2024', [], d)).toEqual([]);
    expect(all('Skills: Actuarial Science', [], d)).toEqual(['Actuarial Science']);
  });
});

describe('edit', () => {
  test('rename: the CV text still matches through the kept old name, under the new name', () => {
    const dict = dictAfter({ op: 'edit', key: 'power bi', entry: { name: 'Microsoft Power BI', aliases: ['PowerBI'], matchCase: false } });
    expectOnlyChange(dict, (list) => list.map((s) => (s === 'Power BI' ? 'Microsoft Power BI' : s)));
    // A student who already has "Power BI" is not offered the renamed skill.
    expect(all(ALIAS2_CVS.meera, ['Power BI'], dict)).not.toContain('Microsoft Power BI');
  });

  test('removing an alias: that spelling no longer matches or merges; the rest of the entry still does', () => {
    // Remove "Excel", keep "MS Excel". ("MS Excel" text would still contain the word "Excel", so test that way round.)
    const dict = dictAfter({ op: 'edit', key: 'microsoft excel', entry: { name: 'Microsoft Excel', aliases: ['MS Excel'], matchCase: true } });
    expect(all('Used Excel daily.', [], dict)).toEqual([]);
    expect(all('Used MS Excel daily.', [], dict)).toEqual(['Microsoft Excel']);
    expect(skillKey('Excel', dict)).toBe('text:excel');
    expect(skillKey('MS Excel', dict)).toBe(skillKey('Microsoft Excel', dict));
    // A student who already has "Excel" may now be offered "Microsoft Excel" (documented effect, R20).
    expect(all('Used MS Excel daily.', ['Excel'], dict)).toEqual(['Microsoft Excel']);
  });

  test('adding an alias: the new spelling matches, other results are unchanged', () => {
    const dict = dictAfter({ op: 'edit', key: 'python', entry: { name: 'Python', aliases: ['Python3'], matchCase: false } });
    expect(all('Scripts in Python3.', [], dict)).toEqual(['Python']);
    expectOnlyChange(dict, (list) => list);
  });
});

describe('Suggest Skills uses the dictionary in use for the request', () => {
  const KEY = 'sk-test-0123456789abcdef';
  const config = readSkillSuggestConfig({ DEEPSEEK_API_KEY: KEY, SKILL_SUGGEST_AI_APPROVED_NOTICE: V });
  const deps = (dict, fetchImpl) => ({
    config,
    loadDictionary: jest.fn(async () => dict),
    loadContext: jest.fn(async () => ({ skills: ['Python'], hasCv: true, cvExtract: { ok: true }, cvText: ALIAS2_CVS.meera, profileText: '' })),
    loadIdentifiers: jest.fn(async () => ({ identifiers: { firstName: 'Meera', lastName: 'Iyer', emails: [], phone: '', rollNumber: '', collegeNames: [] } })),
    fetchImpl,
  });
  beforeEach(() => {
    __resetSkillSuggestLimitsForTests();
    __resetReviewLimitsForTests();
  });

  test('keywords only: a deleted skill is not suggested; the injected dictionary is read once', async () => {
    const dict = dictAfter({ op: 'delete', key: 'react' });
    const d = deps(dict);
    const r = await suggestSkillsForStudent({ studentId: 's1', userId: 'u-dict-1', body: { mode: 'keywords' }, deps: d });
    expect(r.body.ok).toBe(true);
    expect(r.body.suggestions).not.toContain('React');
    expect(r.body.suggestions).not.toContain('Python'); // existing skill
    expect(d.loadDictionary).toHaveBeenCalledTimes(1);
  });

  test('AI: the deleted skill is still accepted with evidence and keeps the AI\'s name', async () => {
    const dict = dictAfter({ op: 'delete', key: 'react' });
    const fetchImpl = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ skills: [{ name: 'React', evidence: 'built a React web app' }] }) } }] }),
    }));
    const r = await suggestSkillsForStudent({ studentId: 's1', userId: 'u-dict-2', body: { mode: 'ai', noticeVersion: V }, deps: deps(dict, fetchImpl) });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(r.body).toMatchObject({ ok: true, aiUsed: true });
    expect(r.body.suggestions[0]).toBe('React');
  });

  test('a dictionary loader that fails falls back to the built-in list', async () => {
    const d = deps(null);
    d.loadDictionary = jest.fn(async () => { throw new Error('boom'); });
    const r = await suggestSkillsForStudent({ studentId: 's1', userId: 'u-dict-3', body: { mode: 'keywords' }, deps: d });
    expect(r.body.suggestions).toContain('React');
  });
});
