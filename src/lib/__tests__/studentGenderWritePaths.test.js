/** @jest-environment node */

const {
  initialCollegeStudentForm,
  parseCollegeStudentAdminPayload,
  validateCollegeStudentForm,
} = require('@/lib/collegeStudentAdminFields');
const { collegeStudentToFormValues } = require('@/lib/collegeStudentForm');
const { mapCollegeStudentRow } = require('@/lib/collegeStudentMapper');
const { payloadToDbParts, profileFromDb } = require('@/lib/studentProfileDbMap');

function validCollegeEdit(gender) {
  return { ...initialCollegeStudentForm(), department: 'Computer Science', gender };
}

describe('gender: college add/edit form', () => {
  it.each([
    ['male', 'male'],
    ['Male', 'male'],
    ['prefer_not_to_say', 'prefer_not_to_say'],
    ['', null],
  ])('saves %j as %j', (gender, stored) => {
    const parsed = parseCollegeStudentAdminPayload(validCollegeEdit(gender), { isEdit: true });
    expect(parsed.error).toBeUndefined();
    expect(parsed.profile.gender).toBe(stored);
  });

  it('rejects an unrecognised value on the gender field', () => {
    const { errors, valid } = validateCollegeStudentForm(validCollegeEdit('Man'), { isEdit: true });
    expect(valid).toBe(false);
    expect(errors.gender).toMatch(/^\[VAL-STU-GENDER-VAL\] Gender must be one of/);
    expect(parseCollegeStudentAdminPayload(validCollegeEdit('Man'), { isEdit: true }).error).toBe(errors.gender);
  });
});

describe('gender: college list row → screens, export and edit form', () => {
  it.each([
    ['male', 'Male', 'male'],
    ['Male', 'Male', 'male'],
    ['female', 'Female', 'female'],
    ['prefer_not_to_say', 'Prefer not to say', 'prefer_not_to_say'],
    [null, '—', ''],
  ])('stored %j shows %j and opens the edit form on %j', (stored, shown, formValue) => {
    const student = mapCollegeStudentRow({ gender: stored });
    expect(student.gender).toBe(shown);
    expect(collegeStudentToFormValues(student).gender).toBe(formValue);
  });
});

describe('gender: student profile (self-service)', () => {
  it.each([
    ['male', 'male'],
    ['Male', 'male'],
    ['Prefer not to say', 'prefer_not_to_say'],
    ['', null],
    [undefined, null],
  ])('saves %j as %j', (gender, stored) => {
    expect(payloadToDbParts({ gender }).gender).toBe(stored);
  });

  it.each([
    ['male', 'male'],
    ['Male', 'male'],
    [null, ''],
  ])('loads stored %j as dropdown value %j (no capitalising)', (stored, value) => {
    const profile = profileFromDb({ sp: { gender: stored }, skills: [], accountEmail: 'student@example.com' });
    expect(profile.gender).toBe(value);
  });
});
