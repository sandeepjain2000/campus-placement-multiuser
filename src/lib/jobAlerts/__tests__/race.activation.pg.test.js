/**
 * Activation versus approval races (review issue 4, AC-35). The activation transaction is paused at fixed points
 * through its test seams while an approval commits on a separate connection.
 * Isolated Postgres only, --runInBand --forceExit.
 */
const safety = require('./helpers/mailSafety');
const { ENABLED, createSuiteDb, dropSuiteDb, openDirect } = require('./helpers/isolatedDb');
const { makeFixtures } = require('./helpers/fixtures');

jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());

const d = ENABLED ? describe : describe.skip;

d('activation versus approval races', () => {
  jest.setTimeout(60000);
  let suite; let direct; let approver; let f; let handleApproval; let notifyStudentsListingApproved;
  const after = jest.fn();

  beforeAll(async () => {
    suite = await createSuiteDb();
    process.env.DATABASE_URL = suite.url;
    safety.installMailSafety();
    direct = await openDirect(suite.name);
    approver = await openDirect(suite.name);           // a separate connection, as a second server instance would be
    f = makeFixtures(direct);
    ({ handleApproval } = require('@/lib/jobAlerts/process'));
    ({ notifyStudentsListingApproved } = require('@/lib/jobPostingCollegeApproval'));
  });
  afterAll(async () => { await approver.end(); await direct.end(); await dropSuiteDb(suite.name); });
  afterEach(() => safety.assertNoRealMail());

  async function campus() {
    const tenantId = await f.tenant();
    const emp = await f.employer({ tenantId });
    const student = await f.student({ tenantId });
    const job = await f.posting({ employerId: emp.employerId, tenantId, status: 'pending', publishedAt: new Date(Date.now() - 5 * 86400000) });
    return { tenantId, emp, student, job };
  }
  /** The college approval, committed on the other connection. */
  const commitApproval = async (c) => (await approver.query(
    `UPDATE job_posting_visibility SET college_status = 'approved', approved_at = NOW() WHERE job_id = $1 AND tenant_id = $2 RETURNING approved_at`,
    [c.job, c.tenantId],
  )).rows[0].approved_at;
  const hook = (c, approvedAt, extra = {}) => handleApproval({
    tenantId: c.tenantId, kind: 'internship', opportunityId: c.job, approvedAt, jobType: 'internship', title: 'Posting',
    legacy: () => notifyStudentsListingApproved(null, { tenantId: c.tenantId, title: 'Posting', jobType: 'internship', companyName: 'Co' }),
    deps: { after }, ...extra,
  });
  const notes = (userId) => direct.query(`SELECT 1 FROM notifications WHERE user_id = $1`, [userId]).then((r) => r.rowCount);
  const eventStatus = async (c) => (await direct.query(`SELECT status FROM job_alert_events WHERE tenant_id = $1`, [c.tenantId])).rows.map((r) => r.status);

  test('A: the approval commits BEFORE the snapshot reads: baselined, the later hook finds it known, no alert', async () => {
    const c = await campus();
    let approvedAt;
    await f.setMode(c.tenantId, 'in_app', { beforeSnapshot: async () => { approvedAt = await commitApproval(c); } });
    expect(await eventStatus(c)).toEqual(['baseline']);
    const res = await hook(c, approvedAt);
    expect(res.reason).toBe('already_known');
    expect(await notes(c.student.userId)).toBe(0);
  });

  test('B: the approval commits AFTER the snapshot but BEFORE the activation time: ignored, no alert', async () => {
    const c = await campus();
    let approvedAt;
    await f.setMode(c.tenantId, 'in_app', { afterSnapshot: async () => { approvedAt = await commitApproval(c); } });
    expect(await eventStatus(c)).toEqual(['armed']);           // the snapshot saw it pending
    const res = await hook(c, approvedAt);
    expect(res.reason).toBe('approved_before_activation');
    expect(await notes(c.student.userId)).toBe(0);
    expect(await eventStatus(c)).toEqual(['skipped']);
  });

  test('C: the approval commits after activation: the armed opportunity alerts once', async () => {
    const c = await campus();
    await f.setMode(c.tenantId, 'in_app');
    const approvedAt = await commitApproval(c);
    const res = await hook(c, approvedAt);
    expect(res.alerted).toBe(1);
    expect(await notes(c.student.userId)).toBe(1);
  });

  test('D: the hook reads the setting just BEFORE activation commits: legacy path, no new event, no duplicate later', async () => {
    const c = await campus();
    let legacyResult;
    let approvedAt;
    await f.setMode(c.tenantId, 'in_app', {
      afterSnapshot: async () => {
        approvedAt = await commitApproval(c);
        legacyResult = await hook(c, approvedAt);              // runs while the activation transaction is still open
      },
    });
    expect(legacyResult.path).toBe('legacy');                  // the setting was still Off to this reader
    expect(await notes(c.student.userId)).toBe(1);             // the old broadcast, exactly once
    const again = await hook(c, approvedAt);                   // a retry after activation committed
    expect(again.alerted || 0).toBe(0);                        // approved_at predates activated_at: ignored
    expect(await notes(c.student.userId)).toBe(1);
  });

  test('E: two activations at once serialise on the settings row and never duplicate the snapshot', async () => {
    const c = await campus();
    const [a, b] = await Promise.all([f.setMode(c.tenantId, 'in_app'), f.setMode(c.tenantId, 'in_app_and_email')]);
    const snaps = [a, b].filter((r) => r.armed > 0 || r.baseline > 0);
    expect(snaps.length).toBe(1);                              // only the first one took the snapshot
    expect(await eventStatus(c)).toEqual(['armed']);
    const row = (await direct.query(`SELECT mode, activated_at FROM job_alert_campus_settings WHERE tenant_id = $1`, [c.tenantId])).rows[0];
    expect(['in_app', 'in_app_and_email']).toContain(row.mode);
    expect(row.activated_at).toBeTruthy();
  });

  test('G: remove, re-add and re-approve after activation: one alert in total', async () => {
    const c = await campus();
    await f.setMode(c.tenantId, 'in_app');
    expect((await hook(c, await commitApproval(c))).alerted).toBe(1);
    await direct.query(`DELETE FROM job_posting_visibility WHERE job_id = $1 AND tenant_id = $2`, [c.job, c.tenantId]);
    await direct.query(`INSERT INTO job_posting_visibility (job_id, tenant_id, college_status) VALUES ($1, $2, 'pending')`, [c.job, c.tenantId]);
    expect((await hook(c, await commitApproval(c))).reason).toBe('already_known');
    expect(await notes(c.student.userId)).toBe(1);
  });

  test('H: two simultaneous approval requests for one opportunity create one alert', async () => {
    const c = await campus();
    await f.setMode(c.tenantId, 'in_app');
    const approvedAt = await commitApproval(c);
    const [x, y] = await Promise.all([hook(c, approvedAt), hook(c, approvedAt)]);
    expect((x.alerted || 0) + (y.alerted || 0)).toBe(1);
    expect(await notes(c.student.userId)).toBe(1);
  });
});
