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
  // The contact column has no validation: whatever is typed is kept, and only blank text has no name.
  test.each([
    ['Principal', 'Principal'], ['TPO', 'TPO'], ['Dr.', 'Dr.'], ['R', 'R'], ['R. K.', 'R. K.'], ['R TPO', 'R TPO'],
    ['Training and Placement Officer', 'Training and Placement Officer'], ['Asha 2', 'Asha 2'], ['A/B', 'A/B'],
    ['Placement Cell', 'Placement Cell'], ['ABC Institute of Technology (Autonomous)', 'ABC Institute of Technology (Autonomous)'],
  ])('keeps %s as typed', (input, full) => {
    const name = parseContactName(input);
    expect(name.error).toBeUndefined();
    expect(`${name.firstName} ${name.lastName}`.trim()).toBe(full);
  });
  test('never rejects, and cleans only what the database cannot store', () => {
    expect(parseContactName('')).toEqual({ firstName: '', lastName: '' });
    expect(parseContactName('A\u0000B\tC')).toEqual({ firstName: 'A B C', lastName: '' });
    const long = parseContactName(`1${'x'.repeat(300)}`);
    expect(long.error).toBeUndefined();
    expect(long.firstName.length).toBe(100);
  });
  test('shared validation is unchanged', () => {
    expect(validatePersonName('R')).toBeTruthy();
    expect(validateRegistration({ firstName: 'Kumar', lastName: 'R' }).errors.lastName).toBeTruthy();
  });
});

