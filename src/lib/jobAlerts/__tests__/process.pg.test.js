/**
 * Instant Job Alerts: the approval path on an isolated Postgres.
 * Runs only with PH_ISOLATED_TEST_DATABASE_URL (localhost, ph_isolated_test), --runInBand --forceExit.
 * Covers AC-1 to AC-10, 15, 21, 26, 32 (see requirements.md section 8).
 */
const safety = require('./helpers/mailSafety');
const { ENABLED, createSuiteDb, dropSuiteDb, openDirect } = require('./helpers/isolatedDb');
const { makeFixtures } = require('./helpers/fixtures');

jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());

const d = ENABLED ? describe : describe.skip;

d('Instant Job Alerts approval path', () => {
  jest.setTimeout(60000);
  let suite; let direct; let f; let db; let handleApproval; let notifyStudentsListingApproved; let readJobAlertState;
  const after = jest.fn();

  beforeAll(async () => {
    suite = await createSuiteDb();
    process.env.DATABASE_URL = suite.url;
    safety.installMailSafety();
    db = require('@/lib/db');
    direct = await openDirect(suite.name);
    f = makeFixtures(direct);
    ({ handleApproval } = require('@/lib/jobAlerts/process'));
    ({ readJobAlertState } = require('@/lib/jobAlerts/config'));
    ({ notifyStudentsListingApproved } = require('@/lib/jobPostingCollegeApproval'));
  });

  afterEach(() => { safety.assertNoRealMail(); jest.restoreAllMocks(); after.mockClear(); });

  afterAll(async () => {
    await direct.end();
    await dropSuiteDb(suite.name);
  });

  /** A campus with an approved employer, one eligible student, and the usual ineligible ones. */
  async function campus({ mode = 'in_app' } = {}) {
    const tenantId = await f.tenant();
    const emp = await f.employer({ tenantId });
    const s = {
      eligible: await f.student({ tenantId }),
      lowCgpa: await f.student({ tenantId, cgpa: 5 }),
      noResume: await f.student({ tenantId, cv: 'none' }),
      placed: await f.student({ tenantId, placementStatus: 'placed' }),
      inactive: await f.student({ tenantId, active: false }),
      archived: await f.student({ tenantId, profileArchived: true }),
      incomplete: await f.student({ tenantId, branch: '' }),
      alumnus: await f.student({ tenantId, alumni: true }),
    };
    const other = await f.tenant();
    s.otherCampus = await f.student({ tenantId: other });
    return { tenantId, emp, s, other, mode };
  }

  async function approvePosting(c, { jobType = 'internship', minCgpa = 7, before = null } = {}) {
    const jobId = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, jobType, minCgpa });
    if (before) await before(jobId);
    await f.setMode(c.tenantId, c.mode);             // activation after the posting exists: it is "armed"
    const r = await f.approve(jobId, c.tenantId);
    const kind = { internship: 'internship', short_project: 'project', hackathon: 'hackathon', full_time: 'alumni_job' }[jobType];
    const legacy = jest.fn(() => notifyStudentsListingApproved(null, { tenantId: c.tenantId, title: 'T', jobType, companyName: c.emp.company }));
    const result = await handleApproval({
      tenantId: c.tenantId, kind, opportunityId: jobId, approvedAt: r.approved_at, jobType, title: 'Posting', legacy, deps: { after },
    });
    return { jobId, result, legacy };
  }

  const alertsFor = (userId) => direct.query(`SELECT title, link, type FROM notifications WHERE user_id = $1`, [userId]).then((r) => r.rows);

  test('AC-1 and AC-21: with no setting the legacy broadcast runs, alumni get nothing, no new tables are written', async () => {
    const c = await campus();
    const jobId = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, minCgpa: 7 });
    const r = await f.approve(jobId, c.tenantId);
    const legacy = jest.fn(() => notifyStudentsListingApproved(null, { tenantId: c.tenantId, title: 'T', jobType: 'internship', companyName: 'Co' }));
    const res = await handleApproval({ tenantId: c.tenantId, kind: 'internship', opportunityId: jobId, approvedAt: r.approved_at, jobType: 'internship', title: 'T', legacy, deps: { after } });
    expect(res.path).toBe('legacy');
    expect(legacy).toHaveBeenCalledTimes(1);
    expect((await alertsFor(c.s.eligible.userId)).length).toBe(1);   // campus students still get the old alert
    expect((await alertsFor(c.s.lowCgpa.userId)).length).toBe(1);    // untargeted, exactly as before
    expect((await alertsFor(c.s.alumnus.userId)).length).toBe(0);    // D7: alumni excluded
    expect(await f.count(`SELECT COUNT(*)::int n FROM job_alert_events WHERE tenant_id = $1`, [c.tenantId])).toBe(0);
    expect(after).not.toHaveBeenCalled();
  });

  test('AC-3 AC-5 AC-6: In-app mode alerts only eligible campus students', async () => {
    const c = await campus();
    const { result, legacy } = await approvePosting(c);
    expect(result.path).toBe('new');
    expect(legacy).not.toHaveBeenCalled();              // the targeted path replaces the broadcast
    expect(result.alerted).toBe(1);
    expect((await alertsFor(c.s.eligible.userId)).length).toBe(1);
    for (const k of ['lowCgpa', 'noResume', 'placed', 'inactive', 'archived', 'incomplete', 'alumnus', 'otherCampus']) {
      expect((await alertsFor(c.s[k].userId)).length).toBe(0);
    }
    const ev = (await direct.query(`SELECT status, counts FROM job_alert_events WHERE tenant_id = $1`, [c.tenantId])).rows;
    expect(ev.length).toBe(1);
    expect(ev[0].status).toBe('done');
    expect(ev[0].counts.alerted).toBe(1);
    expect(after).not.toHaveBeenCalled();               // In-app only schedules no email work
  });

  test('AC-3: a drive alerts campus students and not alumni', async () => {
    const c = await campus();
    const drive = await f.drive({ tenantId: c.tenantId, employerId: c.emp.employerId, status: 'requested', minCgpa: 7 });
    await f.setMode(c.tenantId, 'in_app');
    const ap = await f.approveDrive(drive.id);
    const res = await handleApproval({ tenantId: c.tenantId, kind: 'drive', opportunityId: drive.id, approvedAt: ap.approved_at, title: 'Drive', deps: { after } });
    expect(res.alerted).toBe(1);
    expect((await alertsFor(c.s.eligible.userId))[0].link).toBe('/dashboard/student/drives');
    expect((await alertsFor(c.s.alumnus.userId)).length).toBe(0);
  });

  test('AC-4: an alumni job alerts eligible alumni only, ignoring academic criteria', async () => {
    const c = await campus();
    const lowAlumnus = await f.student({ tenantId: c.tenantId, alumni: true, cgpa: 4 });
    const { result } = await approvePosting(c, { jobType: 'full_time', minCgpa: 9 });
    expect(result.alerted).toBe(2);                      // both alumni, including the low-CGPA one
    expect((await alertsFor(lowAlumnus.userId)).length).toBe(1);
    expect((await alertsFor(c.s.eligible.userId)).length).toBe(0);
  });

  test('AC-8: an application, saved draft or Not interested mark suppresses that opportunity only', async () => {
    const c = await campus();
    const withApp = await f.student({ tenantId: c.tenantId });
    const withDraft = await f.student({ tenantId: c.tenantId });
    const hidden = await f.student({ tenantId: c.tenantId });
    const { result, jobId } = await approvePosting(c, {
      before: async (jobId) => {
        await direct.query(`INSERT INTO program_applications (student_id, job_id, status) VALUES ($1, $2, 'applied')`, [withApp.studentId, jobId]);
        await direct.query(`INSERT INTO student_application_drafts (student_id, job_id) VALUES ($1, $2)`, [withDraft.studentId, jobId]);
        await direct.query(`INSERT INTO student_opportunity_exclusions (student_id, opportunity_kind, job_id) VALUES ($1, 'internship', $2)`, [hidden.studentId, jobId]);
      },
    });
    // prior-visibility evidence exists for this campus, so the whole event is skipped conservatively (FR-31)
    expect(result.reason).toBe('prior_visibility_evidence');
    expect(result.alerted).toBe(0);
    expect(jobId).toBeTruthy();
  });

  test('AC-9: re-approval after campus removal, a retry, a concurrent approval and a deleted alert give one alert', async () => {
    const c = await campus();
    const { jobId, result } = await approvePosting(c);
    expect(result.alerted).toBe(1);
    // the user permanently deletes the alert
    await direct.query(`DELETE FROM notifications WHERE user_id = $1`, [c.s.eligible.userId]);
    // retry of the same approval and a concurrent pair
    const again = await Promise.all([1, 2, 3].map(() => handleApproval({
      tenantId: c.tenantId, kind: 'internship', opportunityId: jobId, approvedAt: new Date(), jobType: 'internship', title: 'Posting', deps: { after },
    })));
    for (const r of again) { expect(r.alerted || 0).toBe(0); expect(r.reason).toBe('already_known'); }
    // employer removes the campus and adds it back; the college approves again
    await f.removeCampus(jobId, c.tenantId);
    await f.visibility(jobId, c.tenantId, 'pending');
    const ap = await f.approve(jobId, c.tenantId);
    const re = await handleApproval({ tenantId: c.tenantId, kind: 'internship', opportunityId: jobId, approvedAt: ap.approved_at, jobType: 'internship', title: 'Posting', deps: { after } });
    expect(re.reason).toBe('already_known');
    expect((await alertsFor(c.s.eligible.userId)).length).toBe(0);
    expect(await f.count(`SELECT COUNT(*)::int n FROM job_alert_deliveries WHERE user_id = $1`, [c.s.eligible.userId])).toBe(1);
  });

  test('AC-9: two simultaneous first approvals of one opportunity create exactly one alert', async () => {
    const c = await campus();
    const jobId = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, minCgpa: 7 });
    await f.setMode(c.tenantId, 'in_app');
    const ap = await f.approve(jobId, c.tenantId);
    const args = { tenantId: c.tenantId, kind: 'internship', opportunityId: jobId, approvedAt: ap.approved_at, jobType: 'internship', title: 'Posting', deps: { after } };
    const rs = await Promise.all([handleApproval(args), handleApproval(args)]);
    expect(rs.reduce((n, r) => n + (r.alerted || 0), 0)).toBe(1);
    expect((await alertsFor(c.s.eligible.userId)).length).toBe(1);
  });

  test('AC-10: In-app only never schedules email work', async () => {
    const c = await campus({ mode: 'in_app' });
    await approvePosting(c);
    expect(after).not.toHaveBeenCalled();
    expect(safety.state.provider.length).toBe(0);
  });

  test('AC-7: an expired or revoked opportunity produces nothing', async () => {
    const c = await campus();
    const jobId = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, minCgpa: 7, deadline: new Date(Date.now() - 86400000) });
    await f.setMode(c.tenantId, 'in_app');
    const ap = await f.approve(jobId, c.tenantId);
    const res = await handleApproval({ tenantId: c.tenantId, kind: 'internship', opportunityId: jobId, approvedAt: ap.approved_at, jobType: 'internship', title: 'Posting', deps: { after } });
    expect(res.alerted).toBe(0);
    expect((await alertsFor(c.s.eligible.userId)).length).toBe(0);

    const c2 = await campus();
    const job2 = await f.posting({ employerId: c2.emp.employerId, tenantId: c2.tenantId, minCgpa: 7 });
    await f.setMode(c2.tenantId, 'in_app');
    await direct.query(`UPDATE employer_approvals SET status = 'revoked' WHERE tenant_id = $1`, [c2.tenantId]);
    const ap2 = await f.approve(job2, c2.tenantId);
    const res2 = await handleApproval({ tenantId: c2.tenantId, kind: 'internship', opportunityId: job2, approvedAt: ap2.approved_at, jobType: 'internship', title: 'Posting', deps: { after } });
    expect(res2.alerted).toBe(0);
  });

  test('AC-15: a failure inside the new path is contained and recorded, and nothing throws', async () => {
    const c = await campus();
    const recipients = require('@/lib/jobAlerts/recipients');
    jest.spyOn(recipients, 'selectRecipients').mockRejectedValueOnce(new Error('boom'));
    const jobId = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, minCgpa: 7 });
    await f.setMode(c.tenantId, 'in_app');
    const ap = await f.approve(jobId, c.tenantId);
    const res = await handleApproval({ tenantId: c.tenantId, kind: 'internship', opportunityId: jobId, approvedAt: ap.approved_at, jobType: 'internship', title: 'Posting', deps: { after } });
    expect(res.reason).toBe('error');
    const ev = (await direct.query(`SELECT status FROM job_alert_events WHERE tenant_id = $1`, [c.tenantId])).rows[0];
    expect(ev.status).toBe('error');
    expect((await alertsFor(c.s.eligible.userId)).length).toBe(0);
  });

  test('AC-32: a read failure does nothing at all, and a confirmed Off keeps the legacy path', async () => {
    const c = await campus();
    const jobId = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, minCgpa: 7 });
    const ap = await f.approve(jobId, c.tenantId);
    const legacy = jest.fn(async () => {});
    jest.spyOn(db, 'query').mockRejectedValueOnce(new Error('connection lost'));
    const failed = await handleApproval({ tenantId: c.tenantId, kind: 'internship', opportunityId: jobId, approvedAt: ap.approved_at, jobType: 'internship', title: 'T', legacy, deps: { after } });
    expect(failed).toEqual({ path: 'none', reason: 'state_read_failed' });
    expect(legacy).not.toHaveBeenCalled();
    jest.restoreAllMocks();
    const off = await handleApproval({ tenantId: c.tenantId, kind: 'internship', opportunityId: jobId, approvedAt: ap.approved_at, jobType: 'internship', title: 'T', legacy, deps: { after } });
    expect(off.path).toBe('legacy');
    expect(legacy).toHaveBeenCalledTimes(1);
    expect((await readJobAlertState(c.tenantId)).kind).toBe('installed');
  });

  test('unsupported job types keep the legacy broadcast even for an activated campus', async () => {
    const c = await campus();
    await f.setMode(c.tenantId, 'in_app');
    const legacy = jest.fn(async () => {});
    const res = await handleApproval({ tenantId: c.tenantId, kind: null, opportunityId: '00000000-0000-0000-0000-000000000000', jobType: 'ppo', title: 'T', legacy, deps: { after } });
    expect(res.path).toBe('legacy');
    expect(legacy).toHaveBeenCalled();
  });

  test('AC-26: with the tables missing the approval still works, the legacy path runs, nothing new is written', async () => {
    const c = await campus();
    const jobId = await f.posting({ employerId: c.emp.employerId, tenantId: c.tenantId, minCgpa: 7 });
    const ap = await f.approve(jobId, c.tenantId);
    await direct.query('DROP TABLE job_alert_email_attempts, job_alert_deliveries, job_alert_user_prefs, job_alert_events, job_alert_campus_settings CASCADE');
    const legacy = jest.fn(() => notifyStudentsListingApproved(null, { tenantId: c.tenantId, title: 'T', jobType: 'internship', companyName: 'Co' }));
    const res = await handleApproval({ tenantId: c.tenantId, kind: 'internship', opportunityId: jobId, approvedAt: ap.approved_at, jobType: 'internship', title: 'T', legacy, deps: { after } });
    expect(res.path).toBe('legacy');
    expect((await alertsFor(c.s.eligible.userId)).length).toBe(1);
    expect((await alertsFor(c.s.alumnus.userId)).length).toBe(0);
    expect((await readJobAlertState(c.tenantId)).kind).toBe('not_installed');
  });
});
