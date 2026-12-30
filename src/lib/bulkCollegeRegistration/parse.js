/** Reads an uploaded CSV or Excel file in memory. Passwords are returned apart from the rows. */
import { createHash } from 'crypto';
import * as XLSX from 'xlsx';
import { normalizeHeader } from '@/lib/csvImportUtils';
import { BulkError } from './errors';
import { MAX_FILE_BYTES, MAX_ROWS } from './statuses';

const FIELDS = {
  collegeName: { label: 'College Name', required: true, aliases: ['college name', 'college', 'college full name', 'institution', 'institution name', 'institute name'] },
  contactName: { label: 'Contact Person / TPO', required: false, aliases: ['contact person tpo', 'contact person', 'contact name', 'tpo', 'tpo name', 'name'] },
  email: { label: 'Email ID', required: true, aliases: ['email id', 'email', 'email address', 'e mail'] },
  phone: { label: 'Phone Number', required: false, aliases: ['phone number', 'phone', 'mobile', 'mobile number', 'contact number'] },
  status: { label: 'Status', required: true, aliases: ['status', 'outreach status'] },
  password: { label: 'Password', required: true, aliases: ['password', 'pwd', 'initial password', 'temporary password'] },
};
const headerKey = (h) => normalizeHeader(String(h || '').replace(/[/\-_.:*]+/g, ' '));
const ALIASES = new Map(Object.entries(FIELDS).flatMap(([f, d]) => d.aliases.map((a) => [headerKey(a), f])));
const MAX_UNZIPPED = 40 * 1024 * 1024;
const SHEET_ROW_CAP = 5000;

const unreadable = () => new BulkError('This file could not be read. Save it again as CSV or Excel and retry.', 400, 'unreadable_file');
const clean = (v) => String(v ?? '').replace(/\u0000/g, '');

/** Checks the zip directory without inflating anything. */
function checkZip(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw unreadable();
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  let total = 0;
  for (let n = 0; n < count; n += 1) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw unreadable();
    total += buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (/vbaProject\.bin$|macrosheets\//i.test(name)) throw new BulkError('Files with macros are not accepted. Save a copy without macros.', 400, 'macro_file');
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  if (total > MAX_UNZIPPED) throw new BulkError('This workbook is too large to read. Remove unused sheets and retry.', 400, 'file_too_large');
}

function readWorkbook(buf, ext) {
  const zip = buf.length > 4 && buf.readUInt32LE(0) === 0x04034b50;
  const ole = buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  if (ole) {
    let paths;
    try { paths = XLSX.CFB.read(buf, { type: 'buffer' }).FullPaths.join('\n'); } catch { throw unreadable(); }
    if (/EncryptedPackage|EncryptionInfo/i.test(paths)) throw new BulkError('Password-protected workbooks are not accepted. Remove the protection and retry.', 400, 'encrypted_file');
    if (/_VBA_PROJECT|\bVBA\b/i.test(paths)) throw new BulkError('Files with macros are not accepted. Save a copy without macros.', 400, 'macro_file');
  }
  if ((ext === 'xlsx' && !zip) || (ext === 'xls' && !ole)) throw new BulkError(`This is not a valid .${ext} file.`, 400, 'wrong_type');
  if (zip) checkZip(buf);

  const opts = { type: 'buffer', cellFormula: false, cellHTML: false, bookVBA: false, cellStyles: false };
  let wb; let sheetName; let names;
  try {
    const meta = XLSX.read(buf, { ...opts, bookSheets: false, sheetRows: 1 });
    names = meta.SheetNames;
    const info = meta.Workbook?.Sheets || [];
    sheetName = names.find((_, i) => !info[i]?.Hidden);
    if (sheetName) wb = XLSX.read(buf, { ...opts, sheets: sheetName, sheetRows: SHEET_ROW_CAP });
  } catch (e) {
    if (/password|encrypt/i.test(String(e?.message))) throw new BulkError('Password-protected workbooks are not accepted. Remove the protection and retry.', 400, 'encrypted_file');
    throw unreadable();
  }
  if (!sheetName) throw new BulkError('This workbook has no visible worksheet.', 400, 'no_sheet');
  const sheet = wb.Sheets[sheetName];
  if (!sheet || !sheet['!ref']) throw new BulkError(`Worksheet “${sheetName}” is empty.`, 400, 'empty_file');
  if (sheet['!fullref'] && XLSX.utils.decode_range(sheet['!fullref']).e.r >= SHEET_ROW_CAP) throw tooMany();
  const range = XLSX.utils.decode_range(sheet['!ref']);
  const lastCol = Math.min(range.e.c, range.s.c + 100);
  const grid = [];
  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const cells = [];
    for (let c = range.s.c; c <= lastCol; c += 1) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })];
      if (!cell || cell.v == null) cells.push('');
      else if (cell.t === 's' || cell.t === 'n') cells.push(clean(cell.v));
      else cells.push(clean(cell.w ?? cell.v));
    }
    if (cells.some((v) => v.trim())) grid.push({ rowNumber: r + 1, cells });
  }
  return { grid, sheetName, ignoredSheets: names.filter((n) => n !== sheetName) };
}

