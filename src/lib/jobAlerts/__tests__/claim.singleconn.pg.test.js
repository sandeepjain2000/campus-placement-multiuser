/**
 * Review issue 1 and AC-27: everything must work with a pool of ONE connection, as on Vercel.
 * AWS_LAMBDA_FUNCTION_NAME (not VERCEL, which also changes mail semantics) makes db.js size the pool at 1.
 * Isolated Postgres only, --runInBand --forceExit.
 */
process.env.AWS_LAMBDA_FUNCTION_NAME = 'job-alerts-single-connection-test';

const safety = require('./helpers/mailSafety');
const { ENABLED, createSuiteDb, dropSuiteDb, openDirect } = require('./helpers/isolatedDb');
const { makeFixtures } = require('./helpers/fixtures');
const { makeEmailFixtures } = require('./helpers/emailFixtures');
const pg = require('pg');

jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());
jest.mock('@react-email/render', () => require('./helpers/mailSafety').renderMock());

const d = ENABLED ? describe : describe.skip;

d('job alerts on a single-connection pool', () => {
  jest.setTimeout(120000);
  let suite; let direct; let f; let e; let db; let claimEmailSlot; let reserveSlot; let runEmailJob;
  let inTx = false; let violations = [];
  let originalDbQuery;

  beforeAll(async () => {
    suite = await createSuiteDb();
    process.env.DATABASE_URL = suite.url;
    safety.installMailSafety();
    process.env.JOB_ALERT_EMAIL_ISOLATED_TEST = '1';
    direct = await openDirect(suite.name);
    f = makeFixtures(direct);
    e = makeEmailFixtures(f, direct);
    db = require('@/lib/db');
    ({ claimEmailSlot } = require('@/lib/jobAlerts/claim'));
    ({ reserveSlot } = require('@/lib/mailQueue/queue'));
    ({ runEmailJob } = require('@/lib/jobAlerts/emailJob'));
    await e.init();

    // Detector: follow BEGIN / COMMIT on the app's pooled client(s) and fail any use of the global query while a
    // transaction is open. db.js rebinds client.query on release, so the pooled client is instrumented on checkout.
    originalDbQuery = db.query;
    jest.spyOn(db, 'query').mockImplementation((...args) => {
      if (inTx) {
        violations.push(String(args[0]).slice(0, 80));
        return Promise.reject(new Error('Nested connection acquisition: global query used inside a transaction'));
      }
      return originalDbQuery(...args);
    });
    const origConnect = pg.Pool.prototype.connect;
    pg.Pool.prototype.connect = function patchedConnect(...a) {
      const r = origConnect.apply(this, a);
      if (!r || typeof r.then !== 'function') return r;
      return r.then((c) => {
        if (!c.__tracked) {
          const bound = c.query.bind(c);
          c.query = function tracked(text, ...rest) {
            const t = typeof text === 'string' ? text.trim().toUpperCase() : '';
            if (t === 'BEGIN') inTx = true;
            if (t === 'COMMIT' || t === 'ROLLBACK') inTx = false;
            return bound(text, ...rest);
          };
          c.__tracked = true;
        }
        return c;
      });
    };
    pg.Pool.prototype.__origConnect = origConnect;
  });
  afterAll(async () => {
    delete process.env.JOB_ALERT_EMAIL_ISOLATED_TEST;
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    if (pg.Pool.prototype.__origConnect) pg.Pool.prototype.connect = pg.Pool.prototype.__origConnect;
    jest.restoreAllMocks();
    await direct.end();
    await dropSuiteDb(suite.name);
  });
  beforeEach(async () => { safety.reset(); violations = []; inTx = false; await e.reset(); });
  afterEach(() => safety.assertNoRealMail());

  test('the pool really holds one connection', async () => {
    const a = await db.getClient();
    let bResolved = false;
    const bPromise = db.getClient().then((c) => { bResolved = true; return c; });
    await new Promise((r) => setTimeout(r, 400));
    expect(bResolved).toBe(false);          // a second connection is not available while the first is checked out
    a.release();
    const b = await bPromise;
    expect(bResolved).toBe(true);
    b.release();
  });

  test('the detector catches a nested query (self-test)', async () => {
    await expect(db.transaction(async (client) => {
      await client.query('SELECT 1');
      await db.query('SELECT 2');           // the bug the detector exists to catch
    })).rejects.toThrow('Nested connection acquisition');
    expect(violations.length).toBe(1);
  });

  test('AC-27: 20 concurrent claims finish with no nested acquisition and no connection timeout', async () => {
    const ev = await e.event();
    const users = await e.pilots(20);
    const t0 = Date.now();
    const results = await Promise.all(users.map((u) => claimEmailSlot({ eventId: ev, tenantId: e.tenant, userId: u.userId })));
    expect(Date.now() - t0).toBeLessThan(15000);
    expect(violations).toEqual([]);
    expect(results.filter((r) => r.granted).length).toBe(10);
    expect(results.filter((r) => r.denied === 'claim_error').length).toBe(0);
  });

  test('AC-27 and AC-28: claims mixed with ordinary reservations complete, never nest, never exceed the limit', async () => {
    const ev = await e.event();
    const users = await e.pilots(10);
    const all = await Promise.all([
      ...users.map((u) => claimEmailSlot({ eventId: ev, tenantId: e.tenant, userId: u.userId }).then((r) => ({ t: 'alert', r }))),
      ...Array.from({ length: 30 }, (_, i) => reserveSlot(i % 2 ? 'password_reset' : 'email_verification').then((r) => ({ t: 'normal', r }))),
    ]);
    expect(violations).toEqual([]);
    const granted = all.filter((x) => x.r.granted).length;
    expect(granted).toBe(30);                                    // the default limit, reached exactly
    expect(all.filter((x) => x.t === 'alert' && x.r.granted).length).toBeLessThanOrEqual(10);
    expect((await e.slots()).length).toBe(30);
  });

  test('AC-27: the full job (claim, send, settle) works on one connection', async () => {
    const ev = await e.event();
    const users = await e.pilots(5);
    const t0 = Date.now();
    const summary = await runEmailJob({ eventId: ev, tenantId: e.tenant, userIds: users.map((u) => u.userId) });
    expect(summary).toMatchObject({ attempted: 5, sent: 5, stopped: null });
    expect(Date.now() - t0).toBeLessThan(20000);
    expect(safety.state.provider.length).toBe(5);
  });

  test('R5: a capacity lock held by someone else produces a clean denial within the lock timeout, not a hang', async () => {
    const ev = await e.event();
    const [u] = await e.pilots(1);
    const holder = await openDirect(suite.name);
    await holder.query('BEGIN');
    await holder.query(`SELECT pg_advisory_xact_lock(hashtext('mail-queue-capacity'))`);
    const t0 = Date.now();
    const r = await claimEmailSlot({ eventId: ev, tenantId: e.tenant, userId: u.userId });
    const took = Date.now() - t0;
    await holder.query('ROLLBACK');
    await holder.end();
    expect(r).toMatchObject({ granted: false, denied: 'capacity_busy' });
    expect(took).toBeGreaterThanOrEqual(2500);
    expect(took).toBeLessThan(6000);
    // the single connection is free again afterwards
    const ok = await claimEmailSlot({ eventId: ev, tenantId: e.tenant, userId: u.userId });
    expect(ok.granted).toBe(true);
    expect(violations).toEqual([]);
  });
});
