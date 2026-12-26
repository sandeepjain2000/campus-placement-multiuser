/** @jest-environment node */

const {
  initialCollegeStudentForm,
  parseCollegeStudentAdminPayload,
  validateCollegeStudentForm,
} = require('@/lib/collegeStudentAdminFields');
const { collegeStudentToFormValues } = require('@/lib/collegeStudentForm');
const { mapCollegeStudentRow } = require('@/lib/collegeStudentMapper');
const { payloadToDbParts, profileFromDb } = require('@/lib/studentProfileDbMap');
const { pickStudentProfileSection } = require('@/lib/studentProfileSaveSections');
const fs = require('fs');
const path = require('path');

function validCollegeEdit(extra = {}) {
  return { ...initialCollegeStudentForm(), department: 'Computer Science', ...extra };
}

describe('travel mapping stays tri-state', () => {
  test('GET maps true, false, null and a missing column', () => {
    expect(profileFromDb({ sp: { willing_to_travel: true, willing_to_relocate: true }, skills: [], accountEmail: 'a@b.c' }).willingToTravel).toBe(true);
    expect(profileFromDb({ sp: { willing_to_travel: false, willing_to_relocate: false }, skills: [], accountEmail: 'a@b.c' }).willingToTravel).toBe(false);
    expect(profileFromDb({ sp: { willing_to_travel: null }, skills: [], accountEmail: 'a@b.c' }).willingToTravel).toBeNull();
    expect(profileFromDb({ sp: {}, skills: [], accountEmail: 'a@b.c' }).willingToTravel).toBeNull();
    expect(profileFromDb({ sp: {}, skills: [], accountEmail: 'a@b.c' }).willingToRelocate).toBe(true);
  });

  test('PUT parts keep null and do not Boolean() travel', () => {
    expect(payloadToDbParts({ willingToTravel: null }).willing_to_travel).toBeNull();
    expect(payloadToDbParts({ willingToTravel: false }).willing_to_travel).toBe(false);
    expect(payloadToDbParts({ willingToTravel: true }).willing_to_travel).toBe(true);
    expect(payloadToDbParts({}).willing_to_travel).toBeNull();
    expect(profileFromDb({ sp: {}, skills: [], accountEmail: 'a@b.c' }).preferredJobTypes).toEqual([]);
    expect(profileFromDb({ sp: { preferred_job_types: ['contract', 'full_time'] }, skills: [], accountEmail: 'a@b.c' }).preferredJobTypes).toEqual(['full_time', 'contract']);
    expect(payloadToDbParts({ preferredJobTypes: [] }).preferred_job_types).toBeNull();
    expect(payloadToDbParts({ preferredJobTypes: ['Internship'] }).preferred_job_types).toEqual(['internship']);
    expect(payloadToDbParts({ willingToRelocate: true }).willing_to_relocate).toBe(true);
  });

  test('preferences section includes travel; contact does not', () => {
    const profile = { willingToTravel: false, willingToRelocate: true, phones: [] };
    expect(pickStudentProfileSection(profile, 'preferences').willingToTravel).toBe(false);
    expect(pickStudentProfileSection(profile, 'contact')).not.toHaveProperty('willingToTravel');
  });
});

