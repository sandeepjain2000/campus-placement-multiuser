const { hasPhoneNumber, LOCAL_CHECKS, runLocalChecks } = require('../localChecks');
const { normalizeCvText } = require('../normalizeText');
const { CASES, COMPLETE_FRESHER, MISSING_EMAIL, SPARSE_FRESHER } = require('./fixtures/textCvs');

const PDF_COMPLETE = { kind: 'pdf', pagesTotal: 1, truncated: false, lowDensity: false };
const types = (r) => r.findings.map((f) => f.type).sort();

describe('local checks on synthetic CVs (answer key)', () => {
  test.each(CASES.map((c) => [c.name, c]))('%s', (_name, c) => {
    const r = runLocalChecks({ text: normalizeCvText(c.text), extraction: PDF_COMPLETE, isAlumni: Boolean(c.isAlumni) });
    expect(types(r)).toEqual([...c.expectLocal].sort());
  });
});

describe('fairness to freshers and alumni (R4, AC4.2)', () => {
  test('no finding ever asks for CGPA, LinkedIn, GitHub, portfolio, certifications or work experience', () => {
    for (const c of CASES) {
      const r = runLocalChecks({ text: normalizeCvText(c.text), extraction: PDF_COMPLETE, isAlumni: Boolean(c.isAlumni) });
      for (const f of r.findings) {
        expect(`${f.issue} ${f.suggestion}`).not.toMatch(/\b(cgpa|gpa|linkedin|github|portfolio)\b/i);
        expect(f.suggestion).not.toMatch(/add (your )?work experience/i);
      }
    }
  });

  test('the experience suggestion says work experience is not required', () => {
    const r = runLocalChecks({ text: SPARSE_FRESHER, extraction: PDF_COMPLETE });
    const f = r.findings.find((x) => x.type === 'missing_experience_any');
    expect(f.severity).toBe('recommended');
    expect(f.suggestion).toMatch(/not required/);
  });

  test('page length: 3 pages is flagged for a student, not for an alumnus', () => {
    const three = { ...PDF_COMPLETE, pagesTotal: 3 };
    expect(types(runLocalChecks({ text: COMPLETE_FRESHER, extraction: three }))).toEqual(['length_pages']);
    expect(types(runLocalChecks({ text: COMPLETE_FRESHER, extraction: three, isAlumni: true }))).toEqual([]);
    expect(types(runLocalChecks({ text: COMPLETE_FRESHER, extraction: { ...three, pagesTotal: 4 }, isAlumni: true }))).toEqual(['length_pages']);
  });

  test('DOCX has no page count, so no length finding', () => {
    expect(types(runLocalChecks({ text: COMPLETE_FRESHER, extraction: { kind: 'docx', pagesTotal: null } }))).toEqual([]);
  });
});

describe('severity and partial text (R4, D3)', () => {
  test('complete text: missing email is a Fix', () => {
    const f = runLocalChecks({ text: MISSING_EMAIL, extraction: PDF_COMPLETE }).findings[0];
    expect(f).toMatchObject({ type: 'missing_email', severity: 'fix', category: 'missing_details', source: 'local', section: 'Top of CV' });
    expect(f.issue).toBe('No email address was found.');
  });

  test('partial text: missing email is softened and worded "we could not find"', () => {
    const f = runLocalChecks({ text: MISSING_EMAIL, extraction: { ...PDF_COMPLETE, truncated: true } }).findings[0];
    expect(f.severity).toBe('recommended');
    expect(f.issue).toMatch(/could not find/);
  });

  test('partial text skips checks that need the whole CV', () => {
    const r = runLocalChecks({ text: SPARSE_FRESHER, extraction: { ...PDF_COMPLETE, lowDensity: true } });
    expect(types(r)).toEqual([]);
    expect(r.partial).toBe(true);
    expect(r.skipped.sort()).toEqual(['missing_degree', 'missing_education_years', 'missing_experience_any', 'missing_skills', 'no_headings']);
    expect(r.ran).toContain('missing_email');
  });

  test('ran + skipped always covers every local check', () => {
    for (const extraction of [PDF_COMPLETE, { ...PDF_COMPLETE, truncated: true }]) {
      const r = runLocalChecks({ text: COMPLETE_FRESHER, extraction });
      expect([...r.ran, ...r.skipped].sort()).toEqual(Object.keys(LOCAL_CHECKS).sort());
    }
  });

  test('every finding has fixed-text fields and no invented content', () => {
    for (const c of CASES) {
      for (const f of runLocalChecks({ text: c.text, extraction: PDF_COMPLETE, isAlumni: Boolean(c.isAlumni) }).findings) {
        expect(['fix', 'recommended', 'optional']).toContain(f.severity);
        expect(['missing_details', 'best_practices']).toContain(f.category);
        expect(LOCAL_CHECKS[f.type]).toBe(f.category);
        expect(typeof f.issue).toBe('string');
        expect(typeof f.suggestion).toBe('string');
        if (f.quote != null) expect(c.text.includes(f.quote)).toBe(true);
      }
    }
  });
});

describe('hasPhoneNumber', () => {
  test.each(['+91 98765 43210', '98765 43210', '9876543210', '+91-9876543210', '(+91) 98765-43210', '09876543210', '0471-2345678', '+44 20 7946 0958', '+1 (415) 555-0132'])('%p is a phone', (t) => {
    expect(hasPhoneNumber(`Call ${t} today`)).toBe(true);
  });
  test.each(['2022 - 2026', '1234 5678 9012', 'CGPA 8.4 / 10', 'Roll No 21CS1045', '12345', '5876543210'])('%p is not a phone', (t) => {
    expect(hasPhoneNumber(`Note ${t} here`)).toBe(false);
  });
});
