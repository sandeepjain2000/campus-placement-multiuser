/**
 * The conservative cutover rule (requirements FR-31, review issue 4). One test per row of the table in design 7.3.
 * AC-2, 34, 36. Isolated Postgres only, --runInBand --forceExit.
 */
const safety = require('./helpers/mailSafety');
const { ENABLED, createSuiteDb, dropSuiteDb, openDirect } = require('./helpers/isolatedDb');
const { makeFixtures } = require('./helpers/fixtures');

jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());

const d = ENABLED ? describe : describe.skip;
const DAY = 86400000;

d('historical cutover', () => {
  jest.setTimeout(60000);
  let suite; let direct; let f; let handleApproval;
  const after = jest.fn();

  beforeAll(async () => {
    suite = await createSuiteDb();
    process.env.DATABASE_URL = suite.url;
    safety.installMailSafety();
    direct = await openDirect(suite.name);
    f = makeFixtures(direct);
    ({ handleApproval } = require('@/lib/jobAlerts/process'));
  });
  afterAll(async () => { await direct.end(); await dropSuiteDb(suite.name); });
  afterEach(() => safety.assertNoRealMail());

  async function campus() {
    const tenantId = await f.tenant();
    const emp = await f.employer({ tenantId });
    const student = await f.student({ tenantId });
    return { tenantId, emp, student };
  }
  const approve = async (c, jobId, extra = {}) => {
    const r = await f.approve(jobId, c.tenantId);
    return handleApproval({
      tenantId: c.tenantId, kind: 'internship', opportunityId: jobId, approvedAt: r.approved_at,
      jobType: 'internship', title: extra.title || 'Posting', deps: { after },
    });
  };
  const events = (tenantId) => direct.query(`SELECT opportunity_kind, status, source, counts FROM job_alert_events WHERE tenant_id = $1 ORDER BY created_at`, [tenantId]).then((r) => r.rows);
  const notes = (userId) => direct.query(`SELECT 1 FROM notifications WHERE user_id = $1`, [userId]).then((r) => r.rowCount);

  test('approved and visible at activation: baselined, and a later removal and re-approval never alerts', async () => {
    const c = await campus();
    const job = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'approved', publishedAt: new Date(Date.now() - 10 * DAY) });
    const act = await f.setMode(c.tenantId, 'in_app');
    expect(act.baseline).toBe(1);
    expect((await events(c.tenantId))[0]).toMatchObject({ status: 'baseline', source: 'activation' });
    await f.removeCampus(job, c.tenantId);
    await f.visibility(job, c.tenantId, 'pending');
    const res = await approve(c, job);
    expect(res.reason).toBe('already_known');
    expect(await notes(c.student.userId)).toBe(0);
  });

  test('approved and removed BEFORE activation, re-added and approved AFTER: skipped by the cutover rule, no duplicate possible', async () => {
    const c = await campus();
    const job = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'approved', publishedAt: new Date(Date.now() - 10 * DAY) });
    await f.removeCampus(job, c.tenantId);                       // history lost: no visibility row, nothing records the approval
    await f.setMode(c.tenantId, 'in_app');
    await f.visibility(job, c.tenantId, 'pending');             // employer adds the campus again
    const res = await approve(c, job);
    expect(res.reason).toBe('predates_activation');
    expect(await notes(c.student.userId)).toBe(0);
    expect((await events(c.tenantId)).find((e) => e.status === 'skipped').counts.reason).toBe('predates_activation');
    expect((await approve(c, job)).reason).toBe('already_known');   // and it stays skipped
  });

  test('pending at activation, approved later: alerts once', async () => {
    const c = await campus();
    const job = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'pending', publishedAt: new Date(Date.now() - 10 * DAY) });
    const act = await f.setMode(c.tenantId, 'in_app');
    expect(act.armed).toBe(1);
    const res = await approve(c, job);
    expect(res.alerted).toBe(1);
    expect(await notes(c.student.userId)).toBe(1);
  });

  test('rejected at activation, approved later: armed, alerts once', async () => {
    const c = await campus();
    const job = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'rejected' });
    await f.setMode(c.tenantId, 'in_app');
    expect((await events(c.tenantId))[0].status).toBe('armed');
    const res = await approve(c, job);
    expect(res.alerted).toBe(1);
  });

  test('published after activation: alerts once, nothing earlier is possible', async () => {
    const c = await campus();
    await f.setMode(c.tenantId, 'in_app');
    const job = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'pending' });
    const res = await approve(c, job);
    expect(res.alerted).toBe(1);
  });

  test('prior-visibility evidence skips an armed opportunity: an application by a student of the campus', async () => {
    const c = await campus();
    const job = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'pending' });
    await direct.query(`INSERT INTO program_applications (student_id, job_id, status, is_deleted) VALUES ($1, $2, 'applied', true)`, [c.student.studentId, job]);
    await f.setMode(c.tenantId, 'in_app');
    const res = await approve(c, job);
    expect(res.reason).toBe('prior_visibility_evidence');
    expect(await notes(c.student.userId)).toBe(0);
    expect((await events(c.tenantId))[0]).toMatchObject({ status: 'skipped' });
  });

  test('prior-visibility evidence: a surviving legacy broadcast alert with the same title', async () => {
    const c = await campus();
    const job = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'pending', title: 'Data Intern' });
    await direct.query(`INSERT INTO notifications (user_id, title, message, type, created_at) VALUES ($1, 'New internship: Data Intern', 'x', 'drive', NOW() - INTERVAL '3 days')`, [c.student.userId]);
    await f.setMode(c.tenantId, 'in_app');
    const res = await approve(c, job, { title: 'Data Intern' });
    expect(res.reason).toBe('prior_visibility_evidence');
    expect(await notes(c.student.userId)).toBe(1);               // only the old one
  });

  test('prior-visibility evidence: a Not interested mark or a saved draft', async () => {
    for (const kind of ['hide', 'draft']) {
      const c = await campus();
      const job = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'pending' });
      if (kind === 'hide') await direct.query(`INSERT INTO student_opportunity_exclusions (student_id, opportunity_kind, job_id) VALUES ($1, 'internship', $2)`, [c.student.studentId, job]);
      else await direct.query(`INSERT INTO student_application_drafts (student_id, job_id) VALUES ($1, $2)`, [c.student.studentId, job]);
      await f.setMode(c.tenantId, 'in_app');
      expect((await approve(c, job)).reason).toBe('prior_visibility_evidence');
    }
  });

  test('an approval stamped earlier than the activation time is ignored', async () => {
    const c = await campus();
    const job = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'pending' });
    const early = await f.approve(job, c.tenantId);             // approved first...
    await f.setMode(c.tenantId, 'in_app');                      // ...activation after (it will have snapshotted it as baseline)
    await direct.query(`DELETE FROM job_alert_events WHERE tenant_id = $1`, [c.tenantId]);   // even without the snapshot row
    const res = await handleApproval({ tenantId: c.tenantId, kind: 'internship', opportunityId: job, approvedAt: early.approved_at, jobType: 'internship', title: 'Posting', deps: { after } });
    expect(res.reason).toBe('approved_before_activation');
    expect(await notes(c.student.userId)).toBe(0);
  });

  test('drives: pending at activation and created after both alert; one approved earlier never does', async () => {
    const c = await campus();
    const pending = await f.drive({ tenantId: c.tenantId, employerId: c.emp.employerId, status: 'requested' });
    const earlier = await f.drive({ tenantId: c.tenantId, employerId: c.emp.employerId, status: 'approved' });
    await f.setMode(c.tenantId, 'in_app');
    const evs = await events(c.tenantId);
    expect(evs.filter((e) => e.opportunity_kind === 'drive').map((e) => e.status).sort()).toEqual(['armed', 'baseline']);
    const a1 = await f.approveDrive(pending.id);
    expect((await handleApproval({ tenantId: c.tenantId, kind: 'drive', opportunityId: pending.id, approvedAt: a1.approved_at, title: 'D', deps: { after } })).alerted).toBe(1);
    const a2 = await f.approveDrive(earlier.id);
    expect((await handleApproval({ tenantId: c.tenantId, kind: 'drive', opportunityId: earlier.id, approvedAt: a2.approved_at, title: 'D', deps: { after } })).reason).toBe('already_known');
    const later = await f.drive({ tenantId: c.tenantId, employerId: c.emp.employerId, status: 'requested' });
    const a3 = await f.approveDrive(later.id);
    expect((await handleApproval({ tenantId: c.tenantId, kind: 'drive', opportunityId: later.id, approvedAt: a3.approved_at, title: 'D', deps: { after } })).alerted).toBe(1);
  });

  test('AC-36: Off to On to Off to On rebuilds the snapshot, and what was approved while Off never alerts', async () => {
    const c = await campus();
    const job = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'pending' });
    await f.setMode(c.tenantId, 'in_app');
    expect((await events(c.tenantId))[0].status).toBe('armed');
    await f.setMode(c.tenantId, 'off');
    await f.approve(job, c.tenantId);                           // approved while Off: the legacy path handles it
    await f.setMode(c.tenantId, 'in_app_and_email');
    const ev = await events(c.tenantId);
    expect(ev.length).toBe(1);
    expect(ev[0].status).toBe('baseline');                     // the stale 'armed' row was replaced
    // switching between On modes changes nothing else
    const before = (await direct.query(`SELECT activated_at FROM job_alert_campus_settings WHERE tenant_id = $1`, [c.tenantId])).rows[0].activated_at;
    await f.setMode(c.tenantId, 'in_app');
    const afterRow = (await direct.query(`SELECT mode, activated_at FROM job_alert_campus_settings WHERE tenant_id = $1`, [c.tenantId])).rows[0];
    expect(afterRow.mode).toBe('in_app');
    expect(new Date(afterRow.activated_at).getTime()).toBe(new Date(before).getTime());
    expect((await events(c.tenantId)).length).toBe(1);
    // a re-approval after removal produces nothing
    await f.removeCampus(job, c.tenantId);
    await f.visibility(job, c.tenantId, 'pending');
    expect((await approve(c, job)).reason).toBe('already_known');
    expect(await notes(c.student.userId)).toBe(0);
  });

  test('AC-2: activating a campus creates no alert and no notification for anything earlier', async () => {
    const c = await campus();
    await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, status: 'approved' });
    await f.drive({ tenantId: c.tenantId, employerId: c.emp.employerId, status: 'approved' });
    await f.setMode(c.tenantId, 'in_app_and_email');
    expect(await notes(c.student.userId)).toBe(0);
    expect(await f.count(`SELECT COUNT(*)::int n FROM job_alert_deliveries WHERE user_id = $1`, [c.student.userId])).toBe(0);
    expect(await f.count(`SELECT COUNT(*)::int n FROM job_alert_email_attempts WHERE user_id = $1`, [c.student.userId])).toBe(0);
    expect(safety.state.provider.length).toBe(0);
  });
});
