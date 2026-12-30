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
  afterEach(async () => {
    jest.restoreAllMocks();
    await db.query('DELETE FROM mail_delivery_logs');
    await db.query('DELETE FROM college_registration_mail_holds').catch(() => {});
  });

  test('unavailable without the migration; migration is repeatable', async () => {
    expect((await call('batches')).status).toBe(503);
    const sql = fs.readFileSync(path.join(root, 'db/migrations/130_bulk_college_registration.sql'), 'utf8');
    await db.query(sql); await db.query(sql);
    expect((await call('batches')).status).toBe(503);
    const sql131 = fs.readFileSync(path.join(root, 'db/migrations/131_bulk_college_registration_links.sql'), 'utf8');
    await db.query(sql131); await db.query(sql131);
    expect((await call('batches')).status).toBe(503);
    const sql132 = fs.readFileSync(path.join(root, 'db/migrations/132_bulk_college_mail_holds.sql'), 'utf8');
    await db.query(sql132); await db.query(sql132);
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

  test('the contact column is not validated: odd and blank contacts register', async () => {
    const [a, b, c, e] = [fresh(), fresh(), fresh(), fresh()];
    const file = csv(line(a, { p: 'TPO Cell' }), line(b, { p: 'Principal' }), line(c, { p: '' }), line(e, { p: 'R' }));
    const pre = await call('preview', { form: { file } });
    expect(pre.body.rows.map((r) => r.category)).toEqual(['eligible', 'eligible', 'eligible', 'eligible']);
    const batch = await save(file);
    const out = (await run(batch)).body.results;
    expect(out.map((r) => r.outcome)).toEqual(['initiated', 'initiated', 'initiated', 'initiated']);
    const name = async (i) => { const u = await user(i); return `${u.first_name} ${u.last_name || ''}`.trim(); };
    expect(await name(a)).toBe('TPO Cell');
    expect(await name(b)).toBe('Principal');
    expect(await name(c)).toBe(`Bulk College ${c}`);
    expect(await name(e)).toBe('R');
    expect((await user(c)).is_active).toBeDefined();
    expect(mails).toHaveLength(4);
  });

  test('colleges sharing one password register, resume and retry', async () => {
    const [a, b2, c] = [fresh(), fresh(), fresh()];
    const shared = pw(700);
    const file = csv(...[a, b2, c].map((i) => line(i, { pw: shared })));
    expect((await call('preview', { form: { file } })).body.counts.categories.eligible).toBe(3);
    const b = await save(file);
    expect((await run(b, [b.ids[0]])).body.results[0].outcome).toBe('initiated');
    const rc = (await call('reconcile', { id: b.id, form: { file } })).body;
    expect(rc.outstanding.map((o) => o.id)).toEqual(b.ids.slice(1));
    expect((await run(b, [b.ids[1]], { resume: 'true' })).body.results[0].outcome).toBe('initiated');
    expect((await breakInserts(() => run(b, [b.ids[2]]))).body.results[0].outcome).toBe('failed');
    expect((await call('retry', { id: b.ids[2], form: { file } })).body.outcome).toBe('initiated');
    for (const i of [a, b2, c]) expect(await bcrypt.compare(shared, (await user(i)).password_hash)).toBe(true);
  });

  test('ten colleges sharing one password all register in one run', async () => {
    const shared = pw(700);
    const ten = Array.from({ length: 10 }, (_, n) => 500 + n);
    const file = csv(...ten.map((i) => line(i, { pw: shared })));
    const pre = (await call('preview', { form: { file } })).body;
    expect(pre.counts.categories.eligible).toBe(10);
    expect(pre.counts.categories).not.toHaveProperty('repeated_password');
    const b = await save(file);
    const r = (await run(b)).body;
    expect(r.stopReason).toBeNull();
    expect(r.results.map((o) => o.outcome)).toEqual(ten.map(() => 'initiated'));
    expect(mails).toHaveLength(10);
    const hashes = [];
    for (const i of ten) {
      const u = await user(i);
      expect(u).toMatchObject({ is_active: false, email_verified_at: null });
      expect(await bcrypt.compare(shared, u.password_hash)).toBe(true);
      hashes.push(u.password_hash);
    }
    expect(new Set(hashes).size).toBe(10);
  });

  test('a shared password leaves existing accounts alone and respects the allowance', async () => {
    const shared = pw(700);
    const before = await user(500);
    const file = csv(line(500, { pw: shared }), line(510, { pw: shared, s: 'No' }), ...[511, 512, 513].map((i) => line(i, { pw: shared })));
    const pre = (await call('preview', { form: { file } })).body;
    expect(pre.rows.map((r) => r.category)).toEqual(['already_registered', 'excluded', 'eligible', 'eligible', 'eligible']);
    const b = await save(file);
    expect((await run(b, b.ids.slice(2, 4))).body.results.map((o) => o.outcome)).toEqual(['initiated', 'initiated']);
    await db.query(`INSERT INTO mail_delivery_logs (status) SELECT 'sent' FROM generate_series(1,20)`);
    expect((await run(b, [b.ids[4]], { resume: 'true' })).body).toMatchObject({ stopReason: 'capacity', unprocessed: [b.ids[4]] });
    await db.query('DELETE FROM mail_delivery_logs');
    expect((await run(b, b.ids, { resume: 'true' })).body.results.map((o) => o.outcome)).toEqual(['skipped', 'skipped', 'skipped', 'skipped', 'initiated']);
    expect(await user(500)).toEqual(before);
    expect(await user(510)).toBeUndefined();
  });

  test('rows excluded earlier for a repeated password stay excluded; a new upload can register them', async () => {
    const file = csv(line(520, { pw: pw(700) }), line(521, { pw: pw(700) }));
    const old = await save(file);
    await db.query(`UPDATE college_registration_records SET validation_category='repeated_password', registration_status='excluded',
      validation_message='Same password as row 3. Each college needs its own password.' WHERE batch_id=$1`, [old.id]);
    const stored = async () => (await db.query('SELECT * FROM college_registration_records WHERE batch_id=$1 ORDER BY row_number', [old.id])).rows;
    const before = await stored();
    expect((await rec(old.ids[0])).record).toMatchObject({ category: 'repeated_password', registrationStatus: 'excluded', actions: [] });
    expect((await call('reconcile', { id: old.id, form: { file } })).body).toMatchObject({ skipped: 2, outstanding: [] });
    expect((await run(old, old.ids, { resume: 'true' })).body.results.map((o) => o.outcome)).toEqual(['skipped', 'skipped']);
    expect((await call('retry', { id: old.ids[0], form: { file } })).status).toBe(409);
    const pre = (await call('preview', { form: { file } })).body;
    expect(pre.counts.categories.eligible).toBe(2);
    expect(pre.resumable).toBeNull();
    expect(await user(520)).toBeUndefined();
    expect(mails).toHaveLength(0);
    const again = await save(file);
    expect(again.id).not.toBe(old.id);
    expect((await run(again)).body.results.map((o) => o.outcome)).toEqual(['initiated', 'initiated']);
    expect(await stored()).toEqual(before);
    expect((await call('export', { query: `?format=csv&batchId=${old.id}` })).body).toContain('Repeated password');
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
    const i = fresh(); const a = await save(csv(line(i)));
    behaviour = async () => { await new Promise((r) => setTimeout(r, 100)); return { sent: true }; };
    const out = (await Promise.all([run(a), run(a)])).map((r) => r.body.results[0].outcome);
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
    expect((await call('preview', { form: { file: b.file } })).body.resumable).toMatchObject({ batchId: b.id, outstanding: 2 });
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

  test('page size is validated and returned', async () => {
    const listed = await call('records', { query: '?pageSize=10' });
    expect(listed.body).toMatchObject({ page: 1, pageSize: 10 });
    expect((await call('records', { query: '?pageSize=7' })).body.pageSize).toBe(10);
    expect((await call('records', { query: '?page=99&pageSize=10' })).body.page).toBeGreaterThanOrEqual(1);
  });

  test('identical outstanding upload is refused and a later different file is linked', async () => {
    const i = fresh();
    const file = csv(line(i));
    const first = await save(file);
    expect((await call('createBatch', { form: { file, requestKey: randomUUID() } })).body.code).toBe('resume_required');
    const other = csv(line(i), line(800 + i, { s: 'No' }));
    const second = await call('createBatch', { form: { file: other, requestKey: randomUUID() } });
    expect(second.status).toBe(200);
    const linked = (await call('records', { query: `?batchId=${second.body.batch.id}&status=linked` })).body.records[0];
    expect(linked).toMatchObject({ registrationStatus: 'linked', actions: [] });
    expect((await rec(first.ids[0])).record.registrationStatus).toBe('pending');
  });

  test('reconcile closes pending rows registered elsewhere without sending mail', async () => {
    const i = fresh(); const b = await save(csv(line(i)));
    await post('@/app/api/auth/register/route', { role: 'college_admin', email: `b${i}@example.test`, firstName: 'Asha', lastName: 'Rao', phone: '', password: pw(i), collegeFullName: `Bulk College ${i}` });
    mails = [];
    const rc = (await call('reconcile', { id: b.id, form: { file: b.file } })).body;
    expect(rc.nowRegistered).toBe(1);
    expect((await rec(b.ids[0])).record.registrationStatus).toBe('pending');
    expect((await call('resolve', { id: b.id, form: {} })).body.resolved).toBe(1);
    expect((await rec(b.ids[0])).record).toMatchObject({ registrationStatus: 'already_registered', triggerCount: 0 });
    expect(mails).toHaveLength(0);
    expect((await rec(b.ids[0])).timeline.some((e) => /Reconciled/.test(e.title))).toBe(true);
  });

  test('history joins an earlier registration to a later skipped upload', async () => {
    const i = fresh(); const first = await save(csv(line(i)));
    await run(first);
    const laterFile = csv(line(i), line(810 + i, { s: 'No' }));
    const later = await save(laterFile);
    const skipped = Object.values(later.ids).length ? (await call('records', { query: `?batchId=${later.id}` })).body.records.find((r) => r.rowNumber === 2) : null;
    const hist = await rec(skipped.id);
    expect(hist.timeline.some((e) => e.kind === 'skipped' || /Skipped/.test(e.title))).toBe(true);
    expect(hist.timeline.some((e) => /account created|Registration started|Verification email sent/i.test(e.title))).toBe(true);
  });

  test('verification filter and export stay aligned', async () => {
    const pending = (await call('records', { query: '?verification=pending' })).body;
    expect(pending.records.every((r) => r.verification === 'pending')).toBe(true);
    const csvOut = (await call('export', { query: '?verification=pending&format=csv' })).body;
    if (pending.records[0]) expect(csvOut).toContain(pending.records[0].collegeName);
  });

  test('outstanding counts ignore colleges registered elsewhere until tracking is updated', async () => {
    const a = fresh(); const bIdx = fresh();
    const first = await save(csv(line(a), line(bIdx)));
    await post('@/app/api/auth/register/route', { role: 'college_admin', email: `b${a}@example.test`, firstName: 'Asha', lastName: 'Rao', phone: '', password: pw(a), collegeFullName: `Bulk College ${a}` });
    const listed = (await call('batches')).body;
    const batch = (listed.outstandingBatches || listed.batches).find((x) => x.id === first.id);
    expect(batch).toMatchObject({ outstanding: 1, needsUpdate: 1 });
    const pendingRows = (await call('records', { query: `?batchId=${first.id}&status=pending` })).body.records;
    expect(pendingRows.find((r) => r.email === `b${a}@example.test`).actions).toEqual([]);
    expect((await call('records', { query: `?batchId=${first.id}&status=outstanding` })).body.records).toHaveLength(1);
    expect((await rec(first.ids[0])).record.registrationStatus).toBe('pending');
    expect((await call('resolve', { id: first.id, form: {} })).body.resolved).toBe(1);
    expect((await rec(first.ids[0])).record).toMatchObject({ registrationStatus: 'already_registered', triggerCount: 0 });
  });

  test('a password-only correction keeps the original outstanding batch', async () => {
    const e = fresh(); const wait = fresh(); const f = fresh();
    const original = csv(line(e), line(wait), line(f, { pw: 'weak' }));
    const savedOrig = await save(original);
    expect((await run(savedOrig, [savedOrig.ids[0]])).body.results[0].outcome).toBe('initiated');
    const corrected = csv(line(e), line(wait), line(f));
    const preview = (await call('preview', { form: { file: corrected } })).body;
    expect(preview.counts.categories).toMatchObject({ eligible: 2, already_registered: 1 });
    expect(preview.resumable).toMatchObject({ batchId: savedOrig.id, outstanding: 1 });
    expect((await call('createBatch', { form: { file: corrected, requestKey: randomUUID() } })).body.code).toBe('resume_required');
  });

  test('an email that belongs to a student stays already registered', async () => {
    const g = fresh();
    await db.query(`INSERT INTO users (email, password_hash, role, first_name, is_active) VALUES ($1,'x','student','Stu',true)`, [`b${g}@example.test`]);
    expect((await call('preview', { form: { file: csv(line(g)) } })).body.rows[0]).toMatchObject({
      category: 'already_registered', message: 'This email is already registered to a student.',
    });
  });

  test('history can load events older than the first bounded page', async () => {
    const i = fresh(); const b = await save(csv(line(i))); await run(b); const id = b.ids[0];
    await db.query(
      `INSERT INTO audit_logs (user_id, tenant_id, action, entity_type, entity_id, new_values, created_at)
       SELECT $1::uuid, NULL, 'BULK_COLLEGE_ATTEMPT', 'college_registration_records', $2::uuid,
              jsonb_build_object('type','resend','phase','finished','outcome','email_sent','summary','older '||g),
              NOW() - ((g + 10) || ' seconds')::interval
       FROM generate_series(1, 401) g`, [adminId, id]);
    const first = await rec(id);
    expect(first.timeline.length).toBeLessThanOrEqual(400);
    expect(first.timelineHasMore).toBe(true);
    const older = (await call('record', { id, query: `?historyBeforeId=${first.historyCursor}` })).body;
    const ids = new Set([...first.timeline, ...older.timeline].map((e) => e.id));
    expect(ids.size).toBeGreaterThan(400);
    expect(older.timeline.some((e) => /older 401/.test(e.summary || ''))).toBe(true);
  });

  test('concurrent bulk sends cannot exceed the remaining allowance', async () => {
    await db.query('DELETE FROM mail_delivery_logs');
    await db.query(`INSERT INTO mail_delivery_logs (status) SELECT 'sent' FROM generate_series(1,19)`);
    const a = await save(csv(line(fresh())));
    const b = await save(csv(line(fresh())));
    behaviour = async () => {
      await new Promise((r) => setTimeout(r, 150));
      await db.query(`INSERT INTO mail_delivery_logs (status) VALUES ('sent')`);
      return { sent: true };
    };
    expect((await call('batches')).body.capacity.available).toBe(1);
    const [ra, rb] = await Promise.all([run(a), run(b)]);
    const outcomes = [ra.body.results?.[0]?.outcome, rb.body.results?.[0]?.outcome, ra.body.stopReason, rb.body.stopReason];
    expect(mails).toHaveLength(1);
    expect((await one(`SELECT COUNT(*)::int n FROM mail_delivery_logs WHERE status='sent'`)).n).toBe(20);
    expect(outcomes.filter((x) => x === 'initiated')).toHaveLength(1);
    await db.query('DELETE FROM mail_delivery_logs');
  });

  test('already registered rows show the matching college verification and keep this upload not sent', async () => {
    const i = fresh();
    const first = await save(csv(line(i)));
    await run(first);
    await db.query(`UPDATE users SET email_verified_at=NOW(), is_verified=true WHERE email=$1`, [`b${i}@example.test`]);
    const later = await save(csv(line(i), line(fresh())));
    const rows = (await call('records', { query: `?batchId=${later.id}` })).body.records;
    const skipped = rows.find((r) => r.email === `b${i}@example.test`);
    expect(skipped).toMatchObject({ registrationStatus: 'already_registered', emailStatus: 'not_sent', verification: 'verified' });
    expect(skipped.verificationNote).toMatch(/Existing college account/);
    const mismatch = await save(csv(line(i, { c: `Other College ${i}` })));
    expect((await rec(mismatch.ids[0])).record).toMatchObject({ registrationStatus: 'already_registered', verification: null, emailStatus: 'not_sent' });
    const student = fresh();
    await db.query(`INSERT INTO users (email, password_hash, role, first_name, is_active) VALUES ($1,'x','student','Stu',true)`, [`b${student}@example.test`]);
    const other = await save(csv(line(student)));
    expect((await rec(other.ids[0])).record).toMatchObject({ registrationStatus: 'already_registered', verification: null });
  });

  test('blank verification expiry stays usable, matching the auth link', async () => {
    const i = fresh(); const b = await save(csv(line(i))); await run(b);
    const token = (await one(`SELECT email_verification_token t FROM users WHERE email=$1`, [`b${i}@example.test`])).t;
    await db.query(`UPDATE users SET email_verification_expires_at=NULL WHERE email=$1`, [`b${i}@example.test`]);
    expect((await rec(b.ids[0])).record.verificationNote).not.toBe('Link expired');
    expect((await call('records', { query: `?batchId=${b.id}&verification=expired` })).body.records).toHaveLength(0);
    const res = await require('@/app/api/auth/verify-email/route').GET(new NextRequest(`${BASE}/api/auth/verify-email?token=${token}`));
    expect(res.headers.get('location')).toMatch(/verify=success/);
  });

  test('failed delivery releases the reserved email slot', async () => {
    await db.query('DELETE FROM mail_delivery_logs');
    await db.query(`INSERT INTO mail_delivery_logs (status) SELECT 'sent' FROM generate_series(1,19)`);
    const a = await save(csv(line(fresh())));
    behaviour = async () => { throw Object.assign(new Error('no'), { code: 'ECONNREFUSED' }); };
    expect((await run(a)).body.results[0]).toMatchObject({ outcome: 'initiated', emailStatus: 'failed' });
    expect((await one(`SELECT COUNT(*)::int n FROM college_registration_mail_holds WHERE state='held'`)).n).toBe(0);
    const b = await save(csv(line(fresh())));
    behaviour = async () => { await db.query(`INSERT INTO mail_delivery_logs (status) VALUES ('sent')`); return { sent: true }; };
    expect((await run(b)).body.results[0].outcome).toBe('initiated');
    await db.query('DELETE FROM mail_delivery_logs');
  });

  test('uncertain delivery keeps the reserved slot', async () => {
    await db.query('DELETE FROM mail_delivery_logs');
    await db.query(`INSERT INTO mail_delivery_logs (status) SELECT 'sent' FROM generate_series(1,19)`);
    const a = await save(csv(line(fresh())));
    behaviour = async () => { throw Object.assign(new Error('t'), { code: 'ECONNABORTED' }); };
    expect((await run(a)).body.results[0]).toMatchObject({ outcome: 'initiated', emailStatus: 'unknown' });
    expect((await one(`SELECT COUNT(*)::int n FROM college_registration_mail_holds WHERE state='held'`)).n).toBe(1);
    expect((await call('batches')).body.capacity.available).toBe(0);
    const b = await save(csv(line(fresh())));
    expect((await run(b)).body.stopReason).toBe('capacity');
    await db.query(`UPDATE college_registration_mail_holds SET created_at = NOW() - INTERVAL '6 minutes' WHERE state='held'`);
    behaviour = async () => { await db.query(`INSERT INTO mail_delivery_logs (status) VALUES ('sent')`); return { sent: true }; };
    expect((await run(b)).body.results[0].outcome).toBe('initiated');
    await db.query('DELETE FROM mail_delivery_logs');
  });

  test('concurrent resend cannot exceed the remaining allowance', async () => {
    const a = await save(csv(line(fresh()))); await run(a);
    const b = await save(csv(line(fresh()))); await run(b);
    await db.query('DELETE FROM mail_delivery_logs');
    await db.query(`INSERT INTO mail_delivery_logs (status) SELECT 'sent' FROM generate_series(1,19)`);
    behaviour = async () => {
      await new Promise((r) => setTimeout(r, 150));
      await db.query(`INSERT INTO mail_delivery_logs (status) VALUES ('sent')`);
      return { sent: true };
    };
    mails = [];
    const both = await Promise.all([
      call('resend', { id: a.ids[0], form: {} }),
      call('resend', { id: b.ids[0], form: {} }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 429]);
    expect(mails).toHaveLength(1);
    expect((await one(`SELECT COUNT(*)::int n FROM mail_delivery_logs WHERE status='sent'`)).n).toBe(20);
    await db.query('DELETE FROM mail_delivery_logs');
  });

  test('concurrent retry cannot exceed the remaining allowance', async () => {
    const ia = fresh(); const ib = fresh();
    const a = await save(csv(line(ia)));
    const b = await save(csv(line(ib)));
    expect((await breakInserts(() => run(a))).body.results[0].outcome).toBe('failed');
    expect((await breakInserts(() => run(b))).body.results[0].outcome).toBe('failed');
    await db.query('DELETE FROM mail_delivery_logs');
    await db.query(`INSERT INTO mail_delivery_logs (status) SELECT 'sent' FROM generate_series(1,19)`);
    behaviour = async () => {
      await new Promise((r) => setTimeout(r, 150));
      await db.query(`INSERT INTO mail_delivery_logs (status) VALUES ('sent')`);
      return { sent: true };
    };
    mails = [];
    const both = await Promise.all([
      call('retry', { id: a.ids[0], form: { password: pw(ia) } }),
      call('retry', { id: b.ids[0], form: { password: pw(ib) } }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 429]);
    expect(mails).toHaveLength(1);
    await db.query('DELETE FROM mail_delivery_logs');
  });
});
