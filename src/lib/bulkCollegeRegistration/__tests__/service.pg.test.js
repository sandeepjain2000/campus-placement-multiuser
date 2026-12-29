/**
 * Bulk college registration through its route handlers on an isolated local Postgres.
 * Runs only with PH_ISOLATED_TEST_DATABASE_URL (localhost, database ph_isolated_test), --runInBand --forceExit.
 */
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const RAW_URL = process.env.PH_ISOLATED_TEST_DATABASE_URL || '';
let ENABLED = false;
try { const u = new URL(RAW_URL); ENABLED = ['127.0.0.1', 'localhost'].includes(u.hostname) && u.pathname === '/ph_isolated_test'; } catch { /* off */ }
const d = ENABLED ? describe : describe.skip;
if (ENABLED) {
  process.env.DATABASE_URL = RAW_URL;
  process.env.NEXTAUTH_URL = 'http://localhost:3000';
  process.env.SMTP_DAILY_SEND_LIMIT = '30';
}

jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/simpleCaptcha', () => ({ explainCaptchaFailure: () => null, captchaFailureMessage: () => '' }));
jest.mock('@/lib/registrationNotify', () => ({ notifyRegistrationSubmitted: jest.fn(async () => {}), notifyRegistrationResolved: jest.fn(async () => {}), notifyCollegeEnrollmentKey: jest.fn(async () => {}) }));
jest.mock('@/lib/mailer', () => ({ sendMail: jest.fn(), sendPasswordResetEmail: jest.fn(async () => ({ sent: true })) }));
jest.mock('@/lib/email/sendVerification', () => ({ ...jest.requireActual('@/lib/email/sendVerification'), sendVerification: jest.fn() }));

const { NextRequest } = require('next/server');
const bcrypt = require('bcryptjs');
const { getServerSession } = require('next-auth/next');
const { sendVerification } = require('@/lib/email/sendVerification');
const notify = require('@/lib/registrationNotify');

const BASE = 'http://localhost:3000';
const root = path.join(__dirname, '../../../..');
let db, h, adminId, mails, behaviour, logs, seen, seq = 0;

const pw = (i) => `Leak!Canary${i}x`;
const line = (i, o = {}) => [o.c ?? `Bulk College ${i}`, o.p ?? 'Asha Rao', o.e ?? `b${i}@example.test`, o.ph ?? '', o.s ?? 'Interested', o.pw ?? pw(i)].join(',');
const csv = (...lines) => ['College Name,Contact Person / TPO,Email ID,Phone Number,Status,Password', ...lines].join('\n');