const tooMany = () => new BulkError(`This file has more than ${MAX_ROWS.toLocaleString('en-US')} rows. Split it into smaller files.`, 400, 'too_many_rows');

/**
 * Bulk-only CSV reader. Shared `parseCsv` stays unchanged for other imports.
 * Row numbers are the physical line where the record starts. Blank lines are skipped
 * and keep later line numbers. A quoted field that spans lines still belongs to that starting line.
 */
function parseBulkCsv(text) {
  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const s = text.replace(/^\uFEFF/, '');
  const bad = (message) => { throw new BulkError(message, 400, 'malformed_csv'); };
  const endField = () => { row.push(field); field = ''; quoted = false; };
  const endRecord = () => {
    endField();
    if (row.some((cell) => String(cell).trim() !== '')) records.push({ rowNumber: startLine, cells: row });
    row = [];
  };

  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 1; }
        else inQuotes = false;
      } else {
        if (c === '\n') line += 1;
        field += c;
      }
    } else if (c === '"') {
      if (field !== '' || quoted) bad('This CSV has a quotation mark in an unquoted field.');
      inQuotes = true;
      quoted = true;
    } else if (c === ',') {
      endField();
    } else if (c === '\n') {
      line += 1;
      endRecord();
      startLine = line;
    } else if (c === '\r') {
      /* CRLF: the following LF ends the record */
    } else if (quoted) {
      if (c !== ' ' && c !== '\t') bad('This CSV has text after a closing quote.');
    } else {
      field += c;
    }
  }
  if (inQuotes) bad('This CSV has an unclosed quote.');
  if (field !== '' || row.length || quoted) endRecord();
  if (!records.length) return { headers: null, rows: [] };
  return {
    headers: { rowNumber: records[0].rowNumber, cells: records[0].cells.map((h) => String(h).trim()) },
    rows: records.slice(1),
  };
}

function readCsv(buf) {
  if (buf.includes(0)) throw new BulkError('This is not a valid CSV file. Save it as CSV UTF-8.', 400, 'wrong_type');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch {
    throw new BulkError('This CSV is not UTF-8. Save it as “CSV UTF-8” and retry.', 400, 'wrong_type');
  }
  const { headers, rows } = parseBulkCsv(text);
  if (!headers) throw new BulkError('This file is empty.', 400, 'empty_file');
  return { grid: [headers, ...rows], sheetName: null, ignoredSheets: [] };
}

export function parseUpload(fileName, buffer) {
  const name = clean(fileName).split(/[\\/]/).pop().slice(-255);
  const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase();
  if (!['csv', 'xls', 'xlsx'].includes(ext)) throw new BulkError('Choose a .csv, .xls or .xlsx file.', 400, 'wrong_type');
  if (!buffer?.length) throw new BulkError('This file is empty.', 400, 'empty_file');
  if (buffer.length > MAX_FILE_BYTES) throw new BulkError('This file is larger than 2 MB.', 413, 'file_too_large');

  const { grid, sheetName, ignoredSheets } = ext === 'csv' ? readCsv(buffer) : readWorkbook(buffer, ext);
  if (!grid.length) throw new BulkError('This file is empty.', 400, 'empty_file');
  const [head, ...body] = grid;

  const index = {};
  const ignoredColumns = [];
  head.cells.forEach((h, i) => {
    const field = ALIASES.get(headerKey(h));
    if (!field) { if (h.trim()) ignoredColumns.push(h.trim().slice(0, 60)); return; }
    if (index[field] !== undefined) throw new BulkError(`More than one column matches ${FIELDS[field].label}. Keep only one.`, 400, 'duplicate_column');
    index[field] = i;
  });
  const missing = Object.keys(FIELDS).filter((f) => FIELDS[f].required && index[f] === undefined).map((f) => FIELDS[f].label);
  if (missing.length) {
    throw new BulkError(`Missing column${missing.length > 1 ? 's' : ''}${sheetName ? ` in worksheet “${sheetName}”` : ''}: ${missing.join(', ')}. Use the template headers.`, 400, 'missing_column');
  }
  if (!body.length) throw new BulkError('This file has headers but no rows.', 400, 'empty_file');
  if (body.length > MAX_ROWS) throw tooMany();

  const rows = [];
  const passwords = new Map();
  for (const { rowNumber, cells } of body) {
    const malformed = ext === 'csv' && cells.slice(head.cells.length).some((c) => c.trim());
    const get = (f) => (malformed || index[f] === undefined ? '' : clean(cells[index[f]]));
    rows.push({
      rowNumber, malformed,
      collegeName: get('collegeName').trim(), contactName: get('contactName').trim(), email: get('email').trim(),
      phone: get('phone').trim(), status: get('status').trim(),
    });
    passwords.set(rowNumber, get('password'));
  }
  const fingerprint = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  return { fileName: name, sheetName, ignoredSheets, ignoredColumns, rows, passwords, fingerprint };
}
