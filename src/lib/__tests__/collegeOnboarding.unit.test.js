jest.mock('@/lib/db', () => ({ query: jest.fn(), transaction: jest.fn() }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (handlers) => handlers }));
jest.mock('@/lib/email/sendVerification', () => ({ sendCollegeSetupEmail: jest.fn() }));

const bcrypt = require('bcryptjs');
const { NextRequest } = require('next/server');
const { query, transaction } = require('@/lib/db');
const { registrationLockKeys } = require('@/lib/registrationLocks');
const {
  SETUP_PENDING_HASH,
  capacityAllowsSend,
  cleanPhone,
  contactNameParts,
  deriveAccountState,
  isSetupPending,
  linkId,
  sendStatusOf,
} = require('@/lib/collegeOnboarding');

const TOKEN = 'unit-token-0123456789abcdef0123456789abcdef';
const ROUTE = '@/app/api/integrations/college-onboarding/registrations/route';

describe('registration lock keys', () => {
  test('email and college name keys are normalised and always taken in the same order', () => {
    expect(registrationLockKeys({ email: ' Principal@College.EDU ', collegeName: '  ABC   College ' })).toEqual([
      'reg-college:abc college',
      'reg-email:principal@college.edu',
    ]);
    expect(registrationLockKeys({ email: 'a@b.co' })).toEqual(['reg-email:a@b.co']);
    expect(registrationLockKeys({})).toEqual([]);
  });
});

describe('setup-pending helpers', () => {
  test('the sentinel can never match a password at sign-in', async () => {
    expect(await bcrypt.compare('', SETUP_PENDING_HASH)).toBe(false);
    expect(await bcrypt.compare(SETUP_PENDING_HASH, SETUP_PENDING_HASH)).toBe(false);
    expect(isSetupPending({ password_hash: SETUP_PENDING_HASH })).toBe(true);
    expect(isSetupPending({ password_hash: '$2a$10$abc' })).toBe(false);
    expect(isSetupPending(null)).toBe(false);
  });

  test('linkId is a short, stable digest and does not contain the token', () => {
    expect(linkId(TOKEN)).toMatch(/^[0-9a-f]{12}$/);
    expect(linkId(TOKEN)).toBe(linkId(TOKEN));
    expect(TOKEN).not.toContain(linkId(TOKEN));
  });

  test('contact names and phones are kept only when valid; nothing is invented', () => {
    expect(contactNameParts('  Asha   Rao Kulkarni ')).toEqual({ firstName: 'Asha', lastName: 'Rao Kulkarni' });
    expect(contactNameParts('Principal')).toEqual({ firstName: '', lastName: '' });
    expect(contactNameParts('Office / TPO')).toEqual({ firstName: '', lastName: '' });
    expect(contactNameParts('Head SCIE')).toEqual({ firstName: '', lastName: '' });
    expect(contactNameParts('')).toEqual({ firstName: '', lastName: '' });
    expect(contactNameParts('info@college.edu')).toEqual({ firstName: '', lastName: '' });
    expect(cleanPhone('+91 98765-43210')).toBe('+919876543210');
    expect(cleanPhone('9876543210')).toBe('+919876543210');
    expect(cleanPhone('919876543210')).toBe('+919876543210');
    expect(cleanPhone('12345')).toBe('');
    expect(cleanPhone('call me')).toBe('');
    expect(cleanPhone(undefined)).toBe('');
  });

  test('send status: stale claims are unknown, fresh claims in progress', () => {
    expect(sendStatusOf(null)).toBe('none');
    expect(sendStatusOf({ status: 'sending', stale: false })).toBe('sending');
    expect(sendStatusOf({ status: 'sending', stale: true })).toBe('unknown');
    expect(sendStatusOf({ status: 'sent' })).toBe('sent');
    expect(sendStatusOf({ status: 'skipped' })).toBe('skipped');
  });

  test('capacity keeps the reserve free', () => {
    expect(capacityAllowsSend({ limit: 30, remaining: 11, reserve: 10 })).toBe(true);
    expect(capacityAllowsSend({ limit: 30, remaining: 10, reserve: 10 })).toBe(false);
    expect(capacityAllowsSend({ limit: null, remaining: null, reserve: 10 })).toBe(true);
    expect(capacityAllowsSend(null)).toBe(false);
  });
});