describe('college travel parse and display', () => {
  test('new college form starts Not specified and relocation stays Yes', () => {
    const form = initialCollegeStudentForm();
    expect(form.willing_to_travel).toBeNull();
    expect(form.willing_to_relocate).toBe(true);
    expect(form.preferred_job_types).toEqual([]);
  });

  test('college salary 0 stores as not set; max below min is refused', () => {
    expect(parseCollegeStudentAdminPayload(validCollegeEdit({ expected_salary_min: 0, expected_salary_max: 0 }), { isEdit: true }).profile.expected_salary_min).toBeNull();
    expect(validateCollegeStudentForm(validCollegeEdit({ expected_salary_min: 900000, expected_salary_max: 500000 }), { isEdit: true }).valid).toBe(false);
    expect(parseCollegeStudentAdminPayload(validCollegeEdit({ preferred_job_types: ['Part-time'] }), { isEdit: true }).profile.preferred_job_types).toEqual(['part_time']);
  });

  test('parse keeps Yes, No and Not specified; rejects invalid', () => {
    expect(parseCollegeStudentAdminPayload(validCollegeEdit({ willing_to_travel: true }), { isEdit: true }).profile.willing_to_travel).toBe(true);
    expect(parseCollegeStudentAdminPayload(validCollegeEdit({ willing_to_travel: false }), { isEdit: true }).profile.willing_to_travel).toBe(false);
    expect(parseCollegeStudentAdminPayload(validCollegeEdit({ willing_to_travel: null }), { isEdit: true }).profile.willing_to_travel).toBeNull();
    const omitted = { ...validCollegeEdit() };
    delete omitted.willing_to_travel;
    expect(parseCollegeStudentAdminPayload(omitted, { isEdit: true }).profile.willing_to_travel).toBeNull();
    expect(validateCollegeStudentForm(validCollegeEdit({ willing_to_travel: 'yes' }), { isEdit: true }).valid).toBe(false);
  });

  test('mapper and edit form do not coerce null travel to Yes', () => {
    const unspecified = mapCollegeStudentRow({ willing_to_travel: null, willing_to_relocate: true });
    expect(unspecified.willingToTravel).toBeNull();
    expect(unspecified.willingToRelocate).toBe(true);
    expect(collegeStudentToFormValues(unspecified).willing_to_travel).toBeNull();
    expect(collegeStudentToFormValues(unspecified).willing_to_relocate).toBe(true);

    const missing = mapCollegeStudentRow({ willing_to_relocate: false });
    expect(missing.willingToTravel).toBeNull();
    expect(missing.willingToRelocate).toBe(false);
    expect(collegeStudentToFormValues({ willingToTravel: false, willingToRelocate: true }).willing_to_travel).toBe(false);
  });

  test('mapper and edit form keep missing job types empty', () => {
    const missing = mapCollegeStudentRow({ willing_to_relocate: true });
    expect(missing.preferredJobTypes).toEqual([]);
    expect(collegeStudentToFormValues(missing).preferred_job_types).toEqual([]);
    const stored = mapCollegeStudentRow({ preferred_job_types: ['contract', 'internship'] });
    expect(stored.preferredJobTypes).toEqual(['internship', 'contract']);
    expect(collegeStudentToFormValues(stored).preferred_job_types).toEqual(['internship', 'contract']);
  });
});

describe('travel is informational only', () => {
  const root = path.join(__dirname, '..', '..');
  const scanFiles = [
    'lib/getApplyBlockReason.js',
    'lib/studentApplyEligibility.js',
    'lib/studentApplyProfile.js',
    'lib/campusFcfsSelection.js',
    'lib/assessmentUploadEligibility.js',
    'lib/assessmentUploadValidate.js',
    'lib/assessmentUploadCommit.js',
    'lib/assessmentUpdateOnline.js',
    'lib/assessmentExportEligibility.js',
    'app/api/student/drives/route.js',
    'app/api/student/program-opportunities/route.js',
    'app/api/student/applications/route.js',
    'app/api/student/program-applications/route.js',
  ];

  test('browse, apply, FCFS and assessment modules do not read travel', () => {
    for (const rel of scanFiles) {
      const full = path.join(root, rel);
      if (!fs.existsSync(full)) continue;
      const text = fs.readFileSync(full, 'utf8');
      expect({
        file: rel,
        travel: /willing_to_travel|willingToTravel/.test(text),
        jobTypes: /preferred_job_types|preferredJobTypes/.test(text),
      }).toEqual({
        file: rel,
        travel: false,
        jobTypes: false,
      });
    }
  });

  test('college CSV re-import does not write relocation or travel', () => {
    const text = fs.readFileSync(path.join(root, 'app/api/college/students/bulk-upload/route.js'), 'utf8');
    expect(text).not.toMatch(/willing_to_relocate|willing_to_travel|preferred_job_types|expected_salary/);
  });
});