describe('contact column is not validated', () => {
  const odd = ['Principal', 'TPO', 'R', 'A/B', 'Asha 2', 'Placement Cell', 'TPO Cell', 'Training and Placement Officer', 'x'.repeat(300), ''];
  test.each(odd)('row with contact "%s" is eligible', (p) => {
    const out = validateRows(csv([row(1, { p })]))[0];
    expect(out).toMatchObject({ category: 'eligible', message: '' });
  });
  test('a file with no contact column is accepted', () => {
    const noContact = H.filter((h) => h !== 'Contact Person / TPO');
    const rows = [row(1), row(2)].map((r) => r.filter((_, i) => i !== 1));
    const out = validateRows(csv(rows, noContact));
    expect(out.map((r) => r.category)).toEqual(['eligible', 'eligible']);
    expect(out[0].contactName).toBe('');
  });
  test('other required columns are still required', () => {
    const noEmail = H.filter((h) => h !== 'Email ID');
    expect(() => csv([row(1).filter((_, i) => i !== 2)], noEmail)).toThrow(/Email ID/);
  });
  test('the account name falls back to the college name when the contact is blank', async () => {
    const { checkFields } = await import('../validate');
    const blank = checkFields({ collegeName: 'North College', contactName: '', email: 'n@example.test', phone: '' }, 'Str0ng!Pass1');
    expect(blank.ok).toBe(true);
    expect(`${blank.firstName} ${blank.lastName}`.trim()).toBe('North College');
    const typed = checkFields({ collegeName: 'North College', contactName: 'TPO Cell', email: 'n@example.test', phone: '' }, 'Str0ng!Pass1');
    expect(`${typed.firstName} ${typed.lastName}`.trim()).toBe('TPO Cell');
    const long = checkFields({ collegeName: 'North College', contactName: 'x'.repeat(300), email: 'n@example.test', phone: '' }, 'Str0ng!Pass1');
    expect(long.ok).toBe(true);
    expect(long.firstName.length).toBeLessThanOrEqual(100);
  });
  test('other row checks still apply with an odd contact', () => {
    expect(cats([row(1, { p: 'TPO', e: 'bad' }), row(2, { p: '', pw: '' }), row(3, { p: 'R', ph: '123' })])).toEqual(['invalid_email', 'missing', 'invalid']);
  });
  test('rows that differ only in the contact still conflict', () => {
    expect(cats([row(1, { p: 'TPO' }), row(1, { p: 'Principal' })])).toEqual(['conflict', 'conflict']);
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
  test('CSV blank lines keep the original source row number', () => {
    const p = parseUpload('a.csv', Buffer.from(`${H.join(',')}\n\n${row(1).join(',')}\n`));
    expect(p.rows[0].rowNumber).toBe(3);
    expect(p.passwords.get(3)).toBe('Str0ng!Pass1');
  });
  test('CSV keeps quoted commas, escaped quotes and multiline values', () => {
    const quoted = parseUpload('a.csv', Buffer.from(`${H.join(',')}\n"Demo, College",Asha Rao,c1@example.test,,Interested,Str0ng!Pass1\n`));
    expect(validateRows(quoted)[0]).toMatchObject({ collegeName: 'Demo, College', category: 'eligible' });
    const escaped = parseUpload('a.csv', Buffer.from(`${H.join(',')}\n"Demo ""North"" College",Asha Rao,c1@example.test,,Interested,Str0ng!Pass1\n`));
    expect(escaped.rows[0].collegeName).toBe('Demo "North" College');
    const multi = parseUpload('a.csv', Buffer.from(`${H.join(',')}\n"Demo\nCollege",Asha Rao,c1@example.test,,Interested,Str0ng!Pass1\nNext College,Asha Rao,c2@example.test,,Interested,Str0ng!Pass2\n`));
    expect(multi.rows.map((r) => r.rowNumber)).toEqual([2, 4]);
    expect(multi.rows[0].collegeName).toBe('Demo\nCollege');
  });
  test('rejects malformed CSV quotes without echoing cell values', () => {
    expect(() => parseUpload('a.csv', Buffer.from(`${H.join(',')}\n"Demo College,Asha Rao,c1@example.test,,Interested,Secret!Pass1\n`))).toThrow(/unclosed quote/);
    expect(() => parseUpload('a.csv', Buffer.from(`${H.join(',')}\nDemo"College,Asha Rao,c1@example.test,,Interested,Secret!Pass1\n`))).toThrow(/quotation mark/);
    try { parseUpload('a.csv', Buffer.from(`${H.join(',')}\n"Demo College,Asha Rao,c1@example.test,,Interested,Secret!Pass1\n`)); } catch (e) {
      expect(String(e.message)).not.toMatch(/Secret/);
    }
  });
});

describe('validation', () => {
  test('categories', () => {
    expect(cats([
      row(1, { s: ' Interested ' }), row(2, { s: 'interested' }), row(3, { s: '' }), row(4, { p: '' }), row(5, { pw: '' }),
      row(6, { e: 'bad' }), row(7, { ph: '123' }), row(8, { pw: 'weak' }), row(9, { c: 'x'.repeat(256) }),
    ])).toEqual(['eligible', 'excluded', 'excluded', 'eligible', 'missing', 'invalid_email', 'invalid', 'invalid', 'invalid']);
    expect(validateRows(csv([row(1, { s: 'INTERESTED' }), row(2, { s: 'Not Interested' })]))[0].message).toBe('Status is not Interested.');
  });
  test('duplicates and conflicts', () => {
    expect(cats([row(1), row(1)])).toEqual(['eligible', 'duplicate']);
    expect(validateRows(csv([row(1), row(1)]))[1].message).toBe('Duplicate of row 2. Only the original record is eligible for registration.');
    expect(cats([row(1), row(2, { e: 'c1@example.test' }), row(3, { c: 'college  2' }), row(4)])).toEqual(['conflict', 'conflict', 'conflict', 'eligible']);
    expect(cats([row(1), row(1, { pw: 'Another!Pass1' })])).toEqual(['conflict', 'conflict']);
    expect(cats([row(1, { s: 'No' }), row(1)])).toEqual(['excluded', 'eligible']);
  });
  test('duplicate rows keep a self-contained reason from the original row', () => {
    const copies = validateRows(csv([row(1), row(1), row(1)]), { colleges: new Set(['college 1']) });
    expect(copies.map((r) => r.category)).toEqual(['already_registered', 'duplicate', 'duplicate']);
    expect(copies[1].message).toBe('Duplicate of row 2. A college with this name already exists in PlacementHub.');
    expect(copies[2].message).toBe('Duplicate of row 2. A college with this name already exists in PlacementHub.');
    const email = validateRows(csv([row(1), row(1)]), { emails: new Set(['c1@example.test']) });
    expect(email[0].category).toBe('already_registered');
    expect(email[1].message).toBe('Duplicate of row 2. This email is already registered in PlacementHub.');
    const role = validateRows(csv([row(1), row(1)]), { emails: new Set(['c1@example.test']), emailRoles: new Map([['c1@example.test', 'student']]) });
    expect(role[1].message).toMatch(/^Duplicate of row 2\. This email is already registered to a /);
    expect(role[1].message).not.toMatch(/college is already registered/i);
    const confirm = validateRows(csv([row(1), row(1)]), { closedEmails: new Set(['c1@example.test']) });
    expect(confirm[0]).toMatchObject({ category: 'eligible', requiresConfirmation: true });
    expect(confirm[1].message).toBe('Duplicate of row 2. Only the original record can be registered, after its own confirmation.');
    const shared = validateRows(csv([row(1), row(1), row(2, { pw: 'Str0ng!Pass1' })]));
    expect(shared.map((r) => r.category)).toEqual(['eligible', 'duplicate', 'eligible']);
    expect(shared[1].message).toBe('Duplicate of row 2. Only the original record is eligible for registration.');
    const spaced = validateRows(csv(Array.from({ length: 30 }, (_, i) => (i === 0 || i === 29 ? row(1) : row(i + 2)))));
    expect(spaced[29]).toMatchObject({ category: 'duplicate', message: 'Duplicate of row 2. Only the original record is eligible for registration.' });
  });
  test('an invalid duplicate password does not refuse the otherwise valid row', () => {
    const parsed = csv([row(1), row(1, { pw: 'weak' }), row(1)]);
    expect(validateRows(parsed).map((r) => r.category)).toEqual(['eligible', 'invalid', 'duplicate']);
    expect(credentialsFromFile(parsed).lookup('c1@example.test', 'college 1').password).toBe('Str0ng!Pass1');
    const missing = csv([row(1), row(1, { pw: '' }), row(1)]);
    expect(validateRows(missing).map((r) => r.category)).toEqual(['eligible', 'missing', 'duplicate']);
    expect(credentialsFromFile(missing).lookup('c1@example.test', 'college 1').password).toBe('Str0ng!Pass1');
  });
  test('passwords longer than 72 bytes are invalid', () => {
    const long = `Aa1!${'x'.repeat(80)}`;
    const uni = `Aa1!${'é'.repeat(40)}`;
    expect(validateRows(csv([row(1, { pw: long })]))[0]).toMatchObject({ category: 'invalid', passwordStatus: 'invalid' });
    expect(validateRows(csv([row(2, { pw: uni })]))[0].category).toBe('invalid');
    expect(validateRows(csv([row(3, { pw: `Aa1!${'x'.repeat(68)}` })]))[0].category).toBe('eligible');
    expect(JSON.stringify(validateRows(csv([row(1, { pw: long })])))).not.toContain(long);
  });
  test('different colleges in one file may share a password', () => {
    const rows = [row(1), row(2, { pw: 'Str0ng!Pass1' }), row(3)];
    expect(cats(rows)).toEqual(['eligible', 'eligible', 'eligible']);
    expect(validateRows(csv(rows)).map((r) => r.passwordStatus)).toEqual(['valid', 'valid', 'valid']);
    expect(cats(rows, { emails: new Set(['c1@example.test']) })).toEqual(['already_registered', 'eligible', 'eligible']);
    expect(validateRows(parseUpload('a.xlsx', book(rows))).map((r) => r.category)).toEqual(['eligible', 'eligible', 'eligible']);
    const credentials = credentialsFromFile(csv(rows));
    expect(credentials.lookup('c1@example.test', 'college 1')).toEqual({ password: 'Str0ng!Pass1' });
    expect(credentials.lookup('c2@example.test', 'college 2')).toEqual({ password: 'Str0ng!Pass1' });
    expect(cats([row(1, { pw: 'weak' }), row(2, { pw: 'weak' })])).toEqual(['invalid', 'invalid']);
    expect(cats([row(1), row(2, { e: 'c1@example.test', pw: 'Str0ng!Pass1' })])).toEqual(['conflict', 'conflict']);
  });
  describe('shared initial password', () => {
    const pw = 'Shared!Pass1';
    const s = (i, o = {}) => row(i, { pw, ...o });
    const ten = Array.from({ length: 10 }, (_, i) => s(i + 1));

    test('ten different colleges are all eligible in CSV and Excel', () => {
      for (const parsed of [csv(ten), parseUpload('a.xlsx', book(ten)), parseUpload('a.xls', book(ten, 'biff8'))]) {
        const out = validateRows(parsed);
        expect(out.every((r) => r.category === 'eligible' && r.passwordStatus === 'valid' && !r.message)).toBe(true);
        expect(countRows(out).categories.eligible).toBe(10);
        expect(JSON.stringify({ out, counts: countRows(out) })).not.toMatch(/repeat|Shared!Pass1/i);
        const credentials = credentialsFromFile(parsed);
        for (const r of out) expect(credentials.lookup(r.emailKey, r.collegeKey)).toEqual({ password: pw });
      }
    });
    test('matching an existing, excluded or invalid row does not block a new college', () => {
      const existing = { emails: new Set(['c1@example.test']), colleges: new Set(['college 2']) };
      expect(cats([s(1), s(2), s(3, { s: 'Not Interested' }), s(4, { e: 'bad' }), s(5, { p: '' }), s(6)], existing))
        .toEqual(['already_registered', 'already_registered', 'excluded', 'invalid_email', 'eligible', 'eligible']);
    });
    test.each(['Sh0rt!a', 'NOLOWER!CASE1', 'noupper!case1', 'NoNumber!Here', 'NoSpecial1234', `Aa1!${'x'.repeat(69)}`, `Aa1!${'é'.repeat(40)}`])(
      'invalid shared password %# is still refused', (bad) => {
        const parsed = csv([s(1, { pw: bad }), s(2, { pw: bad })]);
        for (const r of validateRows(parsed)) expect(r).toMatchObject({ category: 'invalid', passwordStatus: 'invalid' });
        expect(credentialsFromFile(parsed).lookup('c1@example.test', 'college 1').error).toBeTruthy();
      });
    test('duplicate and conflict rules still apply', () => {
      expect(cats([s(1), s(1), s(2)])).toEqual(['eligible', 'duplicate', 'eligible']);
      expect(cats([s(1), s(2, { c: 'College 1' }), s(3)])).toEqual(['conflict', 'conflict', 'eligible']);
      expect(cats([s(1), s(2, { e: 'C1@example.test' }), s(3)])).toEqual(['conflict', 'conflict', 'eligible']);
      expect(cats([s(1), s(1, { p: 'Ravi Menon' }), s(2)])).toEqual(['conflict', 'conflict', 'eligible']);
      expect(cats([s(1), s(1, { ph: '9876543210' }), s(2)])).toEqual(['conflict', 'conflict', 'eligible']);
      const other = csv([s(1), s(1, { pw: 'Another!Pass1' }), s(2)]);
      expect(validateRows(other).map((r) => r.category)).toEqual(['conflict', 'conflict', 'eligible']);
      expect(credentialsFromFile(other).lookup('c1@example.test', 'college 1').error).toMatch(/conflicting/);
      expect(credentialsFromFile(other).lookup('c2@example.test', 'college 2')).toEqual({ password: pw });
    });
    test('a deleted account still needs its own confirmation', () => {
      const out = validateRows(csv([s(1), s(2)]), { closedEmails: new Set(['c1@example.test']) });
      expect(out.map((r) => r.requiresConfirmation)).toEqual([true, false]);
    });
  });
  test('existing and deleted accounts', () => {
    const out = validateRows(csv([row(1), row(2)]), { colleges: new Set(['college 1']), closedEmails: new Set(['c2@example.test']) });
    expect(out[0]).toMatchObject({ category: 'already_registered', message: 'A college with this name already exists in PlacementHub.' });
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