describe('deriveAccountState', () => {
  const base = {
    role: 'college_admin',
    tenant_name: 'ABC College',
    password_hash: '$2a$10$x',
    is_active: false,
    email_verified_at: null,
    registration_approved_at: null,
    registration_rejected_at: null,
  };
  test.each([
    ['none', null, {}],
    ['email_in_use_other', { ...base, role: 'student' }, {}],
    ['email_in_use_other', base, { collegeName: 'XYZ College' }],
    ['setup_pending', { ...base, password_hash: SETUP_PENDING_HASH }, { collegeName: 'abc  college' }],
    ['rejected', { ...base, registration_rejected_at: new Date() }, {}],
    ['active', { ...base, is_active: true }, {}],
    ['deactivated', { ...base, registration_approved_at: new Date() }, {}],
    ['pending_verification', base, {}],
    ['pending_approval', { ...base, email_verified_at: new Date() }, {}],
  ])('%s', (expected, row, opts) => {
    expect(deriveAccountState(row, opts)).toBe(expected);
  });
});

describe('integration route access control', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    jest.resetModules();
    query.mockReset();
    transaction.mockReset();
  });

  function load() {
    let mod;
    jest.isolateModules(() => {
      mod = require(ROUTE);
    });
    return mod;
  }
  const post = (body, auth = TOKEN) =>
    new NextRequest('http://localhost/api/integrations/college-onboarding/registrations', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
      body: JSON.stringify(body),
    });

  test('disabled unless a token of at least 32 characters is configured', async () => {
    delete process.env.COLLEGE_ONBOARDING_API_TOKEN;
    expect((await load().POST(post({ action: 'create' }))).status).toBe(503);
    process.env.COLLEGE_ONBOARDING_API_TOKEN = 'short';
    expect((await load().POST(post({ action: 'create' }, 'short'))).status).toBe(503);
    expect(query).not.toHaveBeenCalled();
  });

  test('wrong or missing bearer token is 401 and touches nothing', async () => {
    process.env.COLLEGE_ONBOARDING_API_TOKEN = TOKEN;
    const route = load();
    expect((await route.POST(post({ action: 'create' }, 'wrong-token'))).status).toBe(401);
    expect((await route.POST(post({ action: 'create' }, null))).status).toBe(401);
    expect(query).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  test('validation order and the test-deployment email allowlist (invalid pattern fails closed)', async () => {
    process.env.COLLEGE_ONBOARDING_API_TOKEN = TOKEN;
    process.env.COLLEGE_ONBOARDING_ALLOWED_EMAIL_PATTERN = '^placementhubsupport(\\+[a-z0-9]+)?@gmail\\.com$';
    let route = load();
    const status = async (body) => (await route.POST(post(body))).status;
    expect(await status({ action: 'delete', email: 'placementhubsupport@gmail.com' })).toBe(400);
    expect(await status({ action: 'create', email: 'not-an-email' })).toBe(400);
    expect(await status({ action: 'create', email: 'principal@college.edu', collegeName: 'X' })).toBe(403);
    expect(await status({ action: 'send_setup_email', email: 'principal@college.edu' })).toBe(403);

    process.env.COLLEGE_ONBOARDING_ALLOWED_EMAIL_PATTERN = '([';
    route = load();
    expect((await route.POST(post({ action: 'create', email: 'placementhubsupport@gmail.com', collegeName: 'X' }))).status).toBe(403);
    expect(transaction).not.toHaveBeenCalled();
  });
});

