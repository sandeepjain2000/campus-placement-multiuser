/** @jest-environment node */
/**
 * Suggest Skills CV reading (PH-SEC-02): the CV review extractor with real child processes for PDF and DOCX, and
 * the TXT path. Storage is mocked (in-memory buffers); no network, no database.
 */
const { extractCvText } = require('@/lib/resumeReview/extractCvText');
const { buildProfileFallbackText, cvExtensionOf, loadStudentResumeSkillContext } = require('@/lib/studentResumeSkillContext');
const { makeDocx, makePdf, legacyDoc } = require('@/lib/resumeReview/__tests__/makeFixtureFiles');
const { suggestSkillsFromResumeText } = require('@/lib/suggestSkillsFromResume');
const { CVS } = require('./syntheticCvs');

jest.setTimeout(30_000);

const EXTRACT = { extractTimeoutMs: 8_000, extractMaxWorkers: 2, extractMaxRssMb: 512 };
const URL = (name) => `https://bucket.s3.amazonaws.com/students/u1/${name}`;
const storage = (buffer) => ({ getObject: async () => ({ buffer }), s3Configured: () => true });
const withStorage = (buffer) => (args) => extractCvText({ ...args, deps: storage(buffer) });

const COMMERCE_LINES = CVS.commerce.split('\n');

describe('extractCvText for Suggest Skills', () => {
  test('PDF (real child process): text is read and keyword matching works on it', async () => {
    const r = await extractCvText({ row: { file_url: URL('cv.pdf'), file_extension: 'pdf' }, config: EXTRACT, deps: storage(makePdf([COMMERCE_LINES])), allowTxt: true });
    expect(r.ok).toBe(true);
    expect(r.kind).toBe('pdf');
    expect(r.text).toContain('Tally Prime');
    expect(suggestSkillsFromResumeText(r.text, [], 100)).toEqual(expect.arrayContaining(['Tally', 'GST', 'Bank Reconciliation']));
  });

  test('DOCX (real child process)', async () => {
    const r = await extractCvText({ row: { file_url: URL('cv.docx'), file_extension: '.docx' }, config: EXTRACT, deps: storage(makeDocx(COMMERCE_LINES)), allowTxt: true });
    expect(r).toMatchObject({ ok: true, kind: 'docx' });
    expect(r.text).toContain('VLOOKUP');
  });

  test('TXT only when the caller opts in; binary content is refused', async () => {
    const txt = Buffer.from(`\uFEFF${CVS.tech}`, 'utf8');
    const on = await extractCvText({ row: { file_url: URL('cv.txt'), file_extension: 'txt' }, config: EXTRACT, deps: storage(txt), allowTxt: true });
    expect(on).toMatchObject({ ok: true, kind: 'txt' });
    expect(on.text.startsWith('Aarav Synthetic')).toBe(true);
    const off = await extractCvText({ row: { file_url: URL('cv.txt'), file_extension: 'txt' }, config: EXTRACT, deps: storage(txt) });
    expect(off).toEqual({ ok: false, reason: 'unsupported_format' }); // CV review behaviour unchanged
    const bin = await extractCvText({ row: { file_url: URL('cv.txt'), file_extension: 'txt' }, config: EXTRACT, deps: storage(Buffer.from([0x41, 0x00, 0x42])), allowTxt: true });
    expect(bin).toMatchObject({ ok: false, reason: 'extract_failed' });
  });

  test('old Word .doc stays unsupported (as before)', async () => {
    const r = await extractCvText({ row: { file_url: URL('cv.doc'), file_extension: 'doc' }, config: EXTRACT, deps: storage(legacyDoc()), allowTxt: true });
    expect(r).toEqual({ ok: false, reason: 'unsupported_format' });
  });

  test('a PDF whose bytes are not a PDF is refused before parsing', async () => {
    const r = await extractCvText({ row: { file_url: URL('cv.pdf'), file_extension: 'pdf' }, config: EXTRACT, deps: storage(Buffer.from('not a pdf')), allowTxt: true });
    expect(r).toMatchObject({ ok: false, reason: 'extract_failed' });
  });
});

describe('cvExtensionOf', () => {
  test.each([
    ['My CV.pdf', 'https://x/a', 'pdf'],
    ['', 'https://b.s3.amazonaws.com/students/u1/cv.DOCX?X-Amz=1', 'docx'],
    [null, 'https://b/cv.txt#x', 'txt'],
    ['no-extension', 'https://b/key', ''],
  ])('%s / %s -> %s', (name, url, ext) => expect(cvExtensionOf(name, url)).toBe(ext));
});

describe('buildProfileFallbackText keeps only skill-relevant text', () => {
  test('drops employer names, dates, education institutions and the existing skill list', () => {
    const text = buildProfileFallbackText({
      bio: 'Commerce student who enjoys accounting.',
      aux: { summary: 'Interested in taxation.', education: 'Example College of Commerce' },
      projects: [{ title: 'GST tracker', description: 'Excel sheet for GST returns', tech_stack: ['Excel', 'VBA'] }],
      internships: [{ title: 'Accounts Intern', organization: 'Example Traders Pvt Ltd', period: 'May-Jun 2024', description: 'Used Tally Prime' }],
      otherWork: [{ title: 'Tutor', organization: 'Example Coaching', description: 'Taught accountancy' }],
    });
    expect(text).toContain('GST tracker — Excel sheet for GST returns — Excel, VBA');
    expect(text).toContain('Accounts Intern — Used Tally Prime');
    expect(text).toContain('Interested in taxation.');
    for (const gone of ['Example Traders', 'May-Jun 2024', 'Example Coaching', 'Example College of Commerce', 'Existing skills']) {
      expect(text).not.toContain(gone);
    }
  });
});

