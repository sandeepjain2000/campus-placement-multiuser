/**
 * Email retry queue through the real mailer on an isolated local Postgres, with captured emails.
 * Runs only with PH_ISOLATED_TEST_DATABASE_URL (localhost, database ph_isolated_test), --runInBand --forceExit.
 */
const fs = require('fs');
const path = require('path');
const { randomBytes, randomUUID } = require('crypto');

const RAW_URL = process.env.PH_ISOLATED_TEST_DATABASE_URL || '';
let ENABLED = false;
try { const u = new URL(RAW_URL); ENABLED = ['127.0.0.1', 'localhost'].includes(u.hostname) && u.pathname === '/ph_isolated_test'; } catch { /* off */ }
const d = ENABLED ? describe : describe.skip;
if (ENABLED) {
  Object.assign(process.env, {
    DATABASE_URL: RAW_URL, NEXTAUTH_URL: 'https://app.example.test', NEXTAUTH_SECRET: 'isolated-test-secret-0123456789abcdef',
    ZEPTOMAIL_API_KEY: 'captured', ZEPTOMAIL_FROM_EMAIL: 'noreply@example.test', MAIL_QUEUE_WORKER: 'on', CRON_SECRET: 'cron-test',
  });
  for (const k of ['SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM', 'OUTBOUND_EMAIL_OVERRIDE', 'SUPERADMIN_NOTIFY_EMAILS']) delete process.env[k];
}

jest.mock('@/lib/zeptomail', () => ({
  isZeptoConfigured: () => true,
  getZeptoFrom: () => ({ address: 'noreply@example.test' }),
  sendViaZeptoMail: jest.fn(),
}));
jest.mock('@react-email/render', () => ({ render: async (el) => Object.values(el.props).map((v) => `<a href="${v}">${v}</a>`).join('\n') }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));

const root = path.join(__dirname, '../../../..');
let db, mailer, q, notify, verify, reset, welcome, provider, outbox, behaviour, seq = 0;

const one = async (s, p) => (await db.query(s, p)).rows[0];
const all = async (s, p) => (await db.query(s, p)).rows;
const limit = (n) => { process.env.SMTP_DAILY_SEND_LIMIT = String(n); };
const fill = (n) => db.query(`INSERT INTO mail_delivery_logs (context, status) SELECT 'filler', 'sent' FROM generate_series(1, $1::int)`, [n]);
const sentToday = async () => (await one(`SELECT COUNT(*)::int n FROM mail_delivery_logs WHERE status='sent' AND created_at >= CURRENT_DATE`)).n;
const item = (id) => one('SELECT * FROM mail_queue WHERE id = $1', [id]);
const last = () => one('SELECT * FROM mail_queue ORDER BY created_at DESC LIMIT 1');
const tok = () => randomBytes(32).toString('hex');
const fail = (props) => Object.assign(new Error(props.message || 'provider error'), props);

/** Move everything one day into the past, which is the same as waiting until tomorrow. */
async function nextDay() {
  await db.query(`UPDATE mail_delivery_logs SET created_at = created_at - INTERVAL '1 day'`);
  await db.query(`UPDATE mail_send_slots SET created_at = created_at - INTERVAL '1 day'`);
  await db.query(`UPDATE mail_queue SET created_at = created_at - INTERVAL '1 day', expires_at = expires_at - INTERVAL '1 day',
    last_attempt_at = last_attempt_at - INTERVAL '1 day', next_attempt_at = next_attempt_at - INTERVAL '1 day'`);
  await db.query(`UPDATE password_reset_tokens SET created_at = created_at - INTERVAL '1 day', expires_at = expires_at - INTERVAL '1 day'`);
}

