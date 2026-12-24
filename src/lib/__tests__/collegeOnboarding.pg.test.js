/**
 * College onboarding integration against a real, isolated, local Postgres (design §5, AC-8 … AC-14).
 *
 * Runs only when PH_ISOLATED_TEST_DATABASE_URL points at a localhost database named ph_isolated_test;
 * the schema is dropped and recreated, so any other target is refused. No email leaves the process:
 * every sender is mocked. Run twice: once as-is (pool 20) and once with VERCEL=1 (pool 1), with
 * --runInBand --forceExit (the app pool has no close hook).
 */
const fs = require('fs');
const path = require('path');

const RAW_URL = process.env.PH_ISOLATED_TEST_DATABASE_URL || '';
function isolatedTarget(raw) {
  try {
    const u = new URL(raw);
    return ['127.0.0.1', 'localhost'].includes(u.hostname) && u.pathname === '/ph_isolated_test';
  } catch {
    return false;
  }
}
const ENABLED = isolatedTarget(RAW_URL);
const d = ENABLED ? describe : describe.skip;

if (ENABLED) {
  process.env.DATABASE_URL = RAW_URL;
  process.env.NEXTAUTH_URL = 'http://localhost:3000';
  process.env.COLLEGE_ONBOARDING_API_TOKEN = 'test-token-0123456789abcdef0123456789abcdef';
  process.env.COLLEGE_ONBOARDING_ALLOWED_EMAIL_PATTERN = '^placementhubsupport(\\+[a-z0-9]+)?@gmail\\.com$';
  process.env.SMTP_DAILY_SEND_LIMIT = '30';
}

jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (handlers) => handlers }));
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/simpleCaptcha', () => ({ explainCaptchaFailure: () => null, captchaFailureMessage: () => '' }));
jest.mock('@/lib/registrationNotify', () => ({
  notifyRegistrationSubmitted: jest.fn(async () => {}),
  notifyRegistrationResolved: jest.fn(async () => {}),
  notifyCollegeEnrollmentKey: jest.fn(async () => {}),
}));
jest.mock('@/lib/dataEntryAccess', () => ({
  requireDataEntrySession: jest.fn(),
  resolveDataEntryTenantId: (_session, tenantId) => tenantId,
}));
jest.mock('@/lib/email/sendVerification', () => {
  const actual = jest.requireActual('@/lib/email/sendVerification');
  const ok = jest.fn(async () => ({ sent: true }));
  return {
    ...actual,
    sendVerification: ok,
    sendSignupVerificationEmail: ok,
    sendCollegeSetupEmail: jest.fn(),
  };
});

const { NextRequest } = require('next/server');
const bcrypt = require('bcryptjs');
const { getServerSession } = require('next-auth/next');
const { requireDataEntrySession } = require('@/lib/dataEntryAccess');
const sendVerificationModule = require('@/lib/email/sendVerification');

const TOKEN = 'test-token-0123456789abcdef0123456789abcdef';
const BASE = 'http://localhost:3000';
const PASSWORD = 'Str0ng!Passw0rd';

let db;
let onboarding;
let integration;
let complete;
let register;
let collegesRoute;
let pending;
let adminUser;
let dataEntry;
let verifyEmail;
let superAdminId;
let setupMails;
let mailBehaviour;

