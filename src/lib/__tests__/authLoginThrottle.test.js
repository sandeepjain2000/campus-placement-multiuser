/**
 * PlacementHub sign-in (authOptions authorize) with the login throttle.
 * DB, bcrypt and captcha are mocked; the real authorize() and loginThrottle run.
 */
jest.mock('@/lib/db', () => ({ query: jest.fn() }));
jest.mock('bcryptjs', () => ({ compare: jest.fn() }));
jest.mock('@/lib/simpleCaptcha', () => ({
  explainCaptchaFailure: jest.fn(() => null),
  captchaFailureMessage: jest.fn(() => 'Captcha wrong'),
}));

const { query } = require('@/lib/db');
const bcrypt = require('bcryptjs');
const { explainCaptchaFailure } = require('@/lib/simpleCaptcha');
const { authOptions } = require('@/lib/auth');
const { __resetLoginThrottleForTests, LOGIN_THROTTLED_MESSAGE } = require('@/lib/loginThrottle');

const authorize = authOptions.providers[0].options.authorize;
const USER = {
  id: 'u1',
  email: 'qa@college.edu',
  password_hash: 'hash',
  role: 'student',
  first_name: 'Q',
  last_name: 'A',
  is_active: true,
  email_verified_at: new Date(),
};

function req(ip = '203.0.113.10') {
  return { headers: { 'x-real-ip': ip } };
}
const creds = (email = 'qa@college.edu', password = 'pw') => ({ email, password, captchaToken: 't', captchaAnswer: 'a' });

beforeEach(() => {
  jest.clearAllMocks();
  __resetLoginThrottleForTests();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  query.mockImplementation(async (sql, params) => {
    if (/FROM users u/.test(sql)) return { rows: params[0] === USER.email ? [USER] : [] };
    return { rows: [] };
  });
});
afterEach(() => jest.restoreAllMocks());

test('normal sign-in still works and returns the user', async () => {
  bcrypt.compare.mockResolvedValue(true);
  const user = await authorize(creds(), req());
  expect(user.id).toBe('u1');
});

test('wrong password message is unchanged before the limit', async () => {
  bcrypt.compare.mockResolvedValue(false);
  await expect(authorize(creds(), req())).rejects.toThrow(/Incorrect password/);
});

test('10 wrong passwords pause the account, even the correct password', async () => {
  bcrypt.compare.mockResolvedValue(false);
  for (let i = 0; i < 10; i += 1) await expect(authorize(creds(), req())).rejects.toThrow(/Incorrect password/);
  bcrypt.compare.mockResolvedValue(true);
  await expect(authorize(creds(), req())).rejects.toThrow(LOGIN_THROTTLED_MESSAGE);
});

test('a paused account does not touch the database or bcrypt', async () => {
  bcrypt.compare.mockResolvedValue(false);
  for (let i = 0; i < 10; i += 1) await authorize(creds(), req()).catch(() => {});
  query.mockClear();
  bcrypt.compare.mockClear();
  await expect(authorize(creds(), req())).rejects.toThrow(LOGIN_THROTTLED_MESSAGE);
  expect(query).not.toHaveBeenCalled();
  expect(bcrypt.compare).not.toHaveBeenCalled();
});

test('a few typos then the right password clears the count', async () => {
  bcrypt.compare.mockResolvedValue(false);
  for (let i = 0; i < 9; i += 1) await authorize(creds(), req()).catch(() => {});
  bcrypt.compare.mockResolvedValue(true);
  await expect(authorize(creds(), req())).resolves.toMatchObject({ id: 'u1' });
  bcrypt.compare.mockResolvedValue(false);
  await expect(authorize(creds(), req())).rejects.toThrow(/Incorrect password/);
});

test('captcha mistakes are not counted', async () => {
  explainCaptchaFailure.mockReturnValue('wrong_answer');
  for (let i = 0; i < 20; i += 1) await expect(authorize(creds(), req())).rejects.toThrow('Captcha wrong');
  explainCaptchaFailure.mockReturnValue(null);
  bcrypt.compare.mockResolvedValue(true);
  await expect(authorize(creds(), req())).resolves.toMatchObject({ id: 'u1' });
});

test('unknown emails count toward the IP limit (spraying many accounts)', async () => {
  for (let i = 0; i < 50; i += 1) {
    await expect(authorize(creds(`nobody${i}@x.edu`), req('198.51.100.9'))).rejects.toThrow(/Account not found/);
  }
  bcrypt.compare.mockResolvedValue(true);
  await expect(authorize(creds(), req('198.51.100.9'))).rejects.toThrow(LOGIN_THROTTLED_MESSAGE);
  // Same account from another network is fine.
  await expect(authorize(creds(), req('203.0.113.99'))).resolves.toMatchObject({ id: 'u1' });
});

test('pending / unverified accounts with the right password are not counted as failures', async () => {
  bcrypt.compare.mockResolvedValue(true);
  const pending = { ...USER, is_active: false, role: 'employer' };
  query.mockImplementation(async (sql) => (/FROM users u/.test(sql) ? { rows: [pending] } : { rows: [] }));
  for (let i = 0; i < 15; i += 1) await expect(authorize(creds(), req())).rejects.toThrow(/pending approval/);
  query.mockImplementation(async (sql) => (/FROM users u/.test(sql) ? { rows: [USER] } : { rows: [] }));
  await expect(authorize(creds(), req())).resolves.toMatchObject({ id: 'u1' });
});
