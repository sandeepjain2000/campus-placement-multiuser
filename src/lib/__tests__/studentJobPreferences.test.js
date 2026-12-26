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
  normalizeWillingToTravel,
  validateWillingToTravel,
  travelLabel,
  snapshotPreferences,
  preferencesEqual,
  normalizeJobTypes,
  validateJobTypes,
  jobTypeLabels,
  formatExpectedSalaryPreference,
  formatSalaryLpaAmount,
  baselineWithOmittedJobTypes,
} = require('@/lib/studentJobPreferences');
const { validateField, FIELD_IDS } = require('@/lib/inputConstraints');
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

describe('willingness to travel', () => {
  test('true, false and null stay distinct; missing maps to null', () => {
    expect(normalizeWillingToTravel(true)).toBe(true);
    expect(normalizeWillingToTravel(false)).toBe(false);
    expect(normalizeWillingToTravel(null)).toBeNull();
    expect(normalizeWillingToTravel(undefined)).toBeNull();
    expect(travelLabel(true)).toBe('Yes');
    expect(travelLabel(false)).toBe('No');
    expect(travelLabel(null)).toBe('Not specified');
  });

  test('false is not treated as unspecified', () => {
    expect(snapshotPreferences({ willingToTravel: false }).willingToTravel).toBe(false);
    expect(preferencesEqual({ willingToTravel: false }, { willingToTravel: null })).toBe(false);
  });

  test('invalid travel values are refused', () => {
    expect(validateWillingToTravel('yes').ok).toBe(false);
    expect(validateWillingToTravel(1).ok).toBe(false);
    expect(validateWillingToTravel('').ok).toBe(false);
    expect(validateWillingToTravel(true)).toEqual({ ok: true, value: true });
    expect(validateWillingToTravel(null)).toEqual({ ok: true, value: null });
  });

  test('relocation snapshot still defaults omitted relocation to true', () => {
    expect(snapshotPreferences({}).willingToRelocate).toBe(true);
    expect(snapshotPreferences({}).willingToTravel).toBeNull();
  });

  test('older baseline that omits travel does not look like an explicit Not specified', () => {
    const stored = {
      preferredLocations: ['Pune'],
      preferredJobTitles: ['Software Engineer'],
      preferredWorkModes: ['hybrid'],
      willingToRelocate: true,
      willingToTravel: true,
    };
    const olderBaseline = {
      preferredLocations: ['Pune'],
      preferredJobTitles: ['Software Engineer'],
      preferredWorkModes: ['hybrid'],
      willingToRelocate: true,
    };
    const result = resolveConcurrentPreferenceWrite({
      stored,
      baseline: olderBaseline,
      submitted: olderBaseline,
    });
    expect(result.conflict).toBe(false);
    expect(result.value.willingToTravel).toBe(true);
  });

  test('stale travel baseline conflicts when both sides changed', () => {
    const baseline = {
      preferredLocations: ['Pune'],
      preferredJobTitles: ['Software Engineer'],
      preferredWorkModes: ['hybrid'],
      willingToRelocate: true,
      willingToTravel: true,
    };
    const stored = { ...baseline, willingToTravel: false };
    const submitted = { ...baseline, preferredLocations: ['Mumbai'] };
    expect(resolveConcurrentPreferenceWrite({ stored, baseline, submitted }).conflict).toBe(true);
  });
});

describe('preferred job types', () => {
  test('aliases normalise and display in locked order', () => {
    expect(normalizeJobTypes(['Contract', 'part time', 'Full-time', 'internship', 'full_time'])).toEqual([
      'full_time',
      'part_time',
      'internship',
      'contract',
    ]);
    expect(jobTypeLabels(['contract', 'internship'])).toEqual(['Internship', 'Contract']);
  });

  test('empty is allowed and unknown values are refused', () => {
    expect(validateJobTypes([])).toEqual({ ok: true, value: [] });
    expect(validateJobTypes(null)).toEqual({ ok: true, value: [] });
    expect(validateJobTypes(['freelance']).ok).toBe(false);
    expect(validateJobTypes('full_time').ok).toBe(false);
  });

  test('omitted job-type snapshot does not look like an explicit clear', () => {
    expect(snapshotPreferences({}).preferredJobTypes).toEqual([]);
    const stored = {
      preferredLocations: ['Pune'],
      preferredJobTitles: ['Software Engineer'],
      preferredWorkModes: ['hybrid'],
      preferredJobTypes: ['internship'],
      willingToRelocate: true,
    };
    const olderBaseline = {
      preferredLocations: ['Pune'],
      preferredJobTitles: ['Software Engineer'],
      preferredWorkModes: ['hybrid'],
      willingToRelocate: true,
    };
    expect(baselineWithOmittedJobTypes(olderBaseline, stored.preferredJobTypes).preferredJobTypes).toEqual(['internship']);
    const result = resolveConcurrentPreferenceWrite({
      stored,
      baseline: olderBaseline,
      submitted: olderBaseline,
    });
    expect(result.conflict).toBe(false);
    expect(result.value.preferredJobTypes).toEqual(['internship']);
  });
});

describe('expected salary display', () => {
  test('D3 labels treat 0, null and blank as unspecified', () => {
    expect(formatExpectedSalaryPreference(600000, null)).toBe('From ₹6 LPA');
    expect(formatExpectedSalaryPreference(0, 1000000)).toBe('Up to ₹10 LPA');
    expect(formatExpectedSalaryPreference(600000, 900000)).toBe('₹6–9 LPA');
    expect(formatExpectedSalaryPreference(0, 0)).toBe('Not specified');
    expect(formatExpectedSalaryPreference('', '')).toBe('Not specified');
  });

  test('a positive salary never formats as ₹0', () => {
    expect(formatSalaryLpaAmount(40000)).toBe('₹0.4');
    expect(formatSalaryLpaAmount(1000)).toBe('₹0.01');
    expect(formatSalaryLpaAmount(100)).toBe('₹0.001');
    expect(formatExpectedSalaryPreference(40000, null)).toBe('From ₹0.4 LPA');
    expect(formatExpectedSalaryPreference(100, null)).toBe('From ₹0.001 LPA');
    expect(formatExpectedSalaryPreference(100, null)).not.toMatch(/₹0 LPA|₹0\.0 LPA/);
  });

  test('max below min is refused; min-only and max-only stay allowed', () => {
    expect(validateField(FIELD_IDS.STUDENT_SALARY_MAX, 500000, { salaryMin: 600000 }).ok).toBe(false);
    expect(validateField(FIELD_IDS.STUDENT_SALARY_MAX, '', { salaryMin: 600000 }).ok).toBe(true);
    expect(validateField(FIELD_IDS.STUDENT_SALARY_MIN, '', {}).ok).toBe(true);
    expect(validateField(FIELD_IDS.STUDENT_SALARY_MAX, 900000, { salaryMin: 600000 }).ok).toBe(true);
  });
});
