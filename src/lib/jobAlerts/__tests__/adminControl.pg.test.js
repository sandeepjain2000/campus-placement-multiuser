/**
 * Super Admin control and the user's own preference, against a real isolated database.
 * AC-12 (address rules), AC-18, AC-25, AC-30, AC-39 and safeguard 3 (skipped opportunities are visible).
 */
const safety = require('./helpers/mailSafety');
const { ENABLED, createSuiteDb, dropSuiteDb, openDirect } = require('./helpers/isolatedDb');
const { makeFixtures } = require('./helpers/fixtures');

jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());

const d = ENABLED ? describe : describe.skip;

d('job alert admin control and preferences', () => {
  jest.setTimeout(60000);
  let suite; let direct; let f; let admin; let actor; let tenant;

  beforeAll(async () => {
    suite = await createSuiteDb();
    process.env.DATABASE_URL = suite.url;
    safety.installMailSafety();
    direct = await openDirect(suite.name);
    f = makeFixtures(direct);
    admin = require('@/lib/jobAlerts/adminControl');
    actor = { id: await f.superAdmin() };
    tenant = await f.tenant('Pilot College');
  });
  afterAll(async () => { await direct.end(); await dropSuiteDb(suite.name); });
  beforeEach(() => safety.reset());
  afterEach(() => safety.assertNoRealMail());

  const gmail = (n) => `qa.alias+${n}@gmail.com`;
  const pilotStudent = (n, over = {}) => f.student({ tenantId: tenant, email: gmail(n), ...over });

  test('defaults: every campus Off, the email switch disabled, nobody in the pilot, readiness reported as booleans', async () => {
    const o = await admin.getOverview();
    expect(o.readiness).toEqual({ migration133: true, migration134: true, providerConfigured: true, runtimeEmailAllowed: false });
    expect(o.platformEmailEnabled).toBe(false);
    expect(o.pilot).toEqual([]);
    expect(o.campuses.find((c) => c.tenantId === tenant)).toMatchObject({ mode: 'off', activatedAt: null });
    expect(o.maxPilotRecipients).toBe(3);
  });

  test('AC-25: modes can be set, and are applied through the activation transaction', async () => {
    const r = await admin.applyAction({ action: 'set_mode', tenantId: tenant, mode: 'in_app' }, actor);
    expect(r.ok).toBe(true);
    expect(r.audit).toMatchObject({ action: 'JOB_ALERT_MODE', tenantId: tenant });
    const c = (await admin.getOverview()).campuses.find((x) => x.tenantId === tenant);
    expect(c.mode).toBe('in_app');
    expect(c.activatedAt).toBeTruthy();
    expect((await admin.applyAction({ action: 'set_mode', tenantId: tenant, mode: 'nonsense' }, actor)).status).toBe(400);
    expect((await admin.applyAction({ action: 'set_mode', tenantId: 'not-a-uuid', mode: 'off' }, actor)).status).toBe(400);
    expect((await admin.applyAction({ action: 'set_mode', tenantId: '00000000-0000-4000-8000-000000000000', mode: 'off' }, actor)).status).toBe(404);
    expect((await admin.applyAction({ action: 'frobnicate' }, actor)).status).toBe(400);
  });

  test('AC-30: the email switch needs the capacity and job tables and the approved provider; turning it off is always allowed', async () => {
    safety.state.configured = false;
    const refused = await admin.applyAction({ action: 'set_email_switch', enabled: true }, actor);
    expect(refused).toMatchObject({ ok: false, status: 409 });
    expect((await admin.getOverview()).platformEmailEnabled).toBe(false);
    safety.state.configured = true;
    expect((await admin.applyAction({ action: 'set_email_switch', enabled: true }, actor)).ok).toBe(true);
    expect((await admin.getOverview()).platformEmailEnabled).toBe(true);
    expect((await admin.applyAction({ action: 'set_email_switch', enabled: false }, actor)).ok).toBe(true);   // the emergency stop
    expect((await admin.getOverview()).platformEmailEnabled).toBe(false);
    // anything that is not exactly true is treated as off
    expect((await admin.applyAction({ action: 'set_email_switch', enabled: 'true' }, actor)).ok).toBe(true);
    expect((await admin.getOverview()).platformEmailEnabled).toBe(false);
  });

  test('AC-39: pilot confirmation refuses test domains, demo and bounce addresses, non-students, inactive accounts and strangers', async () => {
    const confirm = (email) => admin.applyAction({ action: 'confirm_pilot', email }, actor);
    const testDomain = await f.student({ tenantId: tenant, email: 'someone@example.test' });
    expect((await confirm('someone@example.test')).status).toBe(400);
    expect((await confirm('arjun.verma@iitm.edu')).status).toBe(400);                // a demo login
    expect((await confirm('not an email')).status).toBe(400);
    const emp = await f.employer({ tenantId: tenant });
    await direct.query(`UPDATE users SET email = 'employer.real@gmail.com' WHERE id = $1`, [emp.userId]);
    expect((await confirm('employer.real@gmail.com')).status).toBe(404);              // not a student or alumnus
    await pilotStudent(90, { active: false });
    expect((await confirm(gmail(90))).status).toBe(409);
    expect((await confirm('nobody.here@gmail.com')).status).toBe(404);
    expect(testDomain.userId).toBeTruthy();
    expect((await admin.getOverview()).pilot).toEqual([]);
  });

  test('the initial pilot is limited to three owner-confirmed recipients; the address is shown masked and never stored', async () => {
    const people = [await pilotStudent(1), await pilotStudent(2), await pilotStudent(3), await pilotStudent(4)];
    for (const p of people.slice(0, 3)) expect((await admin.applyAction({ action: 'confirm_pilot', email: p.email }, actor)).ok).toBe(true);
    const fourth = await admin.applyAction({ action: 'confirm_pilot', email: people[3].email }, actor);
    expect(fourth).toMatchObject({ ok: false, status: 409 });
    expect((await admin.applyAction({ action: 'confirm_pilot', email: people[0].email.toUpperCase() }, actor)).ok).toBe(true);   // re-confirming is fine
    const o = await admin.getOverview();
    expect(o.pilot.length).toBe(3);
    const json = JSON.stringify(o);
    for (const p of people) expect(json).not.toContain(p.email);                     // never the full address
    expect(json).not.toMatch(/[0-9a-f]{64}/);                                         // never a hash
    expect(o.pilot[0].maskedEmail).toMatch(/^q\*\*\*@gmail\.com$/);
    const stored = (await direct.query(`SELECT pilot_email_hash FROM job_alert_user_prefs WHERE user_id = $1`, [people[0].userId])).rows[0];
    expect(stored.pilot_email_hash).toBe(f.hashEmail(people[0].email));
    // removal clears the confirmation and the opt-in
    await direct.query(`UPDATE job_alert_user_prefs SET email_enabled = true WHERE user_id = $1`, [people[0].userId]);
    expect((await admin.applyAction({ action: 'remove_pilot', userId: people[0].userId }, actor)).ok).toBe(true);
    const gone = (await direct.query(`SELECT email_enabled, pilot_confirmed_at, pilot_email_hash FROM job_alert_user_prefs WHERE user_id = $1`, [people[0].userId])).rows[0];
    expect(gone).toEqual({ email_enabled: false, pilot_confirmed_at: null, pilot_email_hash: null });
    expect((await admin.applyAction({ action: 'remove_pilot', userId: people[0].userId }, actor)).status).toBe(404);
    expect((await admin.applyAction({ action: 'remove_pilot', userId: 'bad' }, actor)).status).toBe(400);
  });

  test('AC-39: a changed login email is flagged, and the confirmation no longer applies', async () => {
    const prefs = require('@/lib/jobAlerts/preferences');
    const p = await pilotStudent(20);
    await direct.query(`DELETE FROM job_alert_user_prefs`);
    expect((await admin.applyAction({ action: 'confirm_pilot', email: p.email }, actor)).ok).toBe(true);
    expect(await prefs.getUserPreferenceState(p.userId)).toMatchObject({ pilotEligible: true, emailEnabled: false });
    await direct.query(`UPDATE users SET email = 'moved.away@gmail.com' WHERE id = $1`, [p.userId]);
    expect((await admin.getOverview()).pilot[0].addressStillMatches).toBe(false);
    expect(await prefs.getUserPreferenceState(p.userId)).toEqual({ pilotEligible: false });
  });

  test('AC-18: a user can read and change only their own switch, and only inside the pilot', async () => {
    const prefs = require('@/lib/jobAlerts/preferences');
    await direct.query(`DELETE FROM job_alert_user_prefs`);
    const inPilot = await pilotStudent(30);
    const outside = await pilotStudent(31);
    await admin.applyAction({ action: 'confirm_pilot', email: inPilot.email }, actor);
    expect(await prefs.getUserPreferenceState(outside.userId)).toEqual({ pilotEligible: false });
    expect(await prefs.setUserEmailPreference(outside.userId, true)).toMatchObject({ ok: false, status: 403 });
    expect(await prefs.setUserEmailPreference(inPilot.userId, 'yes')).toMatchObject({ ok: false, status: 400 });
    expect(await prefs.setUserEmailPreference(inPilot.userId, true)).toEqual({ ok: true, emailEnabled: true });
    const st = await prefs.getUserPreferenceState(inPilot.userId);
    expect(st).toMatchObject({ pilotEligible: true, emailEnabled: true, communicationDiffers: false });
    expect(st.maskedAddress).toMatch(/^q\*\*\*@gmail\.com$/);
    // the outsider's row was never created
    expect((await direct.query(`SELECT 1 FROM job_alert_user_prefs WHERE user_id = $1`, [outside.userId])).rowCount).toBe(0);
  });

  test('the notice about a different communication email is true only when it differs', async () => {
    const prefs = require('@/lib/jobAlerts/preferences');
    await direct.query(`DELETE FROM job_alert_user_prefs`);
    const p = await pilotStudent(40, { communicationEmail: 'my.other.inbox@gmail.com' });
    await admin.applyAction({ action: 'confirm_pilot', email: p.email }, actor);
    expect((await prefs.getUserPreferenceState(p.userId)).communicationDiffers).toBe(true);
  });

  test('safeguard 3: opportunities the cutover rule skipped are listed with their reason, for the owner to see', async () => {
    const emp = await f.employer({ tenantId: tenant });
    const job = await f.posting({ employerId: emp.employerId, tenantId: tenant, status: 'approved', title: 'Omitted Internship', publishedAt: new Date(Date.now() - 20 * 86400000) });
    await f.removeCampus(job, tenant);
    await f.setMode(tenant, 'off'); await f.setMode(tenant, 'in_app');
    await f.visibility(job, tenant, 'pending');
    const { handleApproval } = require('@/lib/jobAlerts/process');
    const ap = await f.approve(job, tenant);
    await handleApproval({ tenantId: tenant, kind: 'internship', opportunityId: job, approvedAt: ap.approved_at, jobType: 'internship', title: 'Omitted Internship', deps: { after: jest.fn() } });
    const o = await admin.getOverview();
    expect(o.recentSkipped.find((s) => s.opportunityId === job)).toMatchObject({ title: 'Omitted Internship', reason: 'predates_activation', kind: 'internship', campus: 'Pilot College' });
    expect(o.campuses.find((c) => c.tenantId === tenant).events30d.skipped).toBeGreaterThan(0);
  });

  test('AC-30: with the job alert tables missing nothing can be turned on, and the emergency stop still works', async () => {
    await direct.query('DROP TABLE job_alert_email_attempts, job_alert_deliveries, job_alert_user_prefs, job_alert_events, job_alert_campus_settings CASCADE');
    const o = await admin.getOverview();
    expect(o.readiness.migration134).toBe(false);
    expect(o.campuses.every((c) => c.mode === 'off')).toBe(true);
    expect((await admin.applyAction({ action: 'set_mode', tenantId: tenant, mode: 'in_app' }, actor)).status).toBe(409);
    expect((await admin.applyAction({ action: 'set_email_switch', enabled: true }, actor)).status).toBe(409);
    expect((await admin.applyAction({ action: 'confirm_pilot', email: gmail(1) }, actor)).status).toBe(409);
    expect((await admin.applyAction({ action: 'set_email_switch', enabled: false }, actor)).ok).toBe(true);
  });
});
