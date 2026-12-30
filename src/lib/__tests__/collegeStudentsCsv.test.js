const {
  buildHeaderIndex,
  parseStudentRow,
  validateStudentCsvHeaders,
  validateStudentCsvRowNoBlanks,
  STUDENT_CSV_HEADERS,
  CURRENT_JOINING_BATCH,
  CURRENT_ADMISSION_YEAR,
  CURRENT_GRADUATION_YEAR,
  buildStudentsImportTemplateCsv,
  studentCsvTemplateExampleRow,
  studentToCsvRow,
} = require('../collegeStudentsCsv');

function fullRow(overrides = {}) {
  const base = {
    'Academic Year': '2025-26',
    Semester: '6',
    Batch: String(CURRENT_JOINING_BATCH),
    'Admission Year': String(CURRENT_ADMISSION_YEAR),
    'Graduation Year': String(CURRENT_GRADUATION_YEAR),
    Name: 'Test Student',
    Roll: 'CS2021001',
    Email: 'test@example.com',
    Department: 'Computer Science',
    Specialization: 'CSE',
    Gender: 'Male',
    'Disability Status': 'None',
    'Diversity Category': 'General',
    Skills: 'Python',
    CGPA: '8.5',
    'Job Status': 'unplaced',
    'Internship Status': 'none',
    Verified: 'Yes',
    Sections: '3/6',
    'Photo URL': 'https://example.com/photo.jpg',
    Remarks: '',
  };
  const merged = { ...base, ...overrides };
  return STUDENT_CSV_HEADERS.map((h) => merged[h] ?? '');
}

