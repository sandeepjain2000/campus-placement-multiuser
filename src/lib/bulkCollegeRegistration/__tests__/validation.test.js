import * as XLSX from 'xlsx';
import { rowsToCsv } from '@/lib/csvExport';
import { validatePersonName, validateRegistration } from '@/lib/validators';
import { parseUpload } from '../parse';
import { parseContactName } from '../names';
import { countRows, validateRows } from '../validate';
import { credentialsFromFile } from '../credentials';
import { resultsFile, safeCsvCell, templateFile } from '../export';
import { classifyMail } from '../service';
import { TEMPLATE_HEADERS as H } from '../statuses';

const row = (i, o = {}) => {
  const r = { c: `College ${i}`, p: 'Asha Rao', e: `c${i}@example.test`, ph: '', s: 'Interested', pw: `Str0ng!Pass${i}`, ...o };
  return [r.c, r.p, r.e, r.ph, r.s, r.pw];
};
const csv = (rows, h = H) => parseUpload('a.csv', Buffer.from(rowsToCsv(h, rows)));
const cats = (rows, existing) => validateRows(csv(rows), existing).map((r) => r.category);
function book(rows, type = 'xlsx', hiddenFirst = false) {
  const wb = XLSX.utils.book_new();
  if (hiddenFirst) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['x']]), 'Hidden');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([H, ...rows]), 'Main');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['y']]), 'Other');
  if (hiddenFirst) wb.Workbook = { Sheets: [{ Hidden: 1 }, { Hidden: 0 }, { Hidden: 0 }] };
  return XLSX.write(wb, { type: 'buffer', bookType: type });
}

describe('contact names', () => {
  test.each([
    ['Dr. Asha Rao', 'Asha', 'Rao'], ['Prof. Dr.Asha Rao', 'Asha', 'Rao'], ['Asha Rao (TPO)', 'Asha', 'Rao'], ['Asha Rao, Principal', 'Asha', 'Rao'],
    ['R Kumar', 'R Kumar', ''], ['R. Kumar', 'R. Kumar', ''], ['K.S. Anand Rao', 'K.S. Anand', 'Rao'], ['Anand K Rao', 'Anand', 'K Rao'],
    ['Kumar R', 'Kumar R', ''], ['K.Rao', 'K. Rao', ''], ['Dr. A. P. J. Rao', 'A. P. J. Rao', ''], ['Mary-Jane Watson', 'Mary-Jane', 'Watson'],
  ])('%s', (input, firstName, lastName) => expect(parseContactName(input)).toEqual({ firstName, lastName }));
  test.each(['Principal', 'TPO', 'Dr.', 'R', 'R. K.', 'R TPO', 'Training and Placement Officer', 'Asha 2', 'A/B'])('rejects %s', (n) => {
    expect(parseContactName(n).error).toBeTruthy();
  });
  test('shared validation is unchanged', () => {
    expect(validatePersonName('R')).toBeTruthy();
    expect(validateRegistration({ firstName: 'Kumar', lastName: 'R' }).errors.lastName).toBeTruthy();
  });
});

describe('parsing', () => {
  test.each(['xlsx', 'biff8'])('reads %s and names the sheet', (type) => {
    const p = parseUpload(type === 'xlsx' ? 'a.xlsx' : 'a.xls', book([row(1, { ph: 9876543210 })], type));
    expect(p).toMatchObject({ sheetName: 'Main', ignoredSheets: ['Other'] });
    expect(validateRows(p)[0]).toMatchObject({ category: 'eligible', phone: '+919876543210' });
  });
  test('skips a hidden first sheet', () => {
    expect(parseUpload('a.xlsx', book([row(1)], 'xlsx', true))).toMatchObject({ sheetName: 'Main', ignoredSheets: ['Hidden', 'Other'] });
  });
  test('accepts aliases and lists ignored columns', () => {
    const p = csv([['A College', 'Asha', 'a@example.test', 'Interested', 'Str0ng!Pass1', 'z']], ['Institution', 'TPO', 'E-mail', 'Outreach Status', 'pwd', 'Notes']);
    expect(p.ignoredColumns).toEqual(['Notes']);
    expect(validateRows(p)[0].category).toBe('eligible');
  });
  test('rejects bad files', () => {
    expect(() => parseUpload('a.txt', Buffer.from('x'))).toThrow(/Choose/);
    expect(() => parseUpload('a.xlsx', Buffer.from('hello world'))).toThrow(/valid/);
    expect(() => parseUpload('a.csv', Buffer.alloc(2 * 1024 * 1024 + 1, 97))).toThrow(/2 MB/);
    expect(() => csv([row(1).slice(0, 5)], H.slice(0, 5))).toThrow(/Password/);
    expect(() => csv([[...row(1), 'x']], [...H, 'email'])).toThrow(/More than one/);
    expect(() => csv(Array.from({ length: 1001 }, (_, i) => row(i)))).toThrow(/1,000/);
  });
  test('keeps quoted and padded passwords exactly', () => {
    const p = csv([row(1, { pw: ' Ab,"cd!12345' })]);
    expect(p.passwords.get(2)).toBe(' Ab,"cd!12345');
    expect(validateRows(p)[0].warning).toMatch(/space/);
  });
  test('hides every value of a CSV row with extra cells', () => {
    const p = parseUpload('a.csv', Buffer.from(`${H.join(',')}\nA,B,c@d.ee,,Interested,Secret,Part!1`));
    expect(JSON.stringify(validateRows(p))).not.toMatch(/Secret|Part/);
  });
  test('fingerprint ignores passwords', () => {
    expect(csv([row(1)]).fingerprint).toBe(csv([row(1, { pw: 'Other!Pass123' })]).fingerprint);
  });
});