async function call(name, { id, form, query = '', headers = {} } = {}) {
  let init = { method: 'GET', headers };
  if (form) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(form)) {
      if (k === 'file') fd.append('file', new Blob([v], { type: 'text/csv' }), 'list.csv');
      else fd.append(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
    init = { method: 'POST', body: fd, headers };
  }
  const res = await h[name](new NextRequest(`${BASE}/api/x${query}`, init), { params: Promise.resolve(id ? { id } : {}) });
  const text = await res.text();
  seen.push(text);
  let body = text;
  try { body = JSON.parse(text); } catch { /* file */ }
  return { status: res.status, body };
}
async function save(file) {
  const r = await call('createBatch', { form: { file, requestKey: randomUUID() } });
  expect(r.status).toBe(200);
  return { id: r.body.batch.id, ids: Object.values(r.body.recordIds), file };
}
const run = (b, ids = b.ids, extra = {}) => call('process', { id: b.id, form: { file: b.file, recordIds: ids, ...extra } });
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
const user = (i) => one('SELECT * FROM users WHERE email = $1', [`b${i}@example.test`]);
const rec = async (id) => (await call('record', { id })).body;
const post = (mod, body) => require(mod).POST(new NextRequest(`${BASE}/api/y`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const fresh = () => (seq += 1);
async function breakInserts(fn) {
  await db.query(`CREATE OR REPLACE FUNCTION boom() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$ LANGUAGE plpgsql`);
  await db.query(`CREATE TRIGGER boom BEFORE INSERT ON college_settings FOR EACH ROW EXECUTE FUNCTION boom()`);
  try { return await fn(); } finally { await db.query('DROP TRIGGER boom ON college_settings'); }
}

d('bulk college registration on isolated Postgres', () => {
  jest.setTimeout(60000);
  beforeAll(async () => {
    db = require('@/lib/db');
    await db.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public');
    await db.query(fs.readFileSync(path.join(root, 'src/lib/__tests__/fixtures/collegeOnboarding.schema.sql'), 'utf8'));
    await db.query(`CREATE TABLE password_reset_tokens (user_id uuid, token text, expires_at timestamptz)`);
    adminId = (await one(`INSERT INTO users (email, password_hash, role, first_name, is_active) VALUES ('root@example.test','x','super_admin','Root',true) RETURNING id`)).id;
    h = require('../http').handlers;
    seen = []; logs = [];
  });
  beforeEach(() => {
    mails = []; behaviour = async () => ({ sent: true });
    sendVerification.mockImplementation(async (o) => { mails.push(o); return behaviour(o); });
    getServerSession.mockResolvedValue({ user: { id: adminId, role: 'super_admin' } });
    for (const k of ['error', 'log', 'warn']) jest.spyOn(console, k).mockImplementation((...a) => logs.push(a.map(String).join(' ')));
  });
  afterEach(async () => { jest.restoreAllMocks(); await db.query('DELETE FROM mail_delivery_logs'); });

  test('unavailable without the migration; migration is repeatable', async () => {
    expect((await call('batches')).status).toBe(503);
    const sql = fs.readFileSync(path.join(root, 'db/migrations/130_bulk_college_registration.sql'), 'utf8');
    await db.query(sql); await db.query(sql);
    expect((await call('batches')).status).toBe(200);
  });

  test('access is refused for everyone else', async () => {
    for (const [s, code] of [[null, 401], [{ user: { id: adminId, role: 'college_admin' } }, 401], [{ user: { id: adminId, role: 'super_admin', impersonatorId: 'z' } }, 403]]) {
      getServerSession.mockResolvedValue(s);
      for (const name of Object.keys(h)) expect((await call(name, { id: randomUUID() })).status).toBe(code);
    }
    getServerSession.mockResolvedValue({ user: { id: adminId, role: 'super_admin' } });
    expect((await call('preview', { form: { file: csv(line(1)) }, headers: { origin: 'https://evil.test' } })).status).toBe(403);
  });

  test('creates the same account as public registration, with one email', async () => {
    const i = fresh();
    const file = csv(line(i, { ph: '9876543210' }), line(900, { s: 'No' }));
    const pre = await call('preview', { form: { file } });
    expect(pre.body.counts).toMatchObject({ total: 2, interested: 1, excluded: 1 });
    const key = randomUUID();
    const a = await call('createBatch', { form: { file, requestKey: key } });
    expect((await call('createBatch', { form: { file, requestKey: key } })).body.batch.id).toBe(a.body.batch.id);
    const b = { id: a.body.batch.id, ids: [a.body.recordIds[2]], file };
    expect((await run(b)).body.results[0]).toMatchObject({ outcome: 'initiated', emailStatus: 'sent' });
    expect(mails).toHaveLength(1);
    expect(notify.notifyRegistrationSubmitted).not.toHaveBeenCalled();

    await post('@/app/api/auth/register/route', { role: 'college_admin', email: 'pub@example.test', firstName: 'Asha', lastName: 'Rao', phone: '+919876543210', password: pw(0), collegeFullName: 'Public College' });
    expect(notify.notifyRegistrationSubmitted).toHaveBeenCalledTimes(1);
    const shape = `SELECT u.role, u.first_name, u.last_name, u.phone, u.is_active, u.is_verified, u.email_verified_at, u.registration_approved_at,
      u.communication_email = u.email AS ce, t.city, t.state, t.is_active AS ta, t.type, t.communication_email = t.email AS tce,
      EXISTS(SELECT 1 FROM college_settings s WHERE s.tenant_id=t.id) cs, EXISTS(SELECT 1 FROM shard_binding_pairs s WHERE s.ref_scope_id=t.id) sb
      FROM users u JOIN tenants t ON t.id=u.tenant_id WHERE u.email=$1`;
    expect(await one(shape, [`b${i}@example.test`])).toEqual(await one(shape, ['pub@example.test']));
    const u = await user(i);
    expect(await bcrypt.compare(pw(i), u.password_hash)).toBe(true);
    expect(Math.round((u.email_verification_expires_at - Date.now()) / 3600e3)).toBe(48);

    const again = await call('preview', { form: { file } });
    expect(again.body.previousAt).toBeTruthy();
    expect(again.body.rows[0].category).toBe('already_registered');
    expect((await run(b)).body.results[0].outcome).toBe('skipped');
    const { record, history } = await rec(b.ids[0]);
    expect(record).toMatchObject({ triggerCount: 1, verification: 'pending', actions: ['resend'] });
    expect(history.map((x) => x.phase)).toEqual(['finished', 'created', 'started']);
    expect((await call('records', { query: `?batchId=${b.id}` })).body.total).toBe(2);
  });

  test('limits', async () => {
    const many = csv(...Array.from({ length: 201 }, (_, n) => line(1000 + n)));
    expect((await call('preview', { form: { file: many } })).body.code).toBe('too_many_eligible');
    expect((await run({ id: randomUUID(), file: csv(line(1)) }, Array.from({ length: 11 }, randomUUID))).status).toBe(400);
  });

  test('failed creation can be retried with the password', async () => {
    const i = fresh(); const b = await save(csv(line(i)));
    expect((await breakInserts(() => run(b))).body.results[0].outcome).toBe('failed');
    expect(await user(i)).toBeUndefined();
    expect((await call('retry', { id: b.ids[0], form: { x: '1' } })).status).toBe(400);
    expect((await call('retry', { id: b.ids[0], form: { password: 'weak' } })).status).toBe(400);
    expect((await call('retry', { id: b.ids[0], form: { file: csv(line(i, { c: 'Other' })) } })).status).toBe(400);
    expect((await rec(b.ids[0])).record.triggerCount).toBe(1);
    expect((await call('retry', { id: b.ids[0], form: { password: pw(i) } })).body.outcome).toBe('initiated');
    expect((await rec(b.ids[0])).record.triggerCount).toBe(2);
  });

  test('mail outcomes and resend', async () => {
    const i = fresh(); const b = await save(csv(line(i))); const id = b.ids[0];
    behaviour = async () => ({ skipped: true, reason: 'daily_limit_reached' });
    expect((await run(b)).body.results[0]).toMatchObject({ outcome: 'initiated', emailStatus: 'skipped' });
    const before = await user(i);
    behaviour = async () => { throw Object.assign(new Error('t'), { code: 'ECONNABORTED' }); };
    expect((await call('resend', { id, form: {} })).body.emailStatus).toBe('unknown');
    const after = await user(i);
    expect(after.id).toBe(before.id);
    expect(after.email_verification_token).not.toBe(before.email_verification_token);
    behaviour = async () => { await new Promise((r) => setTimeout(r, 200)); return { sent: true }; };
    mails = [];
    const both = await Promise.all([call('resend', { id, form: {} }), call('resend', { id, form: {} })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(mails).toHaveLength(1);
  });

  test('concurrent registration creates one account', async () => {
    const i = fresh(); const a = await save(csv(line(i))); const b = await save(csv(line(i)));
    behaviour = async () => { await new Promise((r) => setTimeout(r, 100)); return { sent: true }; };
    const out = (await Promise.all([run(a), run(a), run(b)])).map((r) => r.body.results[0].outcome);
    expect(out.filter((o) => o === 'initiated')).toHaveLength(1);
    expect(mails).toHaveLength(1);
  });

  test('capacity stops the run and resume continues only outstanding rows', async () => {
    const [x, y, z] = [fresh(), fresh(), fresh()];
    const b = await save(csv(line(x), line(y), line(z)));
    await db.query(`INSERT INTO mail_delivery_logs (status) SELECT 'sent' FROM generate_series(1,19)`);
    behaviour = async () => { await db.query(`INSERT INTO mail_delivery_logs (status) VALUES ('sent')`); return { sent: true }; };
    const r = (await run(b)).body;
    expect(r).toMatchObject({ stopReason: 'capacity', unprocessed: b.ids.slice(1) });
    expect((await call('resend', { id: b.ids[0], form: {} })).status).toBe(429);
    await db.query('DELETE FROM mail_delivery_logs');
    expect((await call('preview', { form: { file: b.file } })).body.resumable).toEqual({ batchId: b.id, outstanding: 2 });
    const rc = (await call('reconcile', { id: b.id, form: { file: `${b.file}\n${line(800)}` } })).body;
    expect(rc.completed).toBe(1);
    expect(rc.outstanding.map((o) => o.id)).toEqual(b.ids.slice(1));
    expect(rc.unmatched).toHaveLength(1);
    mails = [];
    expect((await run(b, b.ids, { resume: 'true' })).body.results.map((o) => o.outcome)).toEqual(['skipped', 'initiated', 'initiated']);
    expect(mails).toHaveLength(2);
  });

  test('stale claims recover without resending', async () => {
    const [x, y] = [fresh(), fresh()]; const b = await save(csv(line(x), line(y)));
    await run(b, [b.ids[0]]);
    await db.query(`UPDATE college_registration_records SET claim_id=gen_random_uuid(), claim_type='register', claimed_at=NOW()-interval '6 minutes',
      email_status = CASE WHEN id=$1 THEN 'sending' ELSE 'not_sent' END, registration_status = CASE WHEN id=$1 THEN 'initiated' ELSE 'processing' END WHERE batch_id=$2`, [b.ids[0], b.id]);
    expect((await rec(b.ids[0])).record.emailStatus).toBe('unknown');
    expect((await rec(b.ids[1])).record).toMatchObject({ registrationStatus: 'failed', actions: ['retry'] });
    mails = [];
    expect((await run(b, b.ids, { resume: 'true' })).body.results.map((o) => o.outcome)).toEqual(['skipped', 'initiated']);
    expect(mails).toHaveLength(1);
    expect((await one('SELECT email_status FROM college_registration_records WHERE id=$1', [b.ids[0]])).email_status).toBe('unknown');
  });

  test('verify, approve, reset password; initials survive an admin edit', async () => {
    const i = fresh(); const b = await save(csv(line(i, { p: 'Dr. Kumar R' }))); const id = b.ids[0];
    await run(b);
    await require('@/app/api/auth/verify-email/route').GET(new NextRequest(`${BASE}/api/auth/verify-email?token=${mails[0].token}`));
    expect((await rec(id)).record).toMatchObject({ verification: 'verified', verificationNote: 'Awaiting approval', actions: [] });
    expect((await user(i)).is_active).toBe(false);
    expect((await call('resend', { id, form: {} })).status).toBe(409);
    const u = await user(i);
    expect((await post('@/app/api/admin/pending-registrations/route', { userId: u.id, action: 'approve' })).status).toBe(200);
    expect(notify.notifyCollegeEnrollmentKey).toHaveBeenCalled();
    expect((await rec(id)).record.verificationNote).toBe('Approved');
    const edit = await require('@/app/api/admin/users/[id]/route').PATCH(new NextRequest(`${BASE}/x`, { method: 'PATCH', body: JSON.stringify({ phone: '' }) }), { params: Promise.resolve({ id: u.id }) });
    expect(edit.status).toBe(200);
    await post('@/app/api/auth/forgot-password/route', { email: u.email });
    const { token } = await one('SELECT token FROM password_reset_tokens WHERE user_id=$1', [u.id]);
    expect((await post('@/app/api/auth/reset-password/route', { token, newPassword: 'N3w!Password' })).status).toBe(200);
  });

  test('deleted accounts', async () => {
    const i = fresh(); const b = await save(csv(line(i))); const id = b.ids[0];
    await run(b);
    const u = await user(i);
    await db.query('DELETE FROM users WHERE id=$1', [u.id]);
    expect((await rec(id)).record).toMatchObject({ verification: 'deleted', actions: [] });
    const form = { password: pw(i), confirmed: 'true' };
    expect((await call('reregister', { id, form })).body.code).toBe('college_exists');
    await db.query('DELETE FROM tenants WHERE id=$1', [u.tenant_id]);
    const later = await save(b.file);
    expect((await run(later)).body.results[0].outcome).toBe('needs_confirmation');
    expect((await call('reregister', { id, form: { password: pw(i) } })).status).toBe(400);
    expect((await call('reregister', { id, form })).body.outcome).toBe('initiated');
    expect((await call('reregister', { id, form })).status).toBe(409);
  });

  test('search, export and no leaked secrets', async () => {
    expect((await call('records', { query: '?q=College%201%20Asha&status=initiated&emailStatus=sent' })).body.records[0].collegeName).toBe('Bulk College 1');
    expect((await call('export', { query: '?format=csv' })).body).toContain('Bulk College 1');
    const dump = JSON.stringify((await db.query(`SELECT (SELECT json_agg(r) FROM college_registration_records r) r, (SELECT json_agg(b) FROM college_registration_batches b) b, (SELECT json_agg(a) FROM audit_logs a WHERE action LIKE 'BULK%') a`)).rows);
    const all = dump + seen.join('\n') + logs.join('\n');
    expect(all).not.toMatch(/Leak!Canary|\$2[aby]\$/);
    for (const t of (await db.query('SELECT email_verification_token t FROM users WHERE email_verification_token IS NOT NULL')).rows) expect(all).not.toContain(t.t);
    expect((await one(`SELECT count(*)::int n FROM audit_logs WHERE action LIKE 'BULK%' AND (tenant_id IS NOT NULL OR new_values::text LIKE '%example.test%')`)).n).toBe(0);
  });
});