describe('collegeStudentsCsv strict import', () => {
  it('accepts template headers including optional Remarks', () => {
    const check = validateStudentCsvHeaders(STUDENT_CSV_HEADERS);
    expect(check.ok).toBe(true);
    expect(STUDENT_CSV_HEADERS).toContain('Photo URL');
    expect(STUDENT_CSV_HEADERS).not.toContain('Sections');
    expect(STUDENT_CSV_HEADERS.join(' ')).not.toMatch(/salary|preference|job type|relocat|travel/i);
  });

  it('accepts a file that only has Name, Roll and Email', () => {
    const check = validateStudentCsvHeaders(['Name', 'Roll', 'Email']);
    expect(check.ok).toBe(true);
    const parsed = parseStudentRow(['Test Student', 'CS2021001', 'test@example.com'], check.idx, 2);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.student).toMatchObject({
      name: 'Test Student',
      roll: 'CS2021001',
      email: 'test@example.com',
      academicYear: null,
      semester: null,
      dept: null,
      specialization: null,
      gender: null,
      disabilityStatus: null,
      diversityCategory: null,
      skills: [],
      cgpa: null,
      jobStatus: null,
      internshipStatus: null,
      verified: null,
      batchYear: null,
      graduationYear: null,
    });
  });

  it('allows a blank CGPA and leaves it unset', () => {
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    const cells = fullRow({ CGPA: '' });
    const blank = validateStudentCsvRowNoBlanks(cells, idx, 2);
    expect(blank.ok).toBe(true);
    const parsed = parseStudentRow(cells, idx, 2);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.student.cgpa).toBeNull();
  });

  it('rejects a row with a blank Name', () => {
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    const blank = validateStudentCsvRowNoBlanks(fullRow({ Name: '' }), idx, 2);
    expect(blank.ok).toBe(false);
    expect(blank.error).toMatch(/Name/i);
    expect(blank.error).toMatch(/Only Name, Roll and Email are required/i);
  });

  it('allows blank Remarks when all other fields are filled', () => {
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    const cells = fullRow({ Remarks: '' });
    const blank = validateStudentCsvRowNoBlanks(cells, idx, 2);
    expect(blank.ok).toBe(true);
    const parsed = parseStudentRow(cells, idx, 2);
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }
    expect(parsed.student.importRemarks).toBe('');
  });

  it('keeps a filled Photo URL and ignores a leftover Sections column', () => {
    const headers = [...STUDENT_CSV_HEADERS, 'Sections'];
    const check = validateStudentCsvHeaders(headers);
    expect(check.ok).toBe(true);
    for (const sections of ['', '03-Jun', 'not-a-fraction', '6/6']) {
      const cells = [...fullRow({ 'Photo URL': 'https://example.com/photo.jpg' }), sections];
      const parsed = parseStudentRow(cells, check.idx, 2);
      expect(parsed.ok).toBe(true);
      expect(parsed.student.photo).toBe('https://example.com/photo.jpg');
      expect(parsed.student.sectionsCell).toBeUndefined();
    }
  });

  it('leaves a blank Photo URL unset and unwraps an exported photo link', () => {
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    const blank = parseStudentRow(fullRow({ 'Photo URL': '' }), idx, 2);
    expect(blank.ok).toBe(true);
    expect(blank.student.photo).toBeNull();

    const stored = 'https://bucket.s3.ap-south-1.amazonaws.com/students/abc/avatar/a.png';
    const exported = studentToCsvRow({ photo: `/api/s3/view?url=${encodeURIComponent(stored)}`, skills: [] });
    expect(exported[STUDENT_CSV_HEADERS.indexOf('Photo URL')]).toBe(stored);

    const proxied = parseStudentRow(
      fullRow({ 'Photo URL': `/api/s3/view?url=${encodeURIComponent(stored)}` }),
      idx,
      2,
    );
    expect(proxied.ok).toBe(true);
    expect(proxied.student.photo).toBe(stored);

    const bad = parseStudentRow(fullRow({ 'Photo URL': 'not a link' }), idx, 2);
    expect(bad.ok).toBe(false);
    expect(bad.error).toMatch(/Photo URL/);
  });

  it('allows blank Department, Disability Status, Internship Status and Skills', () => {
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    const parsed = parseStudentRow(
      fullRow({ Department: '   ', 'Disability Status': '', 'Internship Status': '', Skills: '' }),
      idx,
      2,
    );
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.student.dept).toBeNull();
    expect(parsed.student.disabilityStatus).toBeNull();
    expect(parsed.student.internshipStatus).toBeNull();
    expect(parsed.student.skills).toEqual([]);
  });

  it('keeps filled Disability Status, Internship Status, Skills and Academic Year', () => {
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    const parsed = parseStudentRow(
      fullRow({
        'Academic Year': '2026-27',
        'Disability Status': 'Visual',
        'Internship Status': 'Ongoing',
        Skills: 'Python; SQL',
      }),
      idx,
      2,
    );
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.student.academicYear).toBe('2026-27');
    expect(parsed.student.disabilityStatus).toBe('Visual');
    expect(parsed.student.internshipStatus).toBe('ongoing');
    expect(parsed.student.skills).toEqual(['Python', 'SQL']);
  });

  it('treats "None" in Skills as blank', () => {
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    for (const cell of ['None', 'none', ' NONE ']) {
      const parsed = parseStudentRow(fullRow({ Skills: cell }), idx, 2);
      if (!parsed.ok) throw new Error(parsed.error);
      expect(parsed.student.skills).toEqual([]);
    }
    const mixed = parseStudentRow(fullRow({ Skills: 'None; SQL' }), idx, 2);
    expect(mixed.student.skills).toEqual(['SQL']);
  });

  it('exports a missing semester blank, so the row uploads again', () => {
    const col = STUDENT_CSV_HEADERS.indexOf('Semester');
    const exported = studentToCsvRow({ semester: '—', skills: [] })[col];
    expect(exported).toBe('');
    expect(studentToCsvRow({ semester: '5', skills: [] })[col]).toBe('5');
    const parsed = parseStudentRow(fullRow({ Semester: exported }), buildHeaderIndex(STUDENT_CSV_HEADERS), 2);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.student.semester).toBeNull();
  });

  it.each([
    ['Male', 'male'],
    ['male', 'male'],
    ['MALE', 'male'],
    ['M', 'male'],
    ['Female', 'female'],
    ['Prefer not to say', 'prefer_not_to_say'],
  ])('stores Gender %j as %j', (cell, stored) => {
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    const parsed = parseStudentRow(fullRow({ Gender: cell }), idx, 2);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.student.gender).toBe(stored);
  });

  it('rejects an unrecognised Gender with a line error', () => {
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    const parsed = parseStudentRow(fullRow({ Gender: 'Man' }), idx, 7);
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toBe('Line 7: Gender must be one of: Male, Female, Other, Prefer not to say.');
  });

  it('keeps a blank Gender unset', () => {
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    const parsed = parseStudentRow(fullRow({ Gender: '' }), idx, 2);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.student.gender).toBeNull();
  });

  it('exports the readable label, and that export uploads again unchanged', () => {
    const genderCol = STUDENT_CSV_HEADERS.indexOf('Gender');
    for (const [stored, label] of [
      ['male', 'Male'],
      ['Male', 'Male'],
      ['prefer_not_to_say', 'Prefer not to say'],
      ['—', ''],
    ]) {
      const row = studentToCsvRow({ gender: stored, skills: [] });
      expect(row[genderCol]).toBe(label);
    }
    const idx = buildHeaderIndex(STUDENT_CSV_HEADERS);
    const exported = studentToCsvRow({ gender: 'prefer_not_to_say', skills: [] })[genderCol];
    const parsed = parseStudentRow(fullRow({ Gender: exported }), idx, 2);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.student.gender).toBe('prefer_not_to_say');
  });

  it('builds import template with same headers as export and one example row', () => {
    const csv = buildStudentsImportTemplateCsv();
    const lines = csv.split('\n');
    expect(lines[0]).toBe(STUDENT_CSV_HEADERS.join(','));
    expect(studentCsvTemplateExampleRow()).toHaveLength(STUDENT_CSV_HEADERS.length);
    expect(lines[1].split(',').length).toBeGreaterThanOrEqual(STUDENT_CSV_HEADERS.length - 2);
    expect(csv).toContain('Karthik Iyer');
    expect(csv).toContain('Sample row');
  });
});