async function user(o = {}) {
  const n = (seq += 1);
  const email = o.email || `u${n}@example.test`;
  const role = o.role || 'college_admin';
  let tenant = null;
  if (role !== 'employer') {
    tenant = (await one(`INSERT INTO tenants (name, slug, is_active) VALUES ($1, $1, $2) RETURNING id`, [`c${n}`, o.active ?? true])).id;
    await db.query(`INSERT INTO shard_binding_pairs (ref_scope_id, surface_token) VALUES ($1, $2)`, [tenant, `KEY-${n}`]);
  }
  const token = o.unverified ? tok() : null;
  const u = await one(
    `INSERT INTO users (tenant_id, email, communication_email, password_hash, role, first_name, is_active, email_verified_at, email_verification_token, email_verification_expires_at)
     VALUES ($1, $2, $2, 'hash', $3, 'Asha', $4, $5, $6, $7) RETURNING *`,
    [tenant, email, role, o.unverified ? false : (o.active ?? true), o.unverified ? null : new Date(), token, token ? new Date(Date.now() + 48 * 3600e3) : null]);
  return { ...u, token, key: `KEY-${n}` };
}
const sendVerify = (u) => verify.sendVerification({ to: u.email, firstName: 'Asha', token: u.token, role: u.role });
const approve = (u) => notify.notifyRegistrationResolved({ email: u.email, firstName: 'Asha', approved: true, role: u.role });
const sendKey = (u) => notify.notifyCollegeEnrollmentKey({ collegeAdminEmail: u.email, firstName: 'Asha', collegeName: 'C', surfaceToken: u.key });
const sendWelcome = (u, actor) => welcome.sendStudentWelcome({ loginEmail: u.email, firstName: 'Asha', tempPass: 'Temp!Secret9', systemId: 'S1', userId: actor });
async function sendReset(u) {
  const t = tok();
  await db.query(`INSERT INTO password_reset_tokens (user_id, token, expires_at, created_at) VALUES ($1, $2, $3, clock_timestamp())`, [u.id, t, new Date(Date.now() + 3600e3)]);
  return { t, r: await reset.sendPasswordReset({ loginEmail: u.email, firstName: 'Asha', resetLink: `https://app.example.test/reset-password?token=${t}`, userId: u.id }) };
}
const note = (to, context = 'feedback_reply', subject = `Note ${++seq}`) => mailer.sendMail({ to, subject, text: `Body ${subject}`, context });

