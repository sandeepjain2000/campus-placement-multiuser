const fs = require('fs');
const path = require('path');
const { resolveDevNotesPassword, verifyDevNotesPassword } = require('../developerNotesPassword');
const { createDevNotesSessionToken, verifyDevNotesSessionToken } = require('../developerNotesAuth');

// The real password is never in source: these tests inject fake values through env.

describe('developer notes gate', () => {
  test('uses DEVELOPER_NOTES_PASSWORD from env', () => {
    const opts = { env: { DEVELOPER_NOTES_PASSWORD: 'EnvValue!1' } };
    expect(resolveDevNotesPassword(opts)).toBe('EnvValue!1');
    expect(verifyDevNotesPassword('EnvValue!1', opts)).toBe(true);
    expect(verifyDevNotesPassword('wrong', opts)).toBe(false);
    expect(verifyDevNotesPassword('', opts)).toBe(false);
  });

  test('stays locked when env is not set or empty', () => {
    for (const env of [{}, { DEVELOPER_NOTES_PASSWORD: '' }]) {
      expect(resolveDevNotesPassword({ env })).toBe('');
      expect(verifyDevNotesPassword('anything', { env })).toBe(false);
      expect(verifyDevNotesPassword('', { env })).toBe(false);
    }
  });

  test('env is the only source: no file is read and no file path is named', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'developerNotesPassword.js'), 'utf8');
    expect(src).not.toMatch(/node:fs|readFileSync|\.local\//);
    expect(src).not.toMatch(/DEV_NOTES_PASSWORD\s*=\s*['"]/);
  });

  test('session token round-trips', async () => {
    const token = await createDevNotesSessionToken('unit-test-secret');
    await expect(verifyDevNotesSessionToken(token, 'unit-test-secret')).resolves.toBe(true);
    await expect(verifyDevNotesSessionToken(token, 'other-secret')).resolves.toBe(false);
  });
});
