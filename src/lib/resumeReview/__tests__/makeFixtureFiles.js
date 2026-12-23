/**
 * Synthetic CV files for extraction tests, built in memory. No real CVs, no new dependencies.
 * Not a test file itself (jest only runs *.test.js).
 */
const zlib = require('node:zlib');

// ---------- PDF ----------

function pdfEscape(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * @param {string[][]} pages  lines of text per page; an empty array makes a page with no text
 * @param {{ imageOnly?: boolean }} [options]
 */
function makePdf(pages, { imageOnly = false } = {}) {
  const objs = [];
  const add = (body) => {
    objs.push(body);
    return objs.length; // object number
  };
  const catalog = add(null);
  const pagesObj = add(null);
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids = [];
  for (const lines of pages) {
    const content = imageOnly || lines.length === 0
      ? '0.5 g 50 50 200 200 re f'
      : lines.map((t, i) => `BT /F1 11 Tf 40 ${760 - i * 15} Td (${pdfEscape(t)}) Tj ET`).join('\n');
    const contentObj = add(`<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`);
    const pageObj = add(
      `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 612 792] /Contents ${contentObj} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`,
    );
    kids.push(pageObj);
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

const damagedPdf = () => Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 9 0 R >> endobj\ngarbage without xref\n', 'latin1');

// ---------- ZIP / DOCX ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * @param {{ name: string, data: Buffer, method?: 0 | 8, declaredSize?: number }[]} entries
 * @param {{ zip64Marker?: boolean }} [options]
 */
function makeZip(entries, { zip64Marker = false } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const method = e.method ?? 8;
    const body = method === 8 ? zlib.deflateRawSync(e.data) : e.data;
    const size = e.declaredSize ?? e.data.length;
    const crc = crc32(e.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(name.length, 26);
    locals.push(local, name, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const parts = [...locals, cd];
  if (zip64Marker) {
    const locator = Buffer.alloc(20);
    locator.writeUInt32LE(0x07064b50, 0);
    parts.push(locator);
  }
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  parts.push(eocd);
  return Buffer.concat(parts);
}

const CONTENT_TYPES =
  '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
const RELS =
  '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';

function xmlEscape(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function documentXml(lines) {
  const paras = lines.map((t) => `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(t)}</w:t></w:r></w:p>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras}</w:body></w:document>`;
}

/** A small valid DOCX with one paragraph per line. */
function makeDocx(lines, { method = 8 } = {}) {
  return makeZip([
    { name: '[Content_Types].xml', data: Buffer.from(CONTENT_TYPES), method },
    { name: '_rels/.rels', data: Buffer.from(RELS), method },
    { name: 'word/document.xml', data: Buffer.from(documentXml(lines)), method },
  ]);
}

/** document.xml declares 1 KB but really inflates to `realMb` MB (a compression-bomb style lie). */
function makeDocxDeclaredSizeLie(realMb = 50) {
  const huge = Buffer.alloc(realMb * 1024 * 1024, 0x20);
  return makeZip([
    { name: '[Content_Types].xml', data: Buffer.from(CONTENT_TYPES) },
    { name: '_rels/.rels', data: Buffer.from(RELS) },
    { name: 'word/document.xml', data: huge, declaredSize: 1024 },
  ]);
}

/** Honest sizes, but the parts really add up to more than the total limit. */
function makeDocxOversizedTotal(partMb = 3, parts = 8) {
  const entries = [
    { name: '[Content_Types].xml', data: Buffer.from(CONTENT_TYPES) },
    { name: '_rels/.rels', data: Buffer.from(RELS) },
    { name: 'word/document.xml', data: Buffer.from(documentXml(['Synthetic'])) },
  ];
  for (let i = 0; i < parts; i += 1) entries.push({ name: `word/media/blob${i}.bin`, data: Buffer.alloc(partMb * 1024 * 1024, 0x41) });
  return makeZip(entries);
}

function makeDocxTooManyEntries(count = 2001) {
  const entries = [{ name: 'word/document.xml', data: Buffer.from(documentXml(['Synthetic'])) }];
  for (let i = 0; i < count; i += 1) entries.push({ name: `x/${i}.txt`, data: Buffer.from('x'), method: 0 });
  return makeZip(entries);
}

const makeDocxZip64Marker = () => makeZip([{ name: 'word/document.xml', data: Buffer.from(documentXml(['Synthetic'])) }], { zip64Marker: true });

/** Old Word binary header (OLE compound file signature). */
const legacyDoc = () => Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(512)]);

const SAMPLE_CV_LINES = [
  'Synthetic Candidate',
  'synthetic.candidate@example.com | +91 98765 43210',
  'EDUCATION',
  'B.Tech, Computer Science and Engineering, Example Institute of Technology, 2022 - 2026',
  'PROJECTS',
  'Campus Event App - built a React Native app to list college events.',
  'SKILLS',
  'Python, JavaScript, React, SQL',
];

module.exports = {
  SAMPLE_CV_LINES,
  crc32,
  damagedPdf,
  documentXml,
  legacyDoc,
  makeDocx,
  makeDocxDeclaredSizeLie,
  makeDocxOversizedTotal,
  makeDocxTooManyEntries,
  makeDocxZip64Marker,
  makePdf,
  makeZip,
};
