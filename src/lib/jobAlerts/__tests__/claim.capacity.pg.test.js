/**
 * The atomic email claim: caps, ceiling, 24 h rule, switch, mode, pilot, idempotency, and concurrent load that
 * mixes job-alert claims with ordinary transactional reservations. AC-11, 12, 13, 14, 22, 24, 28, 29, 39.
 * Isolated Postgres only, --runInBand --forceExit.
 */
const safety = require('./helpers/mailSafety');
const { ENABLED, createSuiteDb, dropSuiteDb, openDirect } = require('./helpers/isolatedDb');
const { makeFixtures } = require('./helpers/fixtures');

jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());

const d = ENABLED ? describe : describe.skip;
const { randomUUID } = require('crypto');

d('job-alert email claim', () => {
  jest.setTimeout(120000);
  let suite; let direct; let f; let claimEmailSlot; let reserveSlot; let tenant; let emp;

  beforeAll(async () => {
    suite = await createSuiteDb();
    process.env.DATABASE_URL = suite.url;
    safety.installMailSafety();
    process.env.JOB_ALERT_EMAIL_ISOLATED_TEST = '1';          // allowed only because provider URL and DB are local
    direct = await openDirect(suite.name);
    f = makeFixtures(direct);
    ({ claimEmailSlot } = require('@/lib/jobAlerts/claim'));
    ({ reserveSlot } = require('@/lib/mailQueue/queue'));
    tenant = await f.tenant();
    emp = await f.employer({ tenantId: tenant });
    await f.setPlatformEmailSwitch(true);
    await f.setMode(tenant, 'in_app_and_email');
  });
  afterAll(async () => {
    delete process.env.JOB_ALERT_EMAIL_ISOLATED_TEST;
    await direct.end();
    await dropSuiteDb(suite.name);
  });
  beforeEach(async () => {
    await direct.query(`DELETE FROM job_alert_email_attempts`);
    await direct.query(`DELETE FROM mail_send_slots`);
    await direct.query(`DELETE FROM mail_delivery_logs`);
    await f.setPlatformEmailSwitch(true);
    await direct.query(`UPDATE job_alert_campus_settings SET mode = 'in_app_and_email' WHERE tenant_id = $1`, [tenant]);
  });
  afterEach(() => safety.assertNoRealMail());

  const newEvent = async () => (await direct.query(
    `INSERT INTO job_alert_events (tenant_id, opportunity_kind, opportunity_id, source, status)
     VALUES ($1, 'internship', $2, 'approval', 'processing') RETURNING id`,
    [tenant, randomUUID()],
  )).rows[0].id;
  const pilots = async (n) => {
    const out = [];
    for (let i = 0; i < n; i += 1) {
      const s = await f.student({ tenantId: tenant });
      await f.pilot(s.userId);
      out.push(s);
    }
    return out;
  };
  const slots = async () => (await direct.query(`SELECT state FROM mail_send_slots`)).rows;
  const sentLogs = (n) => direct.query(`INSERT INTO mail_delivery_logs (context, status) SELECT 'filler', 'sent' FROM generate_series(1, $1::int)`, [n]);

  test('AC-24: 20 concurrent claims for one approval grant exactly 10, with one slot and one attempt each', async () => {
    const event = await newEvent();
    const users = await pilots(20);
    const results = await Promise.all(users.map((u) => claimEmailSlot({ eventId: event, tenantId: tenant, userId: u.userId })));
    const granted = results.filter((r) => r.granted);
    expect(granted.length).toBe(10);
    expect(results.filter((r) => !r.granted).every((r) => r.denied === 'event_cap')).toBe(true);
    expect((await direct.query(`SELECT COUNT(*)::int n FROM job_alert_email_attempts`)).rows[0].n).toBe(10);
    const s = await slots();
    expect(s.length).toBe(10);                     // exactly one slot per granted email, none for the denied
    expect(s.every((x) => x.state === 'counted')).toBe(true);
    expect(granted.every((r) => r.address && r.attemptId && r.slotId)).toBe(true);
  });

  test('AC-14: the daily cap of 10 holds across several approvals', async () => {
    const e1 = await newEvent(); const e2 = await newEvent();
    const a = await pilots(6); const b = await pilots(6);
    const results = await Promise.all([
      ...a.map((u) => claimEmailSlot({ eventId: e1, tenantId: tenant, userId: u.userId })),
      ...b.map((u) => claimEmailSlot({ eventId: e2, tenantId: tenant, userId: u.userId })),
    ]);
    expect(results.filter((r) => r.granted).length).toBe(10);
    expect(results.filter((r) => r.denied === 'day_cap').length).toBe(2);
  });

  test('AC-28 and AC-29: the ceiling of 15 limits job-alert email only, never ordinary mail', async () => {
    await sentLogs(14);
    const event = await newEvent();
    const [u1, u2] = await pilots(2);
    const first = await claimEmailSlot({ eventId: event, tenantId: tenant, userId: u1.userId });
    expect(first.granted).toBe(true);                    // usage 14 < 15
    const second = await claimEmailSlot({ eventId: event, tenantId: tenant, userId: u2.userId });
    expect(second.granted).toBe(false);
    expect(second.denied).toBe('capacity');              // usage is now 15: nothing was queued, nothing reserved
    expect((await slots()).length).toBe(1);
    // an ordinary email (password reset) still gets capacity: its limit is the overall 30, not 15
    const reset = await reserveSlot('password_reset');
    expect(reset.granted).toBe(true);
    const reset2 = await reserveSlot('email_verification');
    expect(reset2.granted).toBe(true);
  });

  test('AC-28: mixed concurrent load never exceeds the overall limit or the alert ceiling, and uses every free slot', async () => {
    await sentLogs(8);                                   // 22 free slots out of the default 30
    const event = await newEvent();
    const users = await pilots(10);
    const alertJobs = users.map((u) => claimEmailSlot({ eventId: event, tenantId: tenant, userId: u.userId }).then((r) => ({ t: 'alert', r })));
    const normalJobs = Array.from({ length: 30 }, (_, i) => reserveSlot(i % 2 ? 'password_reset' : 'email_verification').then((r) => ({ t: 'normal', r })));
    const all = await Promise.all([...alertJobs, ...normalJobs]);
    const grantedAlerts = all.filter((x) => x.t === 'alert' && x.r.granted).length;
    const grantedNormal = all.filter((x) => x.t === 'normal' && x.r.granted).length;
    expect(grantedAlerts).toBeLessThanOrEqual(7);                                  // 15 - 8 sent
    expect(grantedAlerts + grantedNormal).toBe(22);                                // the overall limit is never exceeded, never under-used
    const held = (await slots()).length;
    expect(held).toBe(22);
    // every normal request that was refused was refused only because the overall limit was reached
    expect(all.filter((x) => x.t === 'normal' && !x.r.granted).every((x) => x.r.denied === 'capacity')).toBe(true);
  });

  test('AC-11: one email per recipient per rolling 24 hours', async () => {
    const e1 = await newEvent(); const e2 = await newEvent();
    const [u] = await pilots(1);
    expect((await claimEmailSlot({ eventId: e1, tenantId: tenant, userId: u.userId })).granted).toBe(true);
    const again = await claimEmailSlot({ eventId: e2, tenantId: tenant, userId: u.userId });
    expect(again).toMatchObject({ granted: false, denied: 'within_24h' });
    await direct.query(`UPDATE job_alert_email_attempts SET claimed_at = NOW() - INTERVAL '25 hours' WHERE user_id = $1`, [u.userId]);
    expect((await claimEmailSlot({ eventId: e2, tenantId: tenant, userId: u.userId })).granted).toBe(true);
  });

  test('a certain non-send releases its place in the caps, an unknown or open claim does not', async () => {
    const event = await newEvent();
    const users = await pilots(12);
    for (const u of users.slice(0, 10)) {
      const r = await claimEmailSlot({ eventId: event, tenantId: tenant, userId: u.userId });
      expect(r.granted).toBe(true);
    }
    const blocked = await claimEmailSlot({ eventId: event, tenantId: tenant, userId: users[10].userId });
    expect(blocked.denied).toBe('event_cap');
    await direct.query(`UPDATE job_alert_email_attempts SET outcome = 'not_sent' WHERE user_id = $1`, [users[0].userId]);
    expect((await claimEmailSlot({ eventId: event, tenantId: tenant, userId: users[10].userId })).granted).toBe(true);
    await direct.query(`UPDATE job_alert_email_attempts SET outcome = 'unknown' WHERE user_id = $1`, [users[1].userId]);
    expect((await claimEmailSlot({ eventId: event, tenantId: tenant, userId: users[11].userId })).denied).toBe('event_cap');
  });

  test('idempotency: the same event and recipient can never claim twice, and no slot survives the refusal', async () => {
    const event = await newEvent();
    const [u] = await pilots(1);
    expect((await claimEmailSlot({ eventId: event, tenantId: tenant, userId: u.userId })).granted).toBe(true);
    await direct.query(`UPDATE job_alert_email_attempts SET outcome = 'not_sent'`);   // even after a certain non-send
    const again = await claimEmailSlot({ eventId: event, tenantId: tenant, userId: u.userId });
    expect(again).toMatchObject({ granted: false, denied: 'already_attempted' });
    expect((await slots()).length).toBe(1);
  });

  test('AC-22: the platform switch, the campus mode and the runtime rule stop a claim', async () => {
    const event = await newEvent();
    const [u1, u2, u3] = await pilots(3);
    await f.setPlatformEmailSwitch(false);
    expect(await claimEmailSlot({ eventId: event, tenantId: tenant, userId: u1.userId })).toMatchObject({ granted: false, denied: 'platform_switch_off' });
    await f.setPlatformEmailSwitch(true);
    await direct.query(`UPDATE job_alert_campus_settings SET mode = 'in_app' WHERE tenant_id = $1`, [tenant]);
    expect(await claimEmailSlot({ eventId: event, tenantId: tenant, userId: u2.userId })).toMatchObject({ granted: false, denied: 'campus_mode' });
    await direct.query(`UPDATE job_alert_campus_settings SET mode = 'in_app_and_email' WHERE tenant_id = $1`, [tenant]);
    delete process.env.JOB_ALERT_EMAIL_ISOLATED_TEST;
    expect(await claimEmailSlot({ eventId: event, tenantId: tenant, userId: u3.userId })).toMatchObject({ granted: false, denied: 'runtime_not_allowed' });
    process.env.JOB_ALERT_EMAIL_ISOLATED_TEST = '1';
    expect((await slots()).length).toBe(0);
    expect((await direct.query(`SELECT COUNT(*)::int n FROM job_alert_email_attempts`)).rows[0].n).toBe(0);
  });

  test('AC-12, 13, 39: only owner-confirmed pilot recipients at their exact login address are eligible', async () => {
    const event = await newEvent();
    const claim = (u) => claimEmailSlot({ eventId: event, tenantId: tenant, userId: u.userId });

    const notOptedIn = await f.student({ tenantId: tenant }); await f.pilot(notOptedIn.userId, { enabled: false });
    expect(await claim(notOptedIn)).toMatchObject({ granted: false, denied: 'email_not_enabled' });

    const noPilot = await f.student({ tenantId: tenant });
    await direct.query(`INSERT INTO job_alert_user_prefs (user_id, email_enabled) VALUES ($1, true)`, [noPilot.userId]);
    expect(await claim(noPilot)).toMatchObject({ granted: false, denied: 'not_pilot' });

    const noPrefs = await f.student({ tenantId: tenant });
    expect(await claim(noPrefs)).toMatchObject({ granted: false, denied: 'email_not_enabled' });

    const changed = await f.student({ tenantId: tenant }); await f.pilot(changed.userId);
    await direct.query(`UPDATE users SET email = $2 WHERE id = $1`, [changed.userId, 'moved-address@example.test']);
    expect(await claim(changed)).toMatchObject({ granted: false, denied: 'not_pilot' });   // a changed login email cannot bypass the pilot

    const differentComm = await f.student({ tenantId: tenant, communicationEmail: 'other-inbox@example.test' }); await f.pilot(differentComm.userId);
    expect(await claim(differentComm)).toMatchObject({ granted: false, denied: 'communication_address_differs' });

    const sameComm = await f.student({ tenantId: tenant, communicationEmail: 'SAME-CASE@example.test', email: 'same-case@example.test' }); await f.pilot(sameComm.userId);
    expect((await claim(sameComm)).granted).toBe(true);

    const demo = await f.student({ tenantId: tenant, email: 'arjun.verma@iitm.edu' }); await f.pilot(demo.userId);
    expect(await claim(demo)).toMatchObject({ granted: false, denied: 'demo_or_bounce_address' });

    const inactive = await f.student({ tenantId: tenant, active: false }); await f.pilot(inactive.userId);
    expect(await claim(inactive)).toMatchObject({ granted: false, denied: 'account_inactive' });

    const archived = await f.student({ tenantId: tenant, profileArchived: true }); await f.pilot(archived.userId);
    expect(await claim(archived)).toMatchObject({ granted: false, denied: 'profile_inactive' });

    const unverified = await f.student({ tenantId: tenant, emailVerified: false }); await f.pilot(unverified.userId);
    expect(await claim(unverified)).toMatchObject({ granted: false, denied: 'email_not_verified' });

    // only the one eligible recipient reserved anything
    expect((await slots()).length).toBe(1);
  });

  test('the address handed back by the claim is the exact login address that was validated', async () => {
    const event = await newEvent();
    const [u] = await pilots(1);
    const r = await claimEmailSlot({ eventId: event, tenantId: tenant, userId: u.userId });
    expect(r.address).toBe(u.email);
  });
});