describe('loadStudentResumeSkillContext', () => {
  const makeQ = ({ resumeUrl, cvFileName, bio = '', skills = [], myCvs = [], noCvTable = false } = {}) =>
    jest.fn(async (sql) => {
      if (/FROM student_cvs/.test(sql)) {
        if (noCvTable) throw Object.assign(new Error('relation "student_cvs" does not exist'), { code: '42P01' });
        return { rows: myCvs.slice(0, 1) };
      }
      if (/FROM student_profiles/.test(sql)) return { rows: [{ resume_url: resumeUrl ?? null, bio, aux_profile: cvFileName ? { cvFileName } : {} }] };
      if (/FROM student_skills/.test(sql)) return { rows: skills.map((s) => ({ skill_name: s })) };
      // Real data: the profile CV also has a `resume` row in student_documents (resolveStudentResumeUrl requires it).
      if (/FROM student_documents/.test(sql)) {
        return {
          rows: resumeUrl
            ? [{ document_type: 'resume', document_name: cvFileName || 'cv', file_url: resumeUrl, uploaded_at: '2026-12-01T10:00:00Z' }]
            : [],
        };
      }
      if (/FROM student_projects/.test(sql)) return { rows: [] };
      throw new Error(`unexpected query ${sql}`);
    });

  test('reads the legacy profile CV (PDF) when there are no My CVs rows: five reads, no others', async () => {
    const q = makeQ({ resumeUrl: URL('default.pdf'), cvFileName: 'Default CV.pdf', skills: ['Tally'] });
    const ctx = await loadStudentResumeSkillContext('s1', { config: EXTRACT, q, extract: withStorage(makePdf([COMMERCE_LINES])) });
    expect(q).toHaveBeenCalledTimes(5);
    expect(ctx).toMatchObject({ hasCv: true, skills: ['Tally'] });
    expect(ctx.cvExtract.ok).toBe(true);
    expect(ctx.cvText).toContain('Advanced Excel');
  });

  test('no default CV: only profile text', async () => {
    const q = makeQ({ resumeUrl: null, bio: 'I use Python and SQL.' });
    const extract = jest.fn();
    const ctx = await loadStudentResumeSkillContext('s1', { config: EXTRACT, q, extract });
    expect(extract).not.toHaveBeenCalled();
    expect(ctx).toMatchObject({ hasCv: false, cvText: '', profileText: 'I use Python and SQL.' });
  });

  test('My CVs default is used even when the profile/documents lookup finds nothing (the page shows that CV)', async () => {
    const extract = jest.fn(async () => ({ ok: true, text: 'Prepared GST returns in Tally.' }));
    const q = makeQ({
      resumeUrl: null,
      bio: 'I use Python.',
      myCvs: [{ file_url: URL('mycv-default.docx'), file_size: 2048, file_extension: 'docx', original_file_name: 'Meera CV.docx' }],
    });
    const ctx = await loadStudentResumeSkillContext('s1', { config: EXTRACT, q, extract });
    expect(extract).toHaveBeenCalledTimes(1);
    expect(extract.mock.calls[0][0]).toMatchObject({
      row: { file_url: URL('mycv-default.docx'), file_extension: 'docx', file_size: 2048 },
      allowTxt: true,
    });
    expect(ctx).toMatchObject({ hasCv: true, cvText: 'Prepared GST returns in Tally.', profileText: 'I use Python.' });
    const [cvSql, cvParams] = q.mock.calls.find(([s]) => /FROM student_cvs/.test(s));
    expect(cvSql).toMatch(/student_id = \$1::uuid AND archived_at IS NULL/);
    expect(cvSql).toMatch(/ORDER BY is_default DESC, created_at DESC\s+LIMIT 1/);
    expect(cvParams).toEqual(['s1']);
  });

  test('My CVs row wins over a different legacy profile CV', async () => {
    const extract = jest.fn(async () => ({ ok: true, text: 'x' }));
    const q = makeQ({
      resumeUrl: URL('legacy.pdf'),
      cvFileName: 'legacy.pdf',
      myCvs: [{ file_url: URL('mycv.pdf'), file_size: 10, file_extension: '.PDF', original_file_name: 'mine.pdf' }],
    });
    await loadStudentResumeSkillContext('s1', { config: EXTRACT, q, extract });
    expect(extract.mock.calls[0][0].row).toMatchObject({ file_url: URL('mycv.pdf'), file_extension: 'pdf' });
  });

  test('no student_cvs table on this database: legacy CV still used', async () => {
    const extract = jest.fn(async () => ({ ok: true, text: 'x' }));
    const q = makeQ({ resumeUrl: URL('legacy.pdf'), cvFileName: 'legacy.pdf', noCvTable: true });
    const ctx = await loadStudentResumeSkillContext('s1', { config: EXTRACT, q, extract });
    expect(extract.mock.calls[0][0].row).toMatchObject({ file_url: URL('legacy.pdf'), file_extension: 'pdf' });
    expect(ctx.hasCv).toBe(true);
  });

  test('unreadable CV: reason kept, profile text available', async () => {
    const q = makeQ({ resumeUrl: URL('old.doc'), cvFileName: 'old.doc', bio: 'I use Python.' });
    const ctx = await loadStudentResumeSkillContext('s1', { config: EXTRACT, q, extract: withStorage(legacyDoc()) });
    expect(ctx.cvExtract).toEqual({ ok: false, reason: 'unsupported_format' });
    expect(ctx).toMatchObject({ hasCv: true, cvText: '', profileText: 'I use Python.' });
  });
});
