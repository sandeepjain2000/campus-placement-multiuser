/** @jest-environment node */
/** Student profile partial saves (sections, field checks) and the profile phone picker helpers. */
const {
  STUDENT_PROFILE_SAVE_KEYS,
  STUDENT_PROFILE_SECTION_KEYS,
  pickStudentProfileSaveFields,
  pickStudentProfileSection,
  salaryOrBlank,
} = require('@/lib/studentProfileSaveSections');
const { validateStudentProfileSaveFields } = require('@/lib/apiInputValidation');
const { formatPhoneForDisplay, splitPhoneForDialPicker } = require('@/lib/phoneDialCodes');
const { buildRegistrationPhoneE164 } = require('@/lib/validators');

describe('sections', () => {
  test('every section field is a save field, and every save field belongs to a section', () => {
    const inSections = new Set(Object.values(STUDENT_PROFILE_SECTION_KEYS).flat());
    for (const k of inSections) expect(STUDENT_PROFILE_SAVE_KEYS).toContain(k);
    for (const k of STUDENT_PROFILE_SAVE_KEYS) expect([k, inSections.has(k)]).toEqual([k, true]);
  });

  test('a section picks only its own fields; unknown section picks all', () => {
    const profile = { bio: 'b', phones: [], expectedSalaryMin: 0, cgpa: 9, department: 'CS' };
    expect(pickStudentProfileSection(profile, 'contact')).toEqual({ phones: [] });
    expect(pickStudentProfileSection(profile, 'about')).toEqual({ bio: 'b' });
    expect(pickStudentProfileSection(profile, 'nope')).toEqual({ bio: 'b', phones: [], expectedSalaryMin: 0 });
  });

  test('the API keeps only known save fields from a body (college fields never pass)', () => {
    expect(pickStudentProfileSaveFields({ bio: 'x', cgpa: 9, batchYear: 2020, phone: '+91…' })).toEqual({ bio: 'x' });
    expect(pickStudentProfileSaveFields(null)).toEqual({});
  });

  test('salary 0 means not set', () => {
    expect(salaryOrBlank(0)).toBe('');
    expect(salaryOrBlank('0')).toBe('');
    expect(salaryOrBlank(null)).toBe('');
    expect(salaryOrBlank(600000)).toBe(600000);
  });
});

describe('field checks only for what is saved', () => {
  test('contact with no salary fields passes even though salary is invalid elsewhere', () => {
    expect(validateStudentProfileSaveFields({ phones: [{ label: 'Primary', value: '+919876543210' }] })).toBeNull();
  });

  test.each([
    [{ expectedSalaryMin: 0, expectedSalaryMax: 0 }, null],
    [{ expectedSalaryMin: '', expectedSalaryMax: '' }, null],
    [{ expectedSalaryMin: 500000, expectedSalaryMax: 900000 }, null],
    [{ expectedSalaryMin: 600000, expectedSalaryMax: '' }, null],
    [{ expectedSalaryMin: '', expectedSalaryMax: 900000 }, null],
    [{ expectedSalaryMin: 900000, expectedSalaryMax: 500000 }, /cannot be less than minimum/],
    [{ expectedSalaryMin: -5, expectedSalaryMax: '' }, /greater than 0/],
    [{ preferredJobTypes: ['Full-time', 'contract'] }, null],
    [{ preferredJobTypes: ['freelance'] }, /Preferred job type/],
    [{ expectedSalaryMin: 500000, expectedSalaryMax: 9_000_000_000 }, /too large/],
    [{ phones: [{ value: '+91123' }] }, /valid mobile number with country code/],
    [{ phones: [{ value: '+915876543210' }] }, /10 digits starting with 6, 7, 8, or 9/],
    [{ tenthPercentage: 140 }, /./],
    [{ backlogsActive: 3, backlogsHistory: 1 }, /./],
  ])('%j → %p', (fields, expected) => {
    const err = validateStudentProfileSaveFields(fields);
    if (expected === null) expect(err).toBeNull();
    else expect(err).toMatch(expected);
  });
});

describe('phone picker helpers', () => {
  test.each([
    ['+919876543210', { dial: '+91', national: '9876543210' }],
    ['+971501234567', { dial: '+971', national: '501234567' }],
    ['+14155550100', { dial: '+1', national: '4155550100' }],
    ['+44 7911 123456', { dial: '+44', national: '7911123456' }],
    ['+3531234567', { dial: '__full__', national: '+3531234567' }],
    ['9876543210', { dial: '+91', national: '9876543210' }],
    ['', { dial: '+91', national: '' }],
  ])('split %j', (value, expected) => {
    expect(splitPhoneForDialPicker(value)).toEqual(expected);
  });

  test('split → build gives the same stored number', () => {
    for (const v of ['+919876543210', '+971501234567', '+447911123456', '+3531234567']) {
      const { dial, national } = splitPhoneForDialPicker(v);
      expect(buildRegistrationPhoneE164({ phoneDialCode: dial, phoneNational: national })).toBe(v);
    }
  });

  test('display adds a space after the country code', () => {
    expect(formatPhoneForDisplay('+919876543210')).toBe('+91 9876543210');
    expect(formatPhoneForDisplay('+3531234567')).toBe('+3531234567');
    expect(formatPhoneForDisplay('')).toBe('');
  });
});
