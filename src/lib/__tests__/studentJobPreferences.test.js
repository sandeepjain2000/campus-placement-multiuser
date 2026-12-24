/** @jest-environment node */
const {
  parsePreferenceList,
  validatePreferenceList,
  validateWorkModes,
  formatPreferenceList,
  buildTitleSuggestions,
  buildLocationSuggestions,
  filterSuggestions,
  listsEqual,
  resolveConcurrentPreferenceWrite,
} = require('@/lib/studentJobPreferences');
const { STARTER_JOB_TITLES } = require('@/lib/jobPreferenceVocabulary');

describe('preference lists', () => {
  test('array elements keep internal commas', () => {
    expect(parsePreferenceList(['Washington, D.C.', 'India'])).toEqual(['Washington, D.C.', 'India']);
  });

  test('legacy comma strings still split', () => {
    expect(parsePreferenceList('Pune, Mumbai')).toEqual(['Pune', 'Mumbai']);
  });

  test('display join does not invent extra items', () => {
    expect(formatPreferenceList(['Washington, D.C.', 'India'])).toBe('Washington, D.C., India');
  });

  test('11 new titles are refused', () => {
    const submitted = Array.from({ length: 11 }, (_, i) => `Role ${i + 1}`);
    expect(validatePreferenceList(submitted, [], 'Job titles').ok).toBe(false);
  });

  test('unchanged stored 11 titles are accepted', () => {
    const stored = Array.from({ length: 11 }, (_, i) => `Role ${i + 1}`);
    const result = validatePreferenceList(stored, stored, 'Job titles');
    expect(result).toEqual({ ok: true, value: stored });
  });

  test('legacy over-limit list can be reduced by one', () => {
    const stored = Array.from({ length: 12 }, (_, i) => `City ${i + 1}`);
    const submitted = stored.slice(0, 11);
    const result = validatePreferenceList(submitted, stored, 'Locations');
    expect(result.ok).toBe(true);
    expect(result.value).toHaveLength(11);
  });

  test('cannot add a new item while still over the cap', () => {
    const stored = Array.from({ length: 11 }, (_, i) => `City ${i + 1}`);
    const submitted = [...stored, 'Pune'];
    expect(validatePreferenceList(submitted, stored, 'Locations').ok).toBe(false);
  });

  test('81-character new title is refused; unchanged long stored title is kept', () => {
    const long = 'A'.repeat(81);
    expect(validatePreferenceList([long], [], 'Job titles').ok).toBe(false);
    expect(validatePreferenceList([long], [long], 'Job titles')).toEqual({ ok: true, value: [long] });
  });
});

describe('work modes', () => {
  test('empty means no preference', () => {
    expect(validateWorkModes([])).toEqual({ ok: true, value: [] });
  });

  test('multiple stored values are kept', () => {
    expect(validateWorkModes(['remote', 'hybrid'])).toEqual({ ok: true, value: ['remote', 'hybrid'] });
  });

  test('unknown mode is refused', () => {
    expect(validateWorkModes(['virtual']).ok).toBe(false);
  });
});

describe('suggestions', () => {
  test('starter titles include technical and non-technical roles', () => {
    expect(STARTER_JOB_TITLES).toEqual(expect.arrayContaining([
      'Software Engineer',
      'Finance Analyst',
      'Human Resources Executive',
      'Marketing Executive',
    ]));
  });

  test('Remote is not a location suggestion', () => {
    expect(buildLocationSuggestions(['Remote', 'Pune'])).not.toContain('Remote');
    expect(buildLocationSuggestions(['Remote', 'Pune'])).toContain('Pune');
  });

  test('Bangalore query can surface Bengaluru', () => {
    expect(filterSuggestions(buildLocationSuggestions(), 'Bangalore')).toEqual(
      expect.arrayContaining(['Bangalore', 'Bengaluru']),
    );
  });

  test('live titles merge with the starter list', () => {
    expect(buildTitleSuggestions(['Campus Analyst'])).toContain('Campus Analyst');
  });
});

test('listsEqual is order-sensitive', () => {
  expect(listsEqual(['Pune', 'India'], ['Pune', 'India'])).toBe(true);
  expect(listsEqual(['Pune', 'India'], ['India', 'Pune'])).toBe(false);
});

test('college save that did not change preferences keeps a newer student edit', () => {
  const baseline = {
    preferredLocations: ['Pune'],
    preferredJobTitles: ['Software Engineer'],
    preferredWorkModes: ['hybrid'],
    willingToRelocate: true,
  };
  const stored = { ...baseline, preferredJobTitles: ['Finance Analyst'] };
  const result = resolveConcurrentPreferenceWrite({ stored, baseline, submitted: baseline });
  expect(result.conflict).toBe(false);
  expect(result.value.preferredJobTitles).toEqual(['Finance Analyst']);
});

test('college and student preference edits that both changed conflict', () => {
  const baseline = {
    preferredLocations: ['Pune'],
    preferredJobTitles: ['Software Engineer'],
    preferredWorkModes: [],
    willingToRelocate: true,
  };
  const stored = { ...baseline, preferredJobTitles: ['Finance Analyst'] };
  const submitted = { ...baseline, preferredJobTitles: ['Marketing Executive'] };
  expect(resolveConcurrentPreferenceWrite({ stored, baseline, submitted }).conflict).toBe(true);
});
