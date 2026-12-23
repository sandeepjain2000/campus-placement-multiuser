/** @jest-environment node */

const {
  GENDER_VALUES,
  GENDER_OPTIONS,
  normalizeGender,
  getGenderValidationError,
  genderLabel,
  genderFormValue,
} = require('@/lib/studentGender');

describe('studentGender', () => {
  it('has the four stored values, each with one readable label (matches the DB CHECK constraint)', () => {
    expect(GENDER_VALUES).toEqual(['male', 'female', 'other', 'prefer_not_to_say']);
    expect(GENDER_OPTIONS.map((o) => o.value)).toEqual([...GENDER_VALUES]);
    expect(GENDER_OPTIONS.map((o) => o.label)).toEqual(['Male', 'Female', 'Other', 'Prefer not to say']);
  });

  it.each([
    ['Male', 'male'],
    ['male', 'male'],
    ['MALE', 'male'],
    ['M', 'male'],
    ['  m  ', 'male'],
    ['Female', 'female'],
    ['F', 'female'],
    ['Other', 'other'],
    ['Prefer not to say', 'prefer_not_to_say'],
    ['prefer_not_to_say', 'prefer_not_to_say'],
    ['PREFER-NOT-TO-SAY', 'prefer_not_to_say'],
    ['\uFEFFMale', 'male'],
  ])('normalises %j to %j', (raw, expected) => {
    expect(normalizeGender(raw)).toEqual({ ok: true, value: expected });
    expect(getGenderValidationError(raw)).toBeNull();
  });

  it.each([undefined, null, '', '   '])('treats blank %j as "not given" (NULL), not an error', (raw) => {
    expect(normalizeGender(raw)).toEqual({ ok: true, value: null });
    expect(getGenderValidationError(raw)).toBeNull();
    expect(genderLabel(raw)).toBe('');
    expect(genderFormValue(raw)).toBe('');
  });

  it.each(['Man', 'Woman', 'X', 'Transgender', 'N/A', 'all'])('rejects unrecognised %j instead of guessing', (raw) => {
    expect(normalizeGender(raw)).toEqual({ ok: false, value: null });
    expect(getGenderValidationError(raw)).toBe(
      '[VAL-STU-GENDER-VAL] Gender must be one of: Male, Female, Other, Prefer not to say.',
    );
  });

  it('labels stored values and any recognised spelling', () => {
    expect(genderLabel('male')).toBe('Male');
    expect(genderLabel('Male')).toBe('Male');
    expect(genderLabel('prefer_not_to_say')).toBe('Prefer not to say');
  });

  it('shows an unrecognised legacy value as stored, and keeps it in the form so validation asks the user to choose', () => {
    expect(genderLabel(' Transgender ')).toBe('Transgender');
    expect(genderFormValue('Transgender')).toBe('Transgender');
  });

  it('maps any recognised spelling to the dropdown value', () => {
    expect(genderFormValue('Male')).toBe('male');
    expect(genderFormValue('Prefer not to say')).toBe('prefer_not_to_say');
  });
});