describe('validation', () => {
  test('categories', () => {
    expect(cats([
      row(1, { s: ' Interested ' }), row(2, { s: 'interested' }), row(3, { s: '' }), row(4, { p: '' }), row(5, { pw: '' }),
      row(6, { e: 'bad' }), row(7, { ph: '123' }), row(8, { pw: 'weak' }), row(9, { c: 'x'.repeat(256) }),
    ])).toEqual(['eligible', 'excluded', 'excluded', 'missing', 'missing', 'invalid_email', 'invalid', 'invalid', 'invalid']);
  });
  test('duplicates and conflicts', () => {
    expect(cats([row(1), row(1)])).toEqual(['eligible', 'duplicate']);
    expect(cats([row(1), row(2, { e: 'c1@example.test' }), row(3, { c: 'college  2' }), row(4)])).toEqual(['conflict', 'conflict', 'conflict', 'eligible']);
    expect(cats([row(1), row(1, { pw: 'Another!Pass1' })])).toEqual(['conflict', 'conflict']);
    expect(cats([row(1, { s: 'No' }), row(1)])).toEqual(['excluded', 'eligible']);
  });
  test('repeated passwords block every row involved, even when one is registered', () => {
    const rows = [row(1), row(2, { pw: 'Str0ng!Pass1' }), row(3)];
    expect(cats(rows)).toEqual(['repeated_password', 'repeated_password', 'eligible']);
    expect(cats(rows, { emails: new Set(['c1@example.test']) })).toEqual(['already_registered', 'repeated_password', 'eligible']);
    expect(credentialsFromFile(csv(rows)).lookup('c2@example.test', 'college 2').error).toMatch(/same password/);
  });
  test('existing and deleted accounts', () => {
    const out = validateRows(csv([row(1), row(2)]), { colleges: new Set(['college 1']), closedEmails: new Set(['c2@example.test']) });
    expect(out[0].category).toBe('already_registered');
    expect(out[1].requiresConfirmation).toBe(true);
    expect(countRows(out)).toMatchObject({ total: 2, interested: 2, excluded: 0 });
  });
  test('validated rows never contain passwords', () => {
    expect(JSON.stringify(validateRows(csv([row(1), row(2, { pw: 'leakme' })])))).not.toMatch(/Str0ng|leakme/);
  });
});

describe('files and mail outcomes', () => {
  test('templates', () => {
    expect(templateFile('csv').body).toContain('Password');
    const wb = XLSX.read(templateFile('xlsx').body, { type: 'buffer' });
    expect(XLSX.utils.sheet_to_json(wb.Sheets.Colleges, { header: 1 })[0]).toEqual(H);
  });
  test('export neutralises formulas', () => {
    expect(safeCsvCell('=1+1')).toBe("'=1+1");
    expect(safeCsvCell('+919876543210')).toBe('+919876543210');
    expect(resultsFile('csv', [{ collegeName: '@SUM(A1)', registrationStatus: 'pending', emailStatus: 'skipped' }]).body).toContain("'@SUM(A1)");
  });
  test('mail outcomes', () => {
    expect(classifyMail({ sent: true }).status).toBe('sent');
    expect(classifyMail({ skipped: true, reason: 'daily_limit_reached' })).toMatchObject({ status: 'skipped', code: 'daily_limit_reached' });
    expect(classifyMail(null, Object.assign(new Error('x'), { code: 'ECONNABORTED' })).status).toBe('unknown');
    expect(classifyMail(null, Object.assign(new Error('x'), { responseCode: 503 })).status).toBe('unknown');
    expect(classifyMail(null, Object.assign(new Error('x'), { responseCode: 400 })).status).toBe('failed');
    expect(classifyMail({}).status).toBe('unknown');
  });
});
