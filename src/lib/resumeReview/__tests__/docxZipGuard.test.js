const { checkDocxZip, DOCX_GUARD_LIMITS } = require('../docxZipGuard');
const {
  SAMPLE_CV_LINES,
  makeDocx,
  makeDocxDeclaredSizeLie,
  makeDocxOversizedTotal,
  makeDocxTooManyEntries,
  makeDocxZip64Marker,
  makeZip,
  documentXml,
} = require('./makeFixtureFiles');

describe('checkDocxZip', () => {
  test('accepts a small valid DOCX (deflated and stored)', () => {
    expect(checkDocxZip(makeDocx(SAMPLE_CV_LINES))).toEqual({ ok: true });
    expect(checkDocxZip(makeDocx(SAMPLE_CV_LINES, { method: 0 }))).toEqual({ ok: true });
  });

  test('refuses a declared-size lie without inflating the real 50 MB', () => {
    const lie = makeDocxDeclaredSizeLie(50);
    expect(lie.length).toBeLessThan(1024 * 1024); // compressed file is small
    if (global.gc) global.gc();
    const before = process.memoryUsage();
    const result = checkDocxZip(lie);
    const after = process.memoryUsage();
    expect(result).toEqual({ ok: false, why: 'size_mismatch' });
    // Inflate stops at the declared 1 KB; it never builds the 50 MB output.
    const grewMb = (after.arrayBuffers + after.heapUsed - before.arrayBuffers - before.heapUsed) / (1024 * 1024);
    expect(grewMb).toBeLessThan(20);
  });

  test('refuses parts that really add up past the total limit', () => {
    expect(checkDocxZip(makeDocxOversizedTotal(3, 8))).toEqual({ ok: false, why: 'total_too_large' });
  });

  test('refuses a document.xml declared over its own limit', () => {
    const zip = makeZip([
      { name: 'word/document.xml', data: Buffer.from(documentXml(['x'])), declaredSize: DOCX_GUARD_LIMITS.maxDocumentXmlBytes + 1 },
    ]);
    expect(checkDocxZip(zip)).toEqual({ ok: false, why: 'document_too_large' });
  });

  test('refuses too many entries, ZIP64 and truncated files', () => {
    expect(checkDocxZip(makeDocxTooManyEntries(2001))).toEqual({ ok: false, why: 'too_many_entries' });
    expect(checkDocxZip(makeDocxZip64Marker())).toEqual({ ok: false, why: 'zip64' });
    const valid = makeDocx(SAMPLE_CV_LINES);
    expect(checkDocxZip(valid.subarray(0, valid.length - 30)).ok).toBe(false);
    expect(checkDocxZip(Buffer.from('PK'))).toEqual({ ok: false, why: 'too_small' });
  });

  test('refuses encrypted entries and unsupported methods', () => {
    const enc = makeDocx(SAMPLE_CV_LINES);
    // Set the encryption flag on the first central directory entry.
    const cd = enc.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    enc.writeUInt16LE(1, cd + 8);
    expect(checkDocxZip(enc)).toEqual({ ok: false, why: 'encrypted' });

    const bz = makeDocx(SAMPLE_CV_LINES);
    const cd2 = bz.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    bz.writeUInt16LE(12, cd2 + 10); // bzip2
    expect(checkDocxZip(bz)).toEqual({ ok: false, why: 'unsupported_method' });
  });

  test('refuses a ZIP that is not a Word document', () => {
    expect(checkDocxZip(makeZip([{ name: 'readme.txt', data: Buffer.from('hello') }]))).toEqual({ ok: false, why: 'not_docx' });
  });
});