function req(url, { method = 'GET', body, auth = TOKEN } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (auth) headers.authorization = `Bearer ${auth}`;
  return new NextRequest(`${BASE}${url}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
}

async function json(res) {
  return { status: res.status, body: await res.json() };
}

const create = (email, collegeName, extra = {}) =>
  integration.POST(req('/api/integrations/college-onboarding/registrations', {
    method: 'POST',
    body: { action: 'create', email, collegeName, ...extra },
  }));
const sendSetup = (email) =>
  integration.POST(req('/api/integrations/college-onboarding/registrations', {
    method: 'POST',
    body: { action: 'send_setup_email', email },
  }));
const getState = (email, collegeName) =>
  integration.GET(req(`/api/integrations/college-onboarding/registrations?email=${encodeURIComponent(email)}${collegeName ? `&collegeName=${encodeURIComponent(collegeName)}` : ''}`));
const publicRegister = (email, collegeFullName) =>
  register.POST(req('/api/auth/register', {
    method: 'POST',
    auth: null,
    body: { role: 'college_admin', email, firstName: 'Asha', lastName: 'Rao', password: PASSWORD, collegeFullName, captchaToken: 'x', captchaAnswer: 'y' },
  }));
const superAdminCreate = (adminEmail, collegeName) =>
  collegesRoute.POST(req('/api/admin/colleges', {
    method: 'POST',
    auth: null,
    body: { collegeName, city: 'Pune', state: 'MH', adminFirstName: 'Ravi', adminEmail, adminPassword: PASSWORD },
  }));

async function userRow(email) {
  const r = await db.query(`SELECT * FROM users WHERE email = $1`, [email]);
  return r.rows[0];
}
async function count(sql, params) {
  const r = await db.query(sql, params);
  return Number(r.rows[0].n);
}
function tokenFromLastMail() {
  const call = setupMails[setupMails.length - 1];
  return call.token;
}

d('college onboarding on isolated Postgres', () => {
  beforeAll(async () => {
    db = require('@/lib/db');
    await db.query('DROP SCHEMA IF EXISTS public CASCADE');
    await db.query('CREATE SCHEMA public');
    await db.query(fs.readFileSync(path.join(__dirname, 'fixtures', 'collegeOnboarding.schema.sql'), 'utf8'));
    const sa = await db.query(
      `INSERT INTO users (email, password_hash, role, first_name, is_active, is_verified)
       VALUES ('superadmin@placementhub.test', 'x', 'super_admin', 'Super', true, true) RETURNING id`,
    );
    superAdminId = sa.rows[0].id;

    onboarding = require('@/lib/collegeOnboarding');
    integration = require('@/app/api/integrations/college-onboarding/registrations/route');
    complete = require('@/app/api/registration/complete/route');
    register = require('@/app/api/auth/register/route');
    collegesRoute = require('@/app/api/admin/colleges/route');
    pending = require('@/app/api/admin/pending-registrations/route');
    adminUser = require('@/app/api/admin/users/[id]/route');
    dataEntry = require('@/app/api/data-entry/users/route');
    verifyEmail = require('@/app/api/auth/verify-email/route');
  });

  beforeEach(() => {
    setupMails = [];
    mailBehaviour = async () => ({ sent: true });
    sendVerificationModule.sendCollegeSetupEmail.mockImplementation(async (opts) => {
      setupMails.push(opts);
      return mailBehaviour(opts);
    });
    getServerSession.mockResolvedValue({ user: { id: superAdminId, role: 'super_admin' } });
    requireDataEntrySession.mockResolvedValue({ ok: true, session: { user: { id: superAdminId, role: 'super_admin' } } });
    if (!process.env.PH_TEST_VERBOSE) {
      jest.spyOn(console, 'error').mockImplementation(() => {});
      jest.spyOn(console, 'log').mockImplementation(() => {});
    }
  });
  afterEach(() => jest.restoreAllMocks());

  test('create: setup-pending account, durable automation marker, one setup email with the completion link', async () => {
    const email = 'placementhubsupport+bz1@gmail.com';
    const res = await json(await create(email, 'BZ Test College One', { contactName: 'Asha Rao', phone: '+91 98765 43210' }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ created: true, state: 'setup_pending', setupEmail: { status: 'sent' } });
    expect(setupMails).toHaveLength(1);
    expect(setupMails[0].to).toBe(email);
    expect(setupMails[0].context).toMatch(/^college_onboarding_setup:[0-9a-f]{12}$/);

    const u = await userRow(email);
    expect(u.password_hash).toBe(onboarding.SETUP_PENDING_HASH);
    expect(u).toMatchObject({ is_active: false, is_verified: false, email_verified_at: null, first_name: 'Asha', last_name: 'Rao', phone: '+919876543210' });
    expect(await bcrypt.compare('anything', u.password_hash)).toBe(false);
    expect(await count(`SELECT COUNT(*) n FROM audit_logs WHERE action = 'INITIATE_COLLEGE_REGISTRATION' AND entity_id = $1`, [u.id])).toBe(1);
    expect(await count(`SELECT COUNT(*) n FROM tenants WHERE name = 'BZ Test College One' AND is_active = false`)).toBe(1);

    const state = await json(await getState(email));
    expect(state.body).toMatchObject({ state: 'setup_pending', setupPending: true, createdByAutomation: true, collegeName: 'BZ Test College One' });
    expect(state.body.setupEmail).toMatchObject({ status: 'sent', linkExpired: false });
    expect(new Date(state.body.setupEmail.linkExpiresAt).getTime() - Date.now()).toBeGreaterThan(6.9 * 86400e3);
    expect(JSON.stringify(state.body)).not.toMatch(/password|token/i);
  });

  test('create is idempotent and send_setup_email never resends a sent link', async () => {
    const email = 'placementhubsupport+bz1@gmail.com';
    const again = await json(await create(email, 'BZ Test College One'));
    expect(again).toEqual({ status: 200, body: { created: false, state: 'setup_pending' } });
    const resend = await json(await sendSetup(email));
    expect(resend.body).toMatchObject({ sent: false, reason: 'already_sent' });
    expect(setupMails).toHaveLength(0);
  });

  test('validation, allowlist and conflicts', async () => {
    expect((await create('placementhubsupport+bz2@gmail.com', '')).status).toBe(400);
    expect((await json(await create('principal@college.edu', 'Real College'))).status).toBe(403);
    expect(await count(`SELECT COUNT(*) n FROM users WHERE email = 'principal@college.edu'`)).toBe(0);
    const nameTaken = await json(await create('placementhubsupport+bz2@gmail.com', 'bz  test college ONE'));
    expect(nameTaken).toEqual({ status: 409, body: { conflict: 'college_name_in_use' } });
    const wrongCollege = await json(await create('placementhubsupport+bz1@gmail.com', 'Another College'));
    expect(wrongCollege).toEqual({ status: 409, body: { conflict: 'email_in_use_other' } });
    const dry = await json(await create('placementhubsupport+bz9@gmail.com', 'Dry Run College', { dryRun: true }));
    expect(dry.body).toMatchObject({ dryRun: true, wouldCreate: true });
    expect(await count(`SELECT COUNT(*) n FROM users WHERE email = 'placementhubsupport+bz9@gmail.com'`)).toBe(0);
  });

  test('mail capacity at or below the reserve: create refused with 429 and nothing written', async () => {
    await db.query(`INSERT INTO mail_delivery_logs (status) SELECT 'sent' FROM generate_series(1, 20)`);
    try {
      const res = await json(await create('placementhubsupport+bz3@gmail.com', 'Capacity College'));
      expect(res.status).toBe(429);
      expect(res.body.error).toBe('mail_capacity_low');
      expect(await count(`SELECT COUNT(*) n FROM users WHERE email = 'placementhubsupport+bz3@gmail.com'`)).toBe(0);
      expect(await count(`SELECT COUNT(*) n FROM tenants WHERE name = 'Capacity College'`)).toBe(0);
    } finally {
      await db.query(`DELETE FROM mail_delivery_logs`);
    }
  });

  test('skipped setup email: account stays, one resend later; concurrent resends send once', async () => {
    const email = 'placementhubsupport+bz4@gmail.com';
    mailBehaviour = async () => ({ skipped: true, reason: 'daily_limit_reached' });
    const res = await json(await create(email, 'Skipped Mail College'));
    expect(res.body.setupEmail.status).toBe('skipped');
    expect((await json(await getState(email))).body.setupEmail.status).toBe('skipped');

    setupMails = [];
    mailBehaviour = async () => {
      await new Promise((r) => setTimeout(r, 150));
      return { sent: true };
    };
    const results = await Promise.all([sendSetup(email), sendSetup(email), sendSetup(email)].map((p) => p.then(json)));
    expect(setupMails).toHaveLength(1);
    expect(results.filter((r) => r.body.sent === true)).toHaveLength(1);
    expect(results.filter((r) => r.body.sent === false).map((r) => r.body.reason).sort()).toEqual(
      expect.arrayContaining([expect.stringMatching(/already_sent|in_progress/)]),
    );
    expect((await json(await getState(email))).body.setupEmail.status).toBe('sent');
  });

  test('Super Admin Resend fired together with the integration resend sends once', async () => {
    const email = 'placementhubsupport+bz5@gmail.com';
    mailBehaviour = async () => ({ skipped: true, reason: 'daily_limit_reached' });
    await create(email, 'Race Resend College');
    const u = await userRow(email);
    setupMails = [];
    mailBehaviour = async () => {
      await new Promise((r) => setTimeout(r, 150));
      return { sent: true };
    };
    const adminResend = pending.POST(req('/api/admin/pending-registrations', {
      method: 'POST', auth: null, body: { userId: u.id, action: 'resend_verification' },
    }));
    await Promise.all([adminResend, sendSetup(email)]);
    expect(setupMails).toHaveLength(1);
  });

  test('admin resend within 10 minutes of a sent link is refused', async () => {
    const u = await userRow('placementhubsupport+bz1@gmail.com');
    const res = await json(await pending.POST(req('/api/admin/pending-registrations', {
      method: 'POST', auth: null, body: { userId: u.id, action: 'resend_verification' },
    })));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SETUP_EMAIL_TOO_SOON');
    expect(setupMails).toHaveLength(0);
  });

  test('a send whose outcome was never recorded is reported unknown and not resent automatically', async () => {
    const email = 'placementhubsupport+bz6@gmail.com';
    mailBehaviour = async () => ({ skipped: true, reason: 'daily_limit_reached' });
    await create(email, 'Unknown Outcome College');
    const u = await userRow(email);
    await db.query(
      `INSERT INTO audit_logs (action, entity_type, entity_id, new_values, created_at)
       VALUES ('SEND_COLLEGE_SETUP_EMAIL', 'users', $1, $2::jsonb, NOW() - interval '30 minutes')`,
      [u.id, JSON.stringify({ linkId: onboarding.linkId(u.email_verification_token), status: 'sending', caller: 'integration' })],
    );
    await db.query(`UPDATE audit_logs SET created_at = NOW() - interval '40 minutes' WHERE entity_id = $1 AND new_values->>'status' = 'skipped'`, [u.id]);
    setupMails = [];
    expect((await json(await getState(email))).body.setupEmail.status).toBe('unknown');
    const res = await json(await sendSetup(email));
    expect(res).toEqual({ status: 409, body: { conflict: 'outcome_unknown', linkId: onboarding.linkId(u.email_verification_token) } });
    expect(setupMails).toHaveLength(0);
  });

  test('sealing: verify link redirects to completion; approve, approve without verification and activation are refused', async () => {
    const email = 'placementhubsupport+bz1@gmail.com';
    const u = await userRow(email);

    const verify = await verifyEmail.GET(new NextRequest(`${BASE}/api/auth/verify-email?token=${u.email_verification_token}`));
    expect(verify.status).toBe(302);
    expect(verify.headers.get('location')).toBe(`${BASE}/register/complete?token=${u.email_verification_token}`);

    for (const action of ['approve', 'approve_without_verification']) {
      const res = await json(await pending.POST(req('/api/admin/pending-registrations', { method: 'POST', auth: null, body: { userId: u.id, action } })));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SETUP_PENDING');
    }
    const patch = await adminUser.PATCH(
      req(`/api/admin/users/${u.id}`, { method: 'PATCH', auth: null, body: { firstName: 'Asha', role: 'college_admin', active: true } }),
      { params: Promise.resolve({ id: u.id }) },
    );
    expect(patch.status).toBe(409);
    const put = await dataEntry.PUT(req('/api/data-entry/users', {
      method: 'PUT', auth: null, body: { id: u.id, tenantId: u.tenant_id, firstName: 'Asha', role: 'college_admin', isVerified: true, isActive: true },
    }));
    expect(put.status).toBe(409);

    const after = await userRow(email);
    expect(after).toMatchObject({ is_active: false, is_verified: false, email_verified_at: null, password_hash: onboarding.SETUP_PENDING_HASH });
  });

  test('completion: prefill, one of two simultaneous submissions wins, then an ordinary pending registration', async () => {
    const email = 'placementhubsupport+bz1@gmail.com';
    const u = await userRow(email);
    const token = u.email_verification_token;

    const prefill = await json(await complete.GET(new NextRequest(`${BASE}/api/registration/complete?token=${token}`)));
    expect(prefill.body).toEqual({ email, collegeName: 'BZ Test College One', contactName: 'Asha Rao', phone: '+919876543210', firstName: 'Asha', lastName: 'Rao', city: '', state: '' });

    const bad = await json(await complete.POST(req('/api/registration/complete', { method: 'POST', auth: null, body: { token, firstName: 'Asha', password: 'weak' } })));
    expect(bad.status).toBe(400);

    const submit = (pw) => complete.POST(req('/api/registration/complete', {
      method: 'POST', auth: null, body: { token, contactName: 'Asha Rao', city: 'Pune', state: 'Maharashtra', password: pw },
    })).then(json);
    const [a, b] = await Promise.all([submit(PASSWORD), submit(`${PASSWORD}2`)]);
    expect([a.status, b.status].sort()).toEqual([200, 400]);

    const done = await userRow(email);
    expect(done.email_verified_at).not.toBeNull();
    expect(done).toMatchObject({ is_verified: true, is_active: false, email_verification_token: null });
    const winner = a.status === 200 ? PASSWORD : `${PASSWORD}2`;
    expect(await bcrypt.compare(winner, done.password_hash)).toBe(true);
    expect(done).toMatchObject({ first_name: 'Asha', last_name: 'Rao', phone: '+919876543210' });
    expect(await count(`SELECT COUNT(*) n FROM tenants WHERE id = $1 AND COALESCE(city, '') = '' AND COALESCE(state, '') = ''`, [done.tenant_id])).toBe(1);

    const reuse = await submit(PASSWORD);
    expect(reuse.status).toBe(400);

    const state = (await json(await getState(email))).body;
    expect(state).toMatchObject({ state: 'pending_approval', setupPending: false, createdByAutomation: true, emailVerified: true, setupEmail: null });

    const approve = await pending.POST(req('/api/admin/pending-registrations', { method: 'POST', auth: null, body: { userId: done.id, action: 'approve' } }));
    expect(approve.status).toBe(200);
    expect((await json(await getState(email))).body.state).toBe('active');
    const active = await userRow(email);
    expect(active.is_active).toBe(true);
    expect(await bcrypt.compare(winner, active.password_hash)).toBe(true);
  });

  test('generic contact and a 10-digit phone: name stays blank, phone is kept, completion needs only a password', async () => {
    const email = 'placementhubsupport+bzgeneric@gmail.com';
    const res = await json(await create(email, 'BZ Generic Contact College', { contactName: 'Office / TPO', phone: '9876543210' }));
    expect(res.status).toBe(201);
    const pendingUser = await userRow(email);
    expect(pendingUser).toMatchObject({ first_name: '', last_name: '', phone: '+919876543210' });

    const prefill = await json(await complete.GET(new NextRequest(`${BASE}/api/registration/complete?token=${pendingUser.email_verification_token}`)));
    expect(prefill.body).toMatchObject({ collegeName: 'BZ Generic Contact College', contactName: '', phone: '+919876543210', email });

    const blank = await json(await complete.POST(req('/api/registration/complete', {
      method: 'POST', auth: null, body: { token: pendingUser.email_verification_token, contactName: '', password: PASSWORD, confirmPassword: PASSWORD },
    })));
    expect(blank.status).toBe(200);
    const done = await userRow(email);
    expect(done).toMatchObject({ first_name: '', last_name: '', phone: '+919876543210', is_verified: true, is_active: false });
    expect(await count(`SELECT COUNT(*) n FROM tenants WHERE id = $1 AND COALESCE(city, '') = '' AND COALESCE(state, '') = ''`, [done.tenant_id])).toBe(1);
  });

  test('blank completion does not erase a contact name already stored from the sheet', async () => {
    const email = 'placementhubsupport+bzkeep@gmail.com';
    await json(await create(email, 'BZ Keep Name College', { contactName: 'Meera Shah', phone: '+91 98765 43211' }));
    const u = await userRow(email);
    const res = await json(await complete.POST(req('/api/registration/complete', {
      method: 'POST', auth: null, body: { token: u.email_verification_token, contactName: '', password: PASSWORD },
    })));
    expect(res.status).toBe(200);
    expect(await userRow(email)).toMatchObject({ first_name: 'Meera', last_name: 'Shah', phone: '+919876543211' });
  });

  test('expired link: completion and integration resend refused; Super Admin resend replaces only the expired link', async () => {
    const email = 'placementhubsupport+bz4@gmail.com';
    await db.query(`UPDATE users SET email_verification_expires_at = NOW() - interval '1 minute' WHERE email = $1`, [email]);
    await db.query(`UPDATE audit_logs SET created_at = NOW() - interval '1 hour' WHERE action = 'SEND_COLLEGE_SETUP_EMAIL'`);
    const old = await userRow(email);

    const late = await json(await complete.POST(req('/api/registration/complete', {
      method: 'POST', auth: null, body: { token: old.email_verification_token, firstName: 'Late', password: PASSWORD },
    })));
    expect(late.status).toBe(400);
    expect((await json(await getState(email))).body.setupEmail.linkExpired).toBe(true);
    expect((await json(await sendSetup(email)))).toEqual({ status: 409, body: { conflict: 'link_expired' } });

    const res = await pending.POST(req('/api/admin/pending-registrations', { method: 'POST', auth: null, body: { userId: old.id, action: 'resend_verification' } }));
    expect(res.status).toBe(200);
    expect(setupMails).toHaveLength(1);
    const fresh = await userRow(email);
    expect(fresh.email_verification_token).not.toBe(old.email_verification_token);
    expect(tokenFromLastMail()).toBe(fresh.email_verification_token);
    const oldLink = await json(await complete.GET(new NextRequest(`${BASE}/api/registration/complete?token=${old.email_verification_token}`)));
    expect(oldLink.status).toBe(400);
    const newLink = await json(await complete.GET(new NextRequest(`${BASE}/api/registration/complete?token=${fresh.email_verification_token}`)));
    expect(newLink.status).toBe(200);
  });

  test('an ordinary account cannot use the completion step; its GET reports verification-link expiry', async () => {
    const email = 'placementhubsupport+ordinary@gmail.com';
    const reg = await publicRegister(email, 'Ordinary Self Registered College');
    expect(reg.status).toBe(201);
    const u = await userRow(email);
    expect(u.password_hash).not.toBe(onboarding.SETUP_PENDING_HASH);

    const res = await json(await complete.POST(req('/api/registration/complete', {
      method: 'POST', auth: null, body: { token: u.email_verification_token, firstName: 'Hacker', password: PASSWORD },
    })));
    expect(res.status).toBe(400);
    expect((await userRow(email)).password_hash).toBe(u.password_hash);

    const state = (await json(await getState(email))).body;
    expect(state).toMatchObject({ state: 'pending_verification', createdByAutomation: false, setupPending: false, verificationLinkExpired: false });
    expect(new Date(state.verificationLinkExpiresAt).getTime()).toBeGreaterThan(Date.now() + 47 * 3600e3);
    expect((await json(await sendSetup(email)))).toEqual({ status: 409, body: { conflict: 'not_setup_pending' } });

    // The standard verify link still works for ordinary accounts.
    const verify = await verifyEmail.GET(new NextRequest(`${BASE}/api/auth/verify-email?token=${u.email_verification_token}`));
    expect(verify.headers.get('location')).toBe(`${BASE}/login?verify=success-pending-platform`);
    expect((await json(await getState(email))).body.state).toBe('pending_approval');
  });

  test('concurrent creation across paths: one account per email, one tenant per college name', async () => {
    const email = 'placementhubsupport+race1@gmail.com';
    const sameEmail = await Promise.all([
      create(email, 'Race College A'),
      publicRegister(email, 'Race College A'),
      superAdminCreate(email, 'Race College A'),
    ]);
    // Losing integration call answers 200 { created: false } (same college) or 409; others 409.
    const [integrationRes, registerRes, adminRes] = sameEmail;
    expect([registerRes.status, adminRes.status, integrationRes.status].filter((s) => s === 201)).toHaveLength(1);
    expect([200, 201, 409]).toContain(integrationRes.status);
    expect([201, 409]).toContain(registerRes.status);
    expect([201, 409]).toContain(adminRes.status);
    expect(await count(`SELECT COUNT(*) n FROM users WHERE email = $1`, [email])).toBe(1);
    expect(await count(`SELECT COUNT(*) n FROM tenants WHERE LOWER(name) = 'race college a'`)).toBe(1);

    const sameName = await Promise.all([
      create('placementhubsupport+race2@gmail.com', 'Race College B'),
      publicRegister('placementhubsupport+race3@gmail.com', 'race  college b'),
      superAdminCreate('placementhubsupport+race4@gmail.com', 'RACE COLLEGE B'),
    ]);
    expect(sameName.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await count(`SELECT COUNT(*) n FROM tenants WHERE LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) = 'race college b'`)).toBe(1);
  });

  test('regression: data-entry create still works under the email lock and refuses duplicates', async () => {
    const tenant = (await db.query(`SELECT tenant_id FROM users WHERE email = 'placementhubsupport+bz1@gmail.com'`)).rows[0].tenant_id;
    const body = { tenantId: tenant, email: 'placementhubsupport+student1@gmail.com', firstName: 'Stu', password: 'pw-123456', role: 'student' };
    const [a, b] = await Promise.all([
      dataEntry.POST(req('/api/data-entry/users', { method: 'POST', auth: null, body })),
      dataEntry.POST(req('/api/data-entry/users', { method: 'POST', auth: null, body })),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  test('Pending registrations list flags only setup-pending accounts as "password setup pending"', async () => {
    const res = await json(await pending.GET(req('/api/admin/pending-registrations', { auth: null })));
    expect(res.status).toBe(200);
    const byEmail = Object.fromEntries(res.body.pending.map((r) => [r.email, r]));
    expect(byEmail['placementhubsupport+bz6@gmail.com']).toMatchObject({ setupPending: true, emailVerified: false });
    const dbPending = await db.query(
      `SELECT email, password_hash = $1 AS sp FROM users
       WHERE role IN ('college_admin', 'employer') AND is_active = false
         AND registration_rejected_at IS NULL AND registration_approved_at IS NULL`,
      [onboarding.SETUP_PENDING_HASH],
    );
    expect(res.body.pending).toHaveLength(dbPending.rows.length);
    for (const row of dbPending.rows) expect(byEmail[row.email].setupPending).toBe(row.sp);
    expect(dbPending.rows.some((r) => !r.sp)).toBe(true);
  });

  test('integration GET for other roles and mismatched college reports email_in_use_other only', async () => {
    const student = (await json(await getState('placementhubsupport+student1@gmail.com'))).body;
    expect(student).toEqual({ email: 'placementhubsupport+student1@gmail.com', state: 'email_in_use_other', mailCapacity: expect.any(Object) });
    const mismatch = (await json(await getState('placementhubsupport+bz1@gmail.com', 'Some Other College'))).body;
    expect(mismatch.state).toBe('email_in_use_other');
    const none = (await json(await getState('placementhubsupport+nobody@gmail.com'))).body;
    expect(none.state).toBe('none');
    expect(none.mailCapacity).toMatchObject({ limit: 30, reserve: 10 });
  });
});