d('email retry queue on isolated Postgres', () => {
  jest.setTimeout(60000);
  beforeAll(async () => {
    db = require('@/lib/db');
    await db.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public');
    await db.query(fs.readFileSync(path.join(root, 'src/lib/__tests__/fixtures/collegeOnboarding.schema.sql'), 'utf8'));
    await db.query(`ALTER TABLE mail_delivery_logs ADD skip_reason varchar(80), ADD original_to text, ADD after_communication_to text,
      ADD resolved_to text, ADD subject_truncated varchar(500), ADD error_message text, ADD error_code varchar(100), ADD message_id text,
      ADD smtp_response text, ADD zeptomail_request_id varchar(200), ADD user_id uuid, ADD recipient_login_email varchar(255),
      ADD recipient_user_id uuid, ADD recipient_role varchar(20), ADD recipient_tenant_id uuid, ADD recipient_name varchar(255);
      ALTER TABLE student_profiles ADD archived_at timestamptz, ADD is_deleted boolean DEFAULT false;
      CREATE TABLE password_reset_tokens (id uuid DEFAULT gen_random_uuid(), user_id uuid, token varchar(255), expires_at timestamp NOT NULL, created_at timestamp DEFAULT NOW());
      CREATE TABLE platform_settings (id int PRIMARY KEY, settings jsonb);
      INSERT INTO platform_settings VALUES (1, '{"systemNotificationInboxEmail":""}');
      CREATE TABLE offers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), status text, deadline date, is_deleted boolean DEFAULT false);`);
    mailer = require('@/lib/mailer');
    q = require('../queue');
    notify = require('@/lib/registrationNotify');
    verify = require('@/lib/email/sendVerification');
    reset = require('@/lib/email/sendPasswordReset');
    welcome = require('@/lib/email/sendStudentWelcome');
    provider = require('@/lib/zeptomail').sendViaZeptoMail;
  });
  beforeEach(() => {
    outbox = [];
    behaviour = async () => {};
    provider.mockImplementation(async (m) => {
      await behaviour(m);
      outbox.push(m);
      return { messageId: `m${outbox.length}`, requestId: 'r', response: 'captured:201' };
    });
    for (const k of ['error', 'log', 'warn', 'info']) jest.spyOn(console, k).mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('keeps the old behaviour before migration 133, then installs idempotently', async () => {
    limit(1); await fill(1);
    expect(await note('a@example.test')).toEqual({ skipped: true, reason: 'daily_limit_reached', sentToday: 1, dailyLimit: 1 });
    expect((await q.listMailQueue()).installed).toBe(false);
    const sql = fs.readFileSync(path.join(root, 'db/migrations/133_mail_queue.sql'), 'utf8');
    await db.query(sql); await db.query(sql);
    q.resetMailQueueReadiness();
    expect(await q.isMailQueueReady()).toBe(true);
    // Earlier skipped emails are never picked up.
    await nextDay();
    expect((await mailer.runMailQueue()).sent).toBe(0);
    expect(outbox).toHaveLength(0);
  });

  describe('with the queue installed', () => {
    beforeEach(async () => {
      await db.query('TRUNCATE mail_queue, mail_send_slots, mail_delivery_logs, password_reset_tokens CASCADE');
      limit(5);
    });

    it('stores every important email at the limit and sends them the next day', async () => {
      await fill(5);
      const admin = await user(); const pend = await user({ unverified: true }); const stu = await user({ role: 'student' });
      const results = [await sendVerify(pend), (await sendReset(admin)).r, await approve(admin), await sendKey(admin), await sendWelcome(stu, admin.id)];
      for (const r of results) expect(r).toMatchObject({ skipped: true, queued: true, reason: 'daily_limit_reached' });
      expect(outbox).toHaveLength(0);

      const rows = await all('SELECT * FROM mail_queue ORDER BY created_at');
      expect(rows).toHaveLength(5);
      for (const r of rows) {
        expect(r).toMatchObject({ status: 'pending', retry_count: 0, reason_code: 'daily_limit_reached' });
        expect(r.last_attempt_at).toBeTruthy();
        expect(new Date(r.next_attempt_at) > new Date()).toBe(true);
        expect(r.payload).not.toContain('Temp!Secret9');
        expect(r.payload).not.toContain(pend.token);
      }
      expect(rows[4].account_user_id).toBe(stu.id);

      expect(await mailer.runMailQueue()).toMatchObject({ sent: 0, noCapacity: true });
      expect((await last()).retry_count).toBe(0);

      await nextDay();
      expect(await q.hasWork()).toBe(true);
      expect(await mailer.runMailQueue()).toMatchObject({ sent: 5 });
      expect(outbox.map((m) => m.to)).toEqual([admin.email, pend.email, admin.email, admin.email, stu.email]);
      expect(outbox[1].text).toContain(pend.token);
      for (const r of await all('SELECT * FROM mail_queue')) expect(r).toMatchObject({ status: 'sent', payload: null, retry_count: 1, next_attempt_at: null });
      expect((await mailer.runMailQueue()).sent).toBe(0);
      expect(outbox).toHaveLength(5);
      expect(await all('SELECT * FROM mail_send_slots')).toHaveLength(0);
    });

    it('sends critical emails first and stops new low-priority emails overtaking', async () => {
      limit(3); await fill(3);
      const a = await user(); const p = await user({ unverified: true }); const s = await user({ role: 'student' });
      await note(s.email, 'user_data_export');
      await db.query(`UPDATE mail_queue SET expires_at = NOW() + INTERVAL '60 hours'`);
      await note(s.email, 'feedback_reply');
      await note(s.email, 'student_selection');
      await approve(a);
      await sendVerify(p);
      await sendReset(s);
      await nextDay();
      expect(await note(s.email, 'feedback_reply')).toMatchObject({ queued: true });
      await mailer.runMailQueue();
      expect(outbox.map((m) => m.subject)).toEqual(['[PlacementHub] Reset your password', 'Confirm your registration on PlacementHub', '[PlacementHub] Your account is approved']);
      await nextDay();
      await mailer.runMailQueue();
      expect((await all(`SELECT context FROM mail_delivery_logs WHERE status='sent' AND context<>'filler' ORDER BY created_at`)).slice(3).map((r) => r.context))
        .toEqual(['student_selection', 'feedback_reply', 'feedback_reply']);
      expect((await one(`SELECT status FROM mail_queue WHERE context='user_data_export'`)).status).toBe('pending');
      await nextDay();
      expect(await mailer.runMailQueue()).toMatchObject({ expired: 1, sent: 0 });
    });

    it('uses the whole daily allowance and drains when the limit is lifted', async () => {
      limit(30); await fill(29);
      const a = await user();
      expect(await approve(a)).toMatchObject({ sent: true });
      expect(await sendKey(a)).toMatchObject({ queued: true });
      limit(0);
      expect((await mailer.runMailQueue()).sent).toBe(1);
    });

    it('never exceeds the limit under concurrent sends and workers', async () => {
      limit(8);
      behaviour = () => new Promise((r) => setTimeout(r, 20));
      const res = await Promise.all(Array.from({ length: 25 }, (_, i) => note(`c${i}@example.test`)));
      // A send is briefly counted twice between its log row and its slot release, so a burst may
      // queue one extra email. It can never exceed the limit, and the next run uses what is left.
      const direct = res.filter((r) => r.sent).length;
      expect(direct).toBeLessThanOrEqual(8);
      expect(direct).toBeGreaterThan(0);
      expect(res.filter((r) => r.queued)).toHaveLength(25 - direct);
      expect(await sentToday()).toBe(direct);
      await mailer.runMailQueue();
      expect(await sentToday()).toBe(8);
      await nextDay(); outbox = [];
      await Promise.all([mailer.runMailQueue(), mailer.runMailQueue(), mailer.runMailQueue(), note('late@example.test')]);
      expect(outbox.length).toBeLessThanOrEqual(8);
      await mailer.runMailQueue();
      expect(outbox).toHaveLength(8);
      expect(new Set(outbox.map((m) => m.to)).size).toBe(8);
      expect(await sentToday()).toBe(8);
    });

    it('does not queue or send duplicates', async () => {
      await fill(5);
      const a = await user(); const p = await user({ unverified: true });
      const rs = await Promise.all([approve(a), approve(a), approve(a)]);
      expect(new Set(rs.map((r) => r.queueId)).size).toBe(1);
      const first = await sendVerify(p);
      const t2 = tok();
      await db.query('UPDATE users SET email_verification_token=$2 WHERE id=$1', [p.id, t2]);
      const second = await sendVerify({ ...p, token: t2 });
      expect(await item(first.queueId)).toMatchObject({ status: 'cancelled', reason_code: 'superseded', payload: null });
      // An immediate send of the same email cancels the waiting copy.
      process.env.MAIL_QUEUE_WORKER = 'off'; limit(50);
      expect(await approve(a)).toMatchObject({ sent: true });
      process.env.MAIL_QUEUE_WORKER = 'on';
      expect((await item(rs[0].queueId)).status).toBe('cancelled');
      await mailer.runMailQueue();
      expect((await item(second.queueId)).status).toBe('sent');
      expect(outbox).toHaveLength(2);
    });

    it('does not send expired, replaced or already used verification links', async () => {
      await fill(5);
      const [exp, used, rej, gone] = await Promise.all([1, 2, 3, 4].map(() => user({ unverified: true })));
      const ids = [];
      for (const u of [exp, used, rej, gone]) ids.push((await sendVerify(u)).queueId);
      await db.query(`UPDATE users SET email_verification_expires_at = $2 WHERE id=$1`, [exp.id, new Date(Date.now() - 1000)]);
      await db.query(`UPDATE users SET email_verified_at = NOW(), email_verification_token = NULL WHERE id=$1`, [used.id]);
      await db.query(`UPDATE users SET registration_rejected_at = NOW() WHERE id=$1`, [rej.id]);
      await db.query(`DELETE FROM users WHERE id=$1`, [gone.id]);
      await nextDay();
      expect(await mailer.runMailQueue()).toMatchObject({ sent: 0, expired: 1, cancelled: 3 });
      expect(outbox).toHaveLength(0);
      const got = await Promise.all(ids.map(item));
      expect(got.map((r) => r.reason_code)).toEqual(['link_expired', 'already_verified', 'registration_rejected', 'account_removed']);
      expect(got.every((r) => r.payload === null && r.retry_count === 0)).toBe(true);
    });

    it('rechecks account, password, key and offer state', async () => {
      await fill(5);
      const a = await user(); const b = await user(); const s = await user({ role: 'student' }); const s2 = await user({ role: 'student' }); const c = await user();
      await db.query('INSERT INTO student_profiles (user_id, tenant_id) VALUES ($1,$2)', [s2.id, s2.tenant_id]);
      const offer = (await one(`INSERT INTO offers (status) VALUES ('pending') RETURNING id`)).id;
      const ids = [
        (await approve(a)).queueId, (await sendKey(b)).queueId, (await sendWelcome(s)).queueId,
        (await mailer.sendMail({ to: s2.email, subject: 'o', text: 'o', context: 'student_formal_offer', recipientUserId: s2.id, queue: { offerId: offer } })).queueId,
        (await sendReset(c)).r.queueId,
      ];
      await db.query('UPDATE users SET is_active=false WHERE id=$1', [a.id]);
      await db.query(`UPDATE shard_binding_pairs SET surface_token='NEW' WHERE ref_scope_id=$1`, [b.tenant_id]);
      await db.query(`UPDATE users SET password_hash='changed' WHERE id=$1`, [s.id]);
      await db.query(`UPDATE offers SET status='revoked' WHERE id=$1`, [offer]);
      await db.query(`DELETE FROM password_reset_tokens WHERE user_id=$1`, [c.id]);
      await nextDay();
      await mailer.runMailQueue();
      expect(outbox).toHaveLength(0);
      expect((await Promise.all(ids.map(item))).map((r) => r.reason_code)).toEqual(['account_inactive', 'key_changed', 'password_changed', 'offer_closed', 'link_replaced']);
    });

    it('replaces a never-delivered reset link with a fresh one-hour link', async () => {
      await fill(5);
      const a = await user();
      const { t } = await sendReset(a);
      await nextDay();
      await mailer.runMailQueue();
      const row = await one('SELECT * FROM password_reset_tokens WHERE user_id=$1', [a.id]);
      expect(row.token).not.toBe(t);
      expect(new Date(row.expires_at).getTime() - Date.now()).toBeGreaterThan(55 * 60e3);
      expect(outbox[0].text).toContain(row.token);
      expect(outbox[0].html).toContain(row.token);
      expect(outbox[0].html).not.toContain(t);
    });

    it('backs off on temporary failures and gives up after the retry cap', async () => {
      const a = await user();
      behaviour = async () => { throw fail({ responseCode: 429, message: 'ZeptoMail busy' }); };
      const r = await approve(a);
      expect(r).toMatchObject({ queued: true, reason: 'send_failed' });
      await expect(note('x@example.test')).rejects.toThrow('busy');
      expect((await item(r.queueId)).failure_reason).not.toMatch(/zepto/i);
      expect((await mailer.runMailQueue()).retry).toBe(0);
      for (let i = 1; i <= 5; i += 1) {
        await db.query(`UPDATE mail_queue SET next_attempt_at = NOW() WHERE id=$1`, [r.queueId]);
        await mailer.runMailQueue();
        const row = await item(r.queueId);
        expect(row.retry_count).toBe(i);
        expect(row.status).toBe(i < 5 ? 'pending' : 'failed');
      }
      expect(await all('SELECT * FROM mail_send_slots')).toHaveLength(0);
      behaviour = async () => {};
      expect(await q.retryQueuedEmail(r.queueId)).toBe(true);
      expect((await mailer.runMailQueue()).sent).toBe(1);
    });

    it('stops a run after repeated failures and fails permanent errors at once', async () => {
      await fill(5);
      for (let i = 0; i < 5; i += 1) await note(`f${i}@example.test`);
      await nextDay();
      behaviour = async () => { throw fail({ responseCode: 400, message: 'bad address' }); };
      expect(await mailer.runMailQueue()).toMatchObject({ failed: 3, stopped: 'repeated_failures' });
    });

    it('recovers interrupted sends without sending twice', async () => {
      await fill(5);
      const ids = [];
      for (let i = 0; i < 3; i += 1) ids.push((await note(`i${i}@example.test`)).queueId);
      await nextDay();
      const claims = ids.map(() => randomUUID());
      for (let i = 0; i < 3; i += 1) {
        await db.query(`UPDATE mail_queue SET status='sending', claim_id=$2, claimed_at=NOW()-INTERVAL '20 minutes', retry_count=1,
          send_started_at = CASE WHEN $3 THEN NOW()-INTERVAL '20 minutes' END WHERE id=$1`, [ids[i], claims[i], i > 0]);
        await db.query(`INSERT INTO mail_send_slots (queue_id, created_at) VALUES ($1, NOW())`, [ids[i]]);
      }
      const log = (await one(`INSERT INTO mail_delivery_logs (context, status, message_id) VALUES ('feedback_reply','sent','logged') RETURNING id`)).id;
      await q.linkLog(log, ids[2], claims[2]);
      expect(await mailer.runMailQueue()).toMatchObject({ recovered: 3, sent: 1 });
      expect(outbox.map((m) => m.to)).toEqual(['i0@example.test']);
      expect((await Promise.all(ids.map(item))).map((r) => r.status)).toEqual(['sent', 'unknown', 'sent']);
      expect((await item(ids[2])).message_id).toBe('logged');
      expect((await q.getCapacity()).used).toBe(3);
    });

    it('treats a provider timeout as unconfirmed and holds its slot', async () => {
      await fill(5);
      const { queueId } = await note('t@example.test');
      await nextDay();
      behaviour = async () => { throw fail({ code: 'ECONNABORTED', message: 'timeout of 30000ms exceeded' }); };
      expect((await mailer.runMailQueue()).unknown).toBe(1);
      behaviour = async () => {};
      expect((await mailer.runMailQueue()).sent).toBe(0);
      expect((await q.getCapacity()).used).toBe(1);
      expect(await q.cancelQueuedEmail(queueId)).toBe(true);
      expect(await item(queueId)).toMatchObject({ status: 'cancelled', payload: null });
    });

    it('leaves self-managed and demo-copy emails alone, and isolates hosts', async () => {
      await fill(5);
      expect((await note('a@example.test', 'login_support')).queued).toBeUndefined();
      expect((await note('a@example.test', 'in_app_alert_yop_copy')).queued).toBeUndefined();
      const p = await user({ unverified: true });
      expect((await verify.sendVerification({ to: p.email, token: p.token, role: p.role, queue: { skip: true } })).queued).toBeUndefined();
      process.env.NEXTAUTH_URL = 'http://localhost:3000';
      await note('local@example.test');
      process.env.NEXTAUTH_URL = 'https://app.example.test';
      await nextDay();
      expect((await mailer.runMailQueue()).sent).toBe(0);
      expect(outbox).toHaveLength(0);
    });

    it('exposes queue details to Super Admins only and guards the cron route', async () => {
      const { getServerSession } = require('next-auth/next');
      const api = require('@/app/api/admin/email-logs/queue/route');
      const logs = require('@/app/api/admin/email-logs/route');
      const cron = require('@/app/api/cron/mail-queue/route');
      const get = (qs = '') => new Request(`https://app.example.test/api/x${qs}`);
      const post = (b) => new Request('https://app.example.test/api/x', { method: 'POST', body: JSON.stringify(b) });
      await fill(5);
      const a = await user();
      const { queueId } = await approve(a);
      getServerSession.mockResolvedValue({ user: { id: a.id, role: 'college_admin' } });
      expect((await api.GET(get())).status).toBe(401);
      expect((await api.POST(post({ action: 'run' }))).status).toBe(401);
      expect((await cron.GET(get())).status).toBe(401);
      getServerSession.mockResolvedValue({ user: { id: a.id, role: 'super_admin' } });
      const body = await (await api.GET(get('?status=active'))).json();
      expect(body.items[0]).toMatchObject({ id: queueId, status: 'pending', priority_label: 'High', retry_count: 0 });
      expect(body.items[0].payload).toBeUndefined();
      const l = await (await logs.GET(get('?status=skipped'))).json();
      expect(l.logs[0].queue.id).toBe(queueId);
      expect((await api.POST(post({ action: 'retry', id: queueId }))).status).toBe(409);
      expect((await api.POST(post({ action: 'drop', id: queueId }))).status).toBe(400);
      await nextDay();
      const run = await (await cron.GET(new Request('https://app.example.test/c', { headers: { authorization: 'Bearer cron-test' } }))).json();
      expect(run).toMatchObject({ ok: true, sent: 1 });
    });

    it('reports earlier missed emails without sending any', async () => {
      const { buildReconciliationReport } = require('../reconcile');
      const miss = (context, to, extra = {}) => db.query(
        `INSERT INTO mail_delivery_logs (context, status, skip_reason, original_to, recipient_login_email, created_at)
         VALUES ($1, 'skipped', 'daily_limit_reached', $2, $3, NOW() - INTERVAL '2 days')`, [context, to, extra.audit || to]);
      const need = await user({ unverified: true }); const done = await user({ unverified: true }); const later = await user({ unverified: true });
      const appr = await user(); const seen = await user(); const stu = await user({ role: 'student' });
      await db.query(`UPDATE users SET email_verification_expires_at = NOW() - INTERVAL '1 hour' WHERE id=$1`, [need.id]);
      await db.query(`UPDATE users SET email_verified_at = NOW() WHERE id=$1`, [done.id]);
      await db.query(`UPDATE users SET last_login = NOW() WHERE id=$1`, [seen.id]);
      for (const u of [need, need, done, later]) await miss('email_verification', u.email);
      await db.query(`INSERT INTO mail_delivery_logs (context, status, original_to) VALUES ('email_verification','sent',$1)`, [later.email]);
      await miss('registration_approved', appr.email); await miss('registration_approved', seen.email);
      await miss('student_welcome', stu.email, { audit: appr.email });
      await miss('password_reset', appr.email); await miss('email_verification', 'gone@example.test');
      await miss('registration_received', need.email);
      await fill(5); await approve(await user());
      const before = (await one('SELECT COUNT(*)::int n FROM mail_queue')).n;
      const r = await buildReconciliationReport(db.query);
      const v = (c, e) => r.items.find((i) => i.context === c && i.recipient === e);
      expect(r.items).toHaveLength(8);
      expect(r.missedAttempts).toBe(9);
      expect(v('email_verification', need.email)).toMatchObject({ verdict: 'candidate', timesMissed: 2 });
      expect(v('email_verification', done.email).verdict).toBe('completed');
      expect(v('email_verification', later.email).verdict).toBe('completed');
      expect(v('registration_approved', appr.email).verdict).toBe('candidate');
      expect(v('registration_approved', seen.email).verdict).toBe('completed');
      expect(v('student_welcome', stu.email).verdict).toBe('candidate');
      expect(v('password_reset', appr.email).verdict).toBe('obsolete');
      expect(v('email_verification', 'gone@example.test').verdict).toBe('obsolete');
      expect(r.otherSkipped).toEqual([{ context: 'registration_received', count: 1 }]);
      expect((await one('SELECT COUNT(*)::int n FROM mail_queue')).n).toBe(before);
      expect(outbox).toHaveLength(0);
    });
  });
});
