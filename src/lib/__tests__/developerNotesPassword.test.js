const fs = require('fs');
const path = require('path');
const {
  DEV_NOTES_PASSWORD_FILE,
  resolveDevNotesPassword,
  verifyDevNotesPassword,
} = require('../developerNotesPassword');
const { createDevNotesSessionToken, verifyDevNotesSessionToken } = require('../developerNotesAuth');

// The real password is never in source: these tests inject fake values through env or a fake file reader.
const fileWith = (text) => () => text;
const noFile = () => {
  throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
};

describe('developer notes gate', () => {
  test('uses DEVELOPER_NOTES_PASSWORD when set, ahead of the local file', () => {
    const opts = { env: { DEVELOPER_NOTES_PASSWORD: 'EnvValue!1' }, readFile: fileWith('FileValue!2\n') };
    expect(resolveDevNotesPassword(opts)).toBe('EnvValue!1');
    expect(verifyDevNotesPassword('EnvValue!1', opts)).toBe(true);
    expect(verifyDevNotesPassword('FileValue!2', opts)).toBe(false);
  });

  test('falls back to the local file, first line only, without the line break', () => {
    const opts = { env: {}, readFile: fileWith('FileValue!2\r\nignored second line\n') };
    expect(resolveDevNotesPassword(opts)).toBe('FileValue!2');
    expect(verifyDevNotesPassword('FileValue!2', opts)).toBe(true);
    expect(verifyDevNotesPassword('wrong', opts)).toBe(false);
    expect(verifyDevNotesPassword('', opts)).toBe(false);
  });

  test('reads the file from the app root path it documents', () => {
    let asked = '';
    resolveDevNotesPassword({ env: {}, cwd: '/app', readFile: (p) => { asked = p; return 'x'; } });
    expect(asked).toBe(path.join('/app', DEV_NOTES_PASSWORD_FILE));
    expect(DEV_NOTES_PASSWORD_FILE).toBe('.local/dev-notes-password.txt');
  });

  test('stays locked when neither env nor file is configured', () => {
    const opts = { env: {}, readFile: noFile };
    expect(resolveDevNotesPassword(opts)).toBe('');
    expect(verifyDevNotesPassword('anything', opts)).toBe(false);
    expect(verifyDevNotesPassword('', opts)).toBe(false);
  });

  test('an empty env value is ignored and an empty file keeps the gate locked', () => {
    const opts = { env: { DEVELOPER_NOTES_PASSWORD: '' }, readFile: fileWith('\n') };
    expect(resolveDevNotesPassword(opts)).toBe('');
    expect(verifyDevNotesPassword('anything', opts)).toBe(false);
  });

  test('the source file holds no password literal', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'developerNotesPassword.js'), 'utf8');
    expect(src).not.toMatch(/DEV_NOTES_PASSWORD\s*=\s*['"]/);
  });

  test('session token round-trips', async () => {
    const token = await createDevNotesSessionToken('unit-test-secret');
    await expect(verifyDevNotesSessionToken(token, 'unit-test-secret')).resolves.toBe(true);
    await expect(verifyDevNotesSessionToken(token, 'other-secret')).resolves.toBe(false);
  });
});
