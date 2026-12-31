/**
 * The post-response email job, through the real claim and the real mailer with a captured provider.
 * AC-22, 23, 37, 38, 41 and safeguards 2 and 5. Isolated Postgres only, --runInBand --forceExit.
 */
const safety = require('./helpers/mailSafety');
const { ENABLED, createSuiteDb, dropSuiteDb, openDirect } = require('./helpers/isolatedDb');
const { makeFixtures } = require('./helpers/fixtures');
const { makeEmailFixtures, sleep } = require('./helpers/emailFixtures');

jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());
jest.mock('@react-email/render', () => require('./helpers/mailSafety').renderMock());

const d = ENABLED ? describe : describe.skip;

d('job-alert email job', () => {
  jest.setTimeout(120000);
  let suite; let direct; let f; let e; let runEmailJob; let sendJobAlertNotice; let claimEmailSlot;

  beforeAll(async () => {
    suite = await createSuiteDb();
    process.env.DATABASE_URL = suite.url;
    safety.installMailSafety();
    process.env.JOB_ALERT_EMAIL_ISOLATED_TEST = '1';
    direct = await openDirect(suite.name);
    f = makeFixtures(direct);
    e = makeEmailFixtures(f, direct);
    ({ runEmailJob } = require('@/lib/jobAlerts/emailJob'));
    ({ sendJobAlertNotice } = require('@/lib/email/sendJobAlertNotice'));
    ({ claimEmailSlot } = require('@/lib/jobAlerts/claim'));
    await e.init();
  });
  afterAll(async () => {
    delete process.env.JOB_ALERT_EMAIL_ISOLATED_TEST;
    await direct.end();
    await dropSuiteDb(suite.name);
  });
  beforeEach(async () => { safety.reset(); await e.reset(); });
  afterEach(() => safety.assertNoRealMail());

  const run = (eventId, users, deps) => runEmailJob({ eventId, tenantId: e.tenant, userIds: users.map((u) => u.userId), deps });
  const timeoutError = () => Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' });

  test('sends one generic email per recipient to the exact login address, once, and logs it', async () => {
    const ev = await e.event();
    const users = await e.pilots(3);
    const summary = await run(ev, users);
    expect(summary).toMatchObject({ attempted: 3, sent: 3, unknown: 0, notSent: 0, stopped: null });
    expect(safety.state.provider.map((c) => String(c.to)).sort()).toEqual(users.map((u) => u.email).sort());
    const mail = safety.state.provider[0];
    expect(mail.subject).toBe('You have new alerts on PlacementHub');
    expect(mail.html).toContain('https://app.example.test/dashboard/alerts');
    expect(mail.html + mail.text).not.toMatch(/Posting|Company|CGPA|zepto/i);              // generic, no vendor name
    expect((await e.attempts()).every((a) => a.outcome === 'sent')).toBe(true);
    expect((await e.slots()).length).toBe(0);                                              // the sent log row now counts, slot released
    expect((await e.logs()).filter((l) => l.status === 'sent' && l.context === 'job_alert_notice').length).toBe(3);
  });

  test('AC-37: running the job twice, or retrying the function, sends nothing more', async () => {
    const ev = await e.event();
    const users = await e.pilots(3);
    await run(ev, users);
    const second = await run(ev, users);
    expect(second.stopped).toBe('already_started');
    expect(safety.state.provider.length).toBe(3);
    // even if the start marker were cleared, the unique attempt key stops a repeated claim
    await direct.query(`UPDATE job_alert_events SET email_job_started_at = NULL`);
    const third = await run(ev, users);
    expect(third.attempted).toBe(0);
    expect(third.skipped.already_attempted || third.skipped.within_24h).toBeGreaterThan(0);
    expect(safety.state.provider.length).toBe(3);
  });

  test('AC-23: a provider timeout is one attempt, never retried, never sent through SMTP, and stays counted', async () => {
    safety.state.behaviour = () => { throw timeoutError(); };
    const ev = await e.event();
    const users = await e.pilots(5);
    const summary = await run(ev, users);
    expect(safety.state.smtpTransports).toBe(0);
    expect(safety.state.smtpCalls).toBe(0);
    expect(summary.unknown).toBe(3);                    // the circuit breaker stops after 3 consecutive failures
    expect(summary.stopped).toBe('circuit_open');
    expect(safety.state.provider.length).toBe(3);       // one provider call per attempt, no second call
    const attempts = await e.attempts();
    expect(attempts.length).toBe(3);
    expect(attempts.every((a) => a.outcome === 'unknown')).toBe(true);
    expect((await e.slots()).filter((s) => s.state === 'counted').length).toBe(3);   // capacity is NOT released
    // the unknown attempt still counts in the 24 h window, so a retry is refused there first...
    const retry = await claimEmailSlot({ eventId: ev, tenantId: e.tenant, userId: users[0].userId });
    expect(retry).toMatchObject({ granted: false, denied: 'within_24h' });
    // ...and even with the window out of the way, the unique (event, recipient) key refuses it
    await direct.query(`UPDATE job_alert_email_attempts SET claimed_at = NOW() - INTERVAL '30 hours'`);
    const retry2 = await claimEmailSlot({ eventId: ev, tenantId: e.tenant, userId: users[0].userId });
    expect(retry2).toMatchObject({ granted: false, denied: 'already_attempted' });
    expect(safety.state.provider.length).toBe(3);
  });

  test('a certain failure is a non-send: the slot is released and SMTP is still not used', async () => {
    safety.state.behaviour = () => { throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }); };
    const ev = await e.event();
    const users = await e.pilots(1);
    const summary = await run(ev, users);
    expect(summary.notSent).toBe(1);
    expect((await e.attempts())[0].outcome).toBe('not_sent');
    expect((await e.slots()).length).toBe(0);
    expect(safety.state.smtpCalls).toBe(0);
  });

  test('FR-34: an unconfigured provider skips and stops the job, with no SMTP', async () => {
    safety.state.configured = false;
    const ev = await e.event();
    const users = await e.pilots(2);
    const summary = await run(ev, users);
    expect(safety.state.provider.length).toBe(0);
    expect(safety.state.smtpTransports).toBe(0);
    expect(summary.attempted).toBeLessThanOrEqual(1);
    expect(['provider_not_configured', 'revalidation_provider_not_configured']).toContain(summary.stopped || Object.keys(summary.skipped)[0]);
    expect((await e.slots()).length).toBe(0);
  });

  test('safeguard 2: a hung provider request is cancelled at the cap, counted unknown, and no late send starts', async () => {
    safety.state.behaviour = (call) => new Promise((_, reject) => {
      call.signal.addEventListener('abort', () => reject(Object.assign(new Error('canceled'), { code: 'ERR_CANCELED' })));
    });
    const ev = await e.event();
    const users = await e.pilots(1);
    const t0 = Date.now();
    const summary = await run(ev, users, { sendCapMs: 150 });
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(summary.unknown).toBe(1);
    expect((await e.attempts())[0].outcome).toBe('unknown');
    expect((await e.slots()).filter((s) => s.state === 'counted').length).toBe(1);
    expect(safety.state.provider[0].signal.aborted).toBe(true);                       // the request itself was cancelled
    await sleep(400);
    expect(safety.state.provider.length).toBe(1);                                      // nothing started later
    expect((await e.attempts()).length).toBe(1);
  });

  test('safeguard 2: when the mailer is stuck, the backstop still moves on, and the attempt stays unknown', async () => {
    const ev = await e.event();
    const users = await e.pilots(1);
    const summary = await run(ev, users, { sendCapMs: 30, backstopExtraMs: 30, sendNotice: () => new Promise(() => {}) });
    expect(summary.unknown).toBe(1);
    const a = (await e.attempts())[0];
    expect(a).toMatchObject({ outcome: 'unknown', reason: 'send_cap' });
    expect((await e.slots()).filter((s) => s.state === 'counted').length).toBe(1);
  });

  test('safeguard 2: a send held up before dispatch past its deadline never reaches the provider', async () => {
    const ev = await e.event();
    const users = await e.pilots(1);
    const slow = (p) => sendJobAlertNotice({
      ...p,
      deadlineAt: Date.now() + 50,
      preSendCheck: async () => { await sleep(250); return p.preSendCheck(); },
    });
    const summary = await run(ev, users, { sendNotice: slow });
    expect(safety.state.provider.length).toBe(0);
    expect((await e.attempts())[0]).toMatchObject({ outcome: 'not_sent', reason: 'deadline_passed' });
    expect(summary.notSent).toBe(1);
    expect((await e.slots()).length).toBe(0);
  });

  test('safeguard 5 and AC-22: the platform switch turned off after the first send stops the rest', async () => {
    safety.state.behaviour = async () => {
      await f.setPlatformEmailSwitch(false);          // the emergency stop is flipped while the job is running
      return { messageId: 'm', requestId: 'r', response: 'zeptomail:201', data: {} };
    };
    const ev = await e.event();
    const users = await e.pilots(4);
    const summary = await run(ev, users);
    expect(safety.state.provider.length).toBe(1);
    expect(summary.stopped).toBe('platform_switch_off');
    expect((await e.attempts()).length).toBe(1);
  });

  test('safeguard 5: re-validation immediately before dispatch stops a send after the claim (switch, mode, address)', async () => {
    const flip = (change) => async (p) => { await change(p); return sendJobAlertNotice(p); };
    // switch turned off between claim and send
    let ev = await e.event(); let users = await e.pilots(2);
    let s = await run(ev, users, { sendNotice: flip(() => f.setPlatformEmailSwitch(false)) });
    expect(safety.state.provider.length).toBe(0);
    expect(s.stopped).toBe('platform_switch_off');
    expect((await e.attempts())[0]).toMatchObject({ outcome: 'not_sent' });
    expect((await e.slots()).length).toBe(0);

    // campus switched to In-app only between claim and send
    await e.reset(); safety.reset();
    ev = await e.event(); users = await e.pilots(2);
    s = await run(ev, users, { sendNotice: flip(() => direct.query(`UPDATE job_alert_campus_settings SET mode = 'in_app' WHERE tenant_id = $1`, [e.tenant])) });
    expect(safety.state.provider.length).toBe(0);
    expect(s.stopped).toBe('campus_mode');

    // login address changed between claim and send: the pilot confirmation does not follow it
    await e.reset(); safety.reset();
    ev = await e.event(); users = await e.pilots(1);
    s = await run(ev, users, { sendNotice: flip((p) => direct.query(`UPDATE users SET email = 'changed-after-claim@example.test' WHERE id = $1`, [p.userId])) });
    expect(safety.state.provider.length).toBe(0);
    expect((await e.attempts())[0].outcome).toBe('not_sent');
    expect((await e.attempts())[0].reason).toMatch(/^revalidation_/);

    // account deactivated and opt-in withdrawn between claim and send
    await e.reset(); safety.reset();
    ev = await e.event(); users = await e.pilots(2);
    s = await run(ev, users, { sendNotice: flip((p) => direct.query(`UPDATE users SET is_active = false WHERE id = $1`, [p.userId])) });
    expect(safety.state.provider.length).toBe(0);
    await e.reset(); safety.reset();
    ev = await e.event(); users = await e.pilots(1);
    s = await run(ev, users, { sendNotice: flip((p) => direct.query(`UPDATE job_alert_user_prefs SET email_enabled = false WHERE user_id = $1`, [p.userId])) });
    expect(safety.state.provider.length).toBe(0);
    expect((await e.attempts())[0].reason).toBe('revalidation_email_not_enabled');
  });

  test('safeguard 5: a platform test redirect or an override can never move a job alert outside the pilot address', async () => {
    const ev = await e.event();
    const users = await e.pilots(1);
    // platform "Test environment" redirects every email to three fixed inboxes
    await direct.query(`UPDATE platform_settings SET settings = jsonb_set(settings, '{testEnvironment}', 'true'::jsonb) WHERE id = 1`);
    require('@/lib/platformSettings').invalidatePlatformSettingsCache();
    const s1 = await run(ev, users);
    expect(safety.state.provider.length).toBe(0);
    expect((await e.attempts())[0]).toMatchObject({ outcome: 'not_sent', reason: 'recipient_would_change' });
    expect(s1.sent).toBe(0);

    // the environment override
    await e.reset(); safety.reset();
    process.env.OUTBOUND_EMAIL_OVERRIDE = 'someone-else@example.test';
    try {
      const ev2 = await e.event(); const u2 = await e.pilots(1);
      await run(ev2, u2);
      expect(safety.state.provider.length).toBe(0);
      expect((await e.attempts())[0].reason).toBe('recipient_would_change');
    } finally {
      delete process.env.OUTBOUND_EMAIL_OVERRIDE;
    }
  });

  test('FR-33: no new recipient starts after the start limit', async () => {
    const ev = await e.event();
    const users = await e.pilots(4);
    let t = 1_000_000;
    const now = () => { const v = t; t += 7_000; return v; };       // each look at the clock is 7 s later
    const summary = await run(ev, users, { now, startLimitMs: 20_000 });
    expect(summary.stopped).toBe('time_budget');
    expect(summary.attempted).toBeLessThan(4);
    expect(summary.attempted).toBeGreaterThan(0);
  });

  test('the runtime rule: without the isolated-test flag the job does nothing', async () => {
    delete process.env.JOB_ALERT_EMAIL_ISOLATED_TEST;
    try {
      const ev = await e.event();
      const users = await e.pilots(2);
      const summary = await run(ev, users);
      expect(summary.stopped).toBe('runtime_not_allowed');
      expect(safety.state.provider.length).toBe(0);
      expect((await e.attempts()).length).toBe(0);
    } finally {
      process.env.JOB_ALERT_EMAIL_ISOLATED_TEST = '1';
    }
  });

  test('AC-30: with the capacity tables missing the job sends nothing, and a handed-over slot is refused by the mailer', async () => {
    const ev = await e.event();
    const users = await e.pilots(1);
    const queue = require('@/lib/mailQueue/queue');
    await direct.query('DROP TABLE mail_queue_logs, mail_send_slots, mail_queue CASCADE');
    queue.resetMailQueueReadiness();
    const summary = await run(ev, users);
    expect(summary.stopped).toBe('capacity_mechanism_missing');
    expect(safety.state.provider.length).toBe(0);
    const { sendMail } = require('@/lib/mailer');
    const refused = await sendMail({ to: 'a@example.test', subject: 's', text: 't', context: 'job_alert_notice', queue: { skip: true, reservedSlotId: '00000000-0000-0000-0000-000000000001' } });
    expect(refused).toEqual({ skipped: true, reason: 'capacity_mechanism_missing' });
    expect(safety.state.provider.length).toBe(0);
  });
});
