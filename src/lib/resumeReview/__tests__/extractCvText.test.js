/**
 * extractCvText: S3 is mocked; the parser runs in the REAL child process unless a test replaces it.
 */
jest.mock('@/lib/s3', () => ({ getObjectBufferFromKey: jest.fn(), isS3Configured: jest.fn(() => true) }));

const { extractCvText, stripPageMarkers, MAX_FILE_BYTES, LOCAL_MAX_CHARS } = require('../extractCvText');
const { activeExtractChildren } = require('../extractInChild');
const {
  SAMPLE_CV_LINES,
  damagedPdf,
  legacyDoc,
  makeDocx,
  makeDocxDeclaredSizeLie,
  makePdf,
} = require('./makeFixtureFiles');

jest.setTimeout(30_000);

const CONFIG = { extractTimeoutMs: 8_000, extractMaxWorkers: 2, extractMaxRssMb: 512 };
const URL_PDF = 'https://bucket.s3.ap-south-1.amazonaws.com/students/u1/abc-cv.pdf';
const URL_DOCX = 'https://bucket.s3.ap-south-1.amazonaws.com/students/u1/abc-cv.docx';

const objectOf = (buffer) => jest.fn(async () => ({ buffer, contentType: null }));
const row = (ext, size = 1000, url = ext === 'docx' ? URL_DOCX : URL_PDF) => ({ file_url: url, file_size: size, file_extension: ext });

afterEach(() => {
  expect(activeExtractChildren()).toBe(0);
});

describe('extractCvText — reading', () => {
  test('PDF: text read, page markers removed, coverage complete', async () => {
    const lines = [...SAMPLE_CV_LINES, ...Array.from({ length: 12 }, (_, i) => `Detail line ${i + 1} describing coursework and projects in some depth`)];
    const r = await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: objectOf(makePdf([lines])) } });
    expect(r.ok).toBe(true);
    expect(r.kind).toBe('pdf');
    expect(r.text).toContain('Synthetic Candidate');
    expect(r.text).not.toMatch(/--\s*1\s+of\s+1\s*--/);
    expect(r.pagesTotal).toBe(1);
    expect(r.truncated).toBe(false);
    expect(r.lowDensity).toBe(false);
    expect(r.partialReason).toBeNull();
  });

  test('PDF with 9 pages: first 6 read, partial because of pages', async () => {
    const pages = Array.from({ length: 9 }, (_, i) => Array.from({ length: 20 }, (_, j) => `Page ${i + 1} line ${j + 1} with enough words to count as real text`));
    const r = await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: objectOf(makePdf(pages)) } });
    expect(r.ok).toBe(true);
    expect(r.pagesTotal).toBe(9);
    expect(r.pagesRead).toBe(6);
    expect(r.truncated).toBe(true);
    expect(r.partialReason).toBe('pages');
  });

  test('PDF with very little text per page is marked partial (low text)', async () => {
    const pages = [['Name'], ['Skills'], ['Python']];
    const r = await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: objectOf(makePdf(pages)) } });
    expect(r.ok).toBe(true);
    expect(r.lowDensity).toBe(true);
    expect(r.partialReason).toBe('low_text');
  });

  test('image-only PDF: no_text (not "missing information")', async () => {
    const r = await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: objectOf(makePdf([[]], { imageOnly: true })) } });
    expect(r).toEqual({ ok: false, reason: 'no_text' });
  });

  test('damaged PDF: extract_failed', async () => {
    const r = await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: objectOf(damagedPdf()) } });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('extract_failed');
  });

  test('DOCX: text read; page count unknown', async () => {
    const r = await extractCvText({ row: row('docx'), config: CONFIG, deps: { getObject: objectOf(makeDocx(SAMPLE_CV_LINES)) } });
    expect(r.ok).toBe(true);
    expect(r.kind).toBe('docx');
    expect(r.text).toContain('Campus Event App');
    expect(r.pagesTotal).toBeNull();
    expect(r.lowDensity).toBe(false);
  });

  test('crafted DOCX never reaches the parser', async () => {
    const extract = jest.fn();
    const r = await extractCvText({ row: row('docx'), config: CONFIG, deps: { getObject: objectOf(makeDocxDeclaredSizeLie(50)), extract } });
    expect(r).toEqual({ ok: false, reason: 'extract_failed', detail: 'docx_guard_size_mismatch' });
    expect(extract).not.toHaveBeenCalled();
  });

  test('very long text is cut and marked partial (length)', async () => {
    const long = Array.from({ length: 2_000 }, (_, i) => `Line ${i} with some ordinary descriptive words here`).join('\n');
    const extract = jest.fn(async () => ({ ok: true, text: long, pagesTotal: null, pagesRead: null }));
    const r = await extractCvText({ row: row('docx'), config: CONFIG, deps: { getObject: objectOf(makeDocx(['x'])), extract } });
    expect(r.ok).toBe(true);
    expect(r.text.length).toBeLessThanOrEqual(LOCAL_MAX_CHARS);
    expect(r.truncated).toBe(true);
    expect(r.partialReason).toBe('length');
  });
});