describe('error logs never store setup tokens', () => {
  const { redactUrlForLog, logApiResponseIfFailure, buildPlatformErrorResponse } = jest.requireActual('@/lib/platformErrorLog');
  const { NextResponse } = require('next/server');

  function loggedDetails() {
    const insert = query.mock.calls.find(([sql]) => /INSERT INTO platform_error_logs/.test(sql));
    expect(insert).toBeDefined();
    return insert[1][9];
  }

  beforeEach(() => query.mockReset().mockResolvedValue({ rows: [{ id: '00000000-0000-0000-0000-000000000001' }] }));

  test('redactUrlForLog', () => {
    expect(redactUrlForLog(`?token=${TOKEN}`)).toBe('?token=[redacted]');
    expect(redactUrlForLog(`/register/complete?token=${TOKEN}&x=1#frag`)).toBe('/register/complete?token=[redacted]&x=1');
    expect(redactUrlForLog(`https://h/api/auth/verify-email?Token=${TOKEN}`)).toBe('https://h/api/auth/verify-email?Token=[redacted]');
    expect(redactUrlForLog('?email=a%40b.co&resetToken=abc&password=x')).toBe('?email=a%40b.co&resetToken=[redacted]&password=[redacted]');
    expect(redactUrlForLog('/api/x')).toBe('/api/x');
    expect(redactUrlForLog(null)).toBeNull();
    expect(redactUrlForLog('')).toBeNull();
  });

  test('a refused setup link (4xx response) is logged without its token', async () => {
    const request = new NextRequest(`http://localhost/api/registration/complete?token=${TOKEN}`);
    await logApiResponseIfFailure(request, NextResponse.json({ error: 'invalid' }, { status: 400 }), { context: 'api_registration_complete' });
    const details = loggedDetails();
    expect(details).not.toContain(TOKEN);
    expect(JSON.parse(details).requestQuery).toBe('?token=[redacted]');
  });

  test('a thrown error on a token URL is logged without its token', async () => {
    const request = new NextRequest(`http://localhost/api/auth/verify-email?token=${TOKEN}`);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await buildPlatformErrorResponse(new Error('boom'), { context: 'api_auth_verify_email', request, requestBody: { token: TOKEN } });
    const details = loggedDetails();
    expect(details).not.toContain(TOKEN);
    expect(JSON.parse(details)).toMatchObject({ requestQuery: '?token=[redacted]', requestBody: { token: '[redacted]' } });
  });
});

describe('completion route', () => {
  test('rejects weak passwords and invalid links with the same generic link message', async () => {
    const { POST, GET } = require('@/app/api/registration/complete/route');
    const req = (body) => new NextRequest('http://localhost/api/registration/complete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const weak = await POST(req({ token: TOKEN, firstName: 'Asha', password: 'weak' }));
    expect(weak.status).toBe(400);
    const mismatch = await POST(req({ token: TOKEN, firstName: 'Asha', password: 'Str0ng!Passw0rd', confirmPassword: 'other' }));
    expect(mismatch.status).toBe(400);
    expect(transaction).not.toHaveBeenCalled();

    const short = await GET(new NextRequest('http://localhost/api/registration/complete?token=abc'));
    expect(short.status).toBe(400);
    const shortPost = await POST(req({ token: 'abc', firstName: 'Asha', password: 'Str0ng!Passw0rd' }));
    expect(shortPost.status).toBe(400);
    expect((await short.json()).error).toBe((await shortPost.json()).error);
  });

  test('a designation is not accepted as a contact name', async () => {
    const { POST } = require('@/app/api/registration/complete/route');
    const res = await POST(new NextRequest('http://localhost/api/registration/complete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        token: TOKEN,
        contactName: 'Office / TPO',
        password: 'Str0ng!Passw0rd',
        confirmPassword: 'Str0ng!Passw0rd',
      }),
    }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/contact name/i);
  });
});
