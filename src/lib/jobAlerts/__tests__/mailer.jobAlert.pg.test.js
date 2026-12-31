/**
 * Mailer behaviour: the job-alert context is strict, every other context is unchanged (safeguard 8).
 * Isolated Postgres only, --runInBand --forceExit. Provider and SMTP are both captured, never real.
 */
const safety = require('./helpers/mailSafety');
const { ENABLED, createSuiteDb, dropSuiteDb, openDirect } = require('./helpers/isolatedDb');

jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());

const d = ENABLED ? describe : describe.skip;

d('mailer: job-alert context versus every other context', () => {
  jest.setTimeout(60000);
  let suite; let direct; let sendMail; let mailPolicy; let queue;

  beforeAll(async () => {
    suite = await createSuiteDb();
    process.env.DATABASE_URL = suite.url;
    safety.installMailSafety();
    direct = await openDirect(suite.name);
    ({ sendMail } = require('@/lib/mailer'));
    ({ mailPolicy } = require('@/lib/mailQueue/policy'));
    queue = require('@/lib/mailQueue/queue');
  });
  afterAll(async () => {
    await direct.end();
    await dropSuiteDb(suite.name);
  });
  beforeEach(async () => {
    safety.reset();
    await direct.query('DELETE FROM mail_send_slots');
    await direct.query('DELETE FROM mail_delivery_logs');
    process.env.SMTP_DAILY_SEND_LIMIT = '30';
  });
  afterEach(() => {
    for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM']) delete process.env[k];
    safety.assertNoRealMail();
  });

  const slotRows = async () => (await direct.query('SELECT state FROM mail_send_slots')).rows;
  const timeout = () => Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' });

  test('policy: only the job-alert context carries the strict flags', () => {
    expect(mailPolicy('job_alert_notice')).toMatchObject({
      priority: 70, queueable: false, queueOnFailure: false,
      noSmtpFallback: true, requireZepto: true, keepSlotOnUncertain: true, exactRecipientOnly: true,
    });
    for (const c of ['password_reset', 'email_verification', 'student_formal_offer', 'college_bulk_student_notify', 'unspecified']) {
      expect(mailPolicy(c)).toMatchObject({ noSmtpFallback: false, requireZepto: false, keepSlotOnUncertain: false, exactRecipientOnly: false });
    }
    expect(mailPolicy('password_reset').priority).toBe(10);
    expect(mailPolicy('email_verification').priority).toBe(15);
  });

  test('another context still falls back to SMTP after a provider failure, as before', async () => {
    process.env.SMTP_HOST = 'smtp.example.test'; process.env.SMTP_USER = 'u'; process.env.SMTP_PASS = 'p'; process.env.EMAIL_FROM = 'noreply@example.test';
    safety.state.behaviour = () => { throw timeout(); };
    await expect(sendMail({ to: 'person@example.test', subject: 's', text: 't', context: 'student_application_submitted' })).rejects.toThrow('SMTP must not be used in tests');
    expect(safety.state.provider.length).toBe(1);
    expect(safety.state.smtpCalls).toBe(1);                         // the existing fallback is untouched
    safety.state.smtpCalls = 0;                                      // expected here, so the harness assertion is not tripped
  });

  test('another context releases its slot after an uncertain error, exactly as before', async () => {
    safety.state.behaviour = () => { throw timeout(); };
    await expect(sendMail({ to: 'person@example.test', subject: 's', text: 't', context: 'student_application_submitted', queue: { skip: true } })).rejects.toBeTruthy();
    expect((await slotRows()).length).toBe(0);
  });

  test('the job-alert context never touches SMTP, and an uncertain error keeps its handed-over slot counted', async () => {
    process.env.SMTP_HOST = 'smtp.example.test'; process.env.SMTP_USER = 'u'; process.env.SMTP_PASS = 'p'; process.env.EMAIL_FROM = 'noreply@example.test';
    const slot = await queue.reserveSlot('job_alert_notice', { ceiling: 15, state: 'counted' });
    expect(slot.granted).toBe(true);
    safety.state.behaviour = () => { throw timeout(); };
    await expect(sendMail({
      to: 'person@example.test', subject: 's', text: 't', context: 'job_alert_notice', skipCommunicationRouting: true,
      queue: { skip: true, reservedSlotId: slot.slotId },
    })).rejects.toBeTruthy();
    expect(safety.state.provider.length).toBe(1);
    expect(safety.state.smtpTransports).toBeGreaterThanOrEqual(0);
    expect(safety.state.smtpCalls).toBe(0);                          // no fallback, even though SMTP was configured
    expect((await slotRows()).map((r) => r.state)).toEqual(['counted']);
  });

  test('a certain failure releases the job-alert slot', async () => {
    const slot = await queue.reserveSlot('job_alert_notice', { ceiling: 15, state: 'counted' });
    safety.state.behaviour = () => { throw Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }); };
    await expect(sendMail({ to: 'p@example.test', subject: 's', text: 't', context: 'job_alert_notice', skipCommunicationRouting: true, queue: { skip: true, reservedSlotId: slot.slotId } })).rejects.toBeTruthy();
    expect((await slotRows()).length).toBe(0);
  });

  test('a handed-over slot is not reserved a second time', async () => {
    const slot = await queue.reserveSlot('job_alert_notice', { ceiling: 15, state: 'counted' });
    const res = await sendMail({ to: 'p@example.test', subject: 's', text: 't', context: 'job_alert_notice', skipCommunicationRouting: true, queue: { skip: true, reservedSlotId: slot.slotId } });
    expect(res.sent).toBe(true);
    expect((await slotRows()).length).toBe(0);          // one slot reserved, released once, never doubled
  });

  test('the job-alert context refuses to leave through any transport but the approved provider', async () => {
    safety.state.configured = false;
    process.env.SMTP_HOST = 'smtp.example.test'; process.env.SMTP_USER = 'u'; process.env.SMTP_PASS = 'p'; process.env.EMAIL_FROM = 'noreply@example.test';
    const res = await sendMail({ to: 'p@example.test', subject: 's', text: 't', context: 'job_alert_notice', skipCommunicationRouting: true, queue: { skip: true } });
    expect(res).toEqual({ skipped: true, reason: 'provider_not_configured' });
    expect(safety.state.smtpCalls).toBe(0);
    expect(safety.state.provider.length).toBe(0);
  });

  test('the job-alert context never goes to a different recipient than the one it was given', async () => {
    const res = await sendMail({ to: 'arjun.verma@iitm.edu', subject: 's', text: 't', context: 'job_alert_notice', skipCommunicationRouting: true, queue: { skip: true } });
    expect(res.reason).toBe('recipient_would_change');       // the demo-address guard would have rewritten it
    expect(safety.state.provider.length).toBe(0);
  });

  test('send-time guards: aborted, past deadline and a failed revalidation never reach the provider', async () => {
    const ac = new AbortController(); ac.abort();
    const base = { to: 'p@example.test', subject: 's', text: 't', context: 'job_alert_notice', skipCommunicationRouting: true };
    expect((await sendMail({ ...base, queue: { skip: true, abortSignal: ac.signal } })).reason).toBe('send_aborted');
    expect((await sendMail({ ...base, queue: { skip: true, deadlineAt: Date.now() - 1 } })).reason).toBe('deadline_passed');
    expect((await sendMail({ ...base, queue: { skip: true, preSendCheck: async () => ({ ok: false, reason: 'platform_switch_off' }) } })).reason).toBe('revalidation_platform_switch_off');
    expect((await sendMail({ ...base, queue: { skip: true, preSendCheck: async () => { throw new Error('x'); } } })).reason).toBe('revalidation_error');
    expect(safety.state.provider.length).toBe(0);
  });

  test('existing contexts keep their priority handling when job-alert slots are present', async () => {
    // fill to the ceiling with job-alert slots: ordinary mail is unaffected until the overall limit
    for (let i = 0; i < 15; i += 1) expect((await queue.reserveSlot('job_alert_notice', { ceiling: 15, state: 'counted' })).granted).toBe(true);
    expect((await queue.reserveSlot('job_alert_notice', { ceiling: 15, state: 'counted' })).granted).toBe(false);
    const reset = await queue.reserveSlot('password_reset');
    expect(reset.granted).toBe(true);
    const res = await sendMail({ to: 'p@example.test', subject: 's', text: 't', context: 'password_reset' });
    expect(res.sent).toBe(true);
  });
});