describe('extractCvText — refusals before parsing', () => {
  test.each(['doc', 'txt', '', 'exe'])('extension %p is unsupported and nothing is downloaded', async (ext) => {
    const getObject = jest.fn();
    const r = await extractCvText({ row: row(ext), config: CONFIG, deps: { getObject } });
    expect(r).toEqual({ ok: false, reason: 'unsupported_format' });
    expect(getObject).not.toHaveBeenCalled();
  });

  test('oversized row and oversized download', async () => {
    const getObject = jest.fn();
    expect(await extractCvText({ row: row('pdf', MAX_FILE_BYTES + 1), config: CONFIG, deps: { getObject } })).toEqual({ ok: false, reason: 'file_too_large' });
    expect(getObject).not.toHaveBeenCalled();
    const big = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(MAX_FILE_BYTES + 128 * 1024)]);
    expect(await extractCvText({ row: row('pdf', null), config: CONFIG, deps: { getObject: objectOf(big) } })).toEqual({ ok: false, reason: 'file_too_large' });
  });

  test('missing file URL, bad URL and missing object', async () => {
    expect(await extractCvText({ row: { file_url: '', file_extension: 'pdf' }, config: CONFIG })).toEqual({ ok: false, reason: 'file_missing' });
    expect((await extractCvText({ row: row('pdf', 100, 'not a url'), config: CONFIG })).reason).toBe('file_missing');
    const notFound = jest.fn(async () => { const e = new Error('nope'); e.name = 'NoSuchKey'; throw e; });
    expect(await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: notFound } })).toEqual({ ok: false, reason: 'file_missing', detail: 's3_not_found' });
  });

  test('storage not configured or failing', async () => {
    expect(await extractCvText({ row: row('pdf'), config: CONFIG, deps: { s3Configured: () => false } })).toEqual({
      ok: false,
      reason: 'storage_unavailable',
      detail: 's3_not_configured',
    });
    const boom = jest.fn(async () => { throw new Error('AccessDenied with some detail'); });
    const r = await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: boom } });
    expect(r).toEqual({ ok: false, reason: 'storage_unavailable', detail: 's3_error' });
    expect(JSON.stringify(r)).not.toContain('AccessDenied');
  });

  test('magic bytes must match the stored type', async () => {
    const r = await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: objectOf(legacyDoc()) } });
    expect(r).toEqual({ ok: false, reason: 'extract_failed', detail: 'magic_mismatch' });
    const r2 = await extractCvText({ row: row('docx'), config: CONFIG, deps: { getObject: objectOf(makePdf([['x']])) } });
    expect(r2).toEqual({ ok: false, reason: 'extract_failed', detail: 'magic_mismatch' });
  });

  test('child reasons pass through; unknown ones become extract_failed', async () => {
    const pdf = makePdf([['x']]);
    for (const reason of ['busy', 'extract_timeout', 'password_protected']) {
      const extract = jest.fn(async () => ({ ok: false, reason, detail: 'd' }));
      const r = await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: objectOf(pdf), extract } });
      expect(r.reason).toBe(reason);
    }
    const weird = jest.fn(async () => ({ ok: false, reason: 'something_else' }));
    expect((await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: objectOf(pdf), extract: weird } })).reason).toBe('extract_failed');
  });

  test('passes the configured limits to the child', async () => {
    const extract = jest.fn(async () => ({ ok: true, text: 'Some text here', pagesTotal: 1, pagesRead: 1 }));
    await extractCvText({ row: row('pdf'), config: { extractTimeoutMs: 1234, extractMaxWorkers: 1, extractMaxRssMb: 300 }, deps: { getObject: objectOf(makePdf([['x']])), extract } });
    expect(extract).toHaveBeenCalledWith(expect.objectContaining({ kind: 'pdf', maxPages: 6, timeoutMs: 1234, maxChildren: 1, maxRssMb: 300 }));
  });
});

describe('extractCvText — no logging (N1.4, E1)', () => {
  test('nothing is written to the console on success or failure, and no temp files are created', async () => {
    const fs = require('node:fs');
    const os = require('node:os');
    const spies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
    const tmpBefore = new Set(fs.readdirSync(os.tmpdir()));
    try {
      await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: objectOf(makePdf([SAMPLE_CV_LINES])) } });
      await extractCvText({ row: row('docx'), config: CONFIG, deps: { getObject: objectOf(makeDocx(SAMPLE_CV_LINES)) } });
      await extractCvText({ row: row('pdf'), config: CONFIG, deps: { getObject: objectOf(damagedPdf()) } });
      for (const s of spies) expect(s).not.toHaveBeenCalled();
      const created = fs.readdirSync(os.tmpdir()).filter((f) => !tmpBefore.has(f) && !f.startsWith('cvreview-child-') && !f.startsWith('jest'));
      expect(created.filter((f) => /cv|resume|pdf|docx/i.test(f))).toEqual([]);
    } finally {
      for (const s of spies) s.mockRestore();
    }
  });
});

describe('stripPageMarkers', () => {
  test('removes v2 markers only', () => {
    expect(stripPageMarkers('A\n\n-- 1 of 2 --\n\nB\n-- 2 of 2 --\n')).toBe('A\n\n\n\nB');
    expect(stripPageMarkers('Score -- 1 of 2 -- inline stays')).toBe('Score -- 1 of 2 -- inline stays');
  });
});
