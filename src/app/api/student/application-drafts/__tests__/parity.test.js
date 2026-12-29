/**
 * Parity between Save draft and the existing submit routes.
 *
 * Each scenario is run through the draft route and through the matching submit route on separate
 * copies of the same world. The expected outcome of the SUBMIT route was written first, from how
 * that route behaves today; the draft route must never accept an opening the submit route refuses
 * on visibility, audience, tie-up or opening-status grounds.
 *
 * One scenario differs on purpose: a drive that belongs to another college. The submit route does
 * not compare the drive tenant with the student tenant (it only checks the employer tie-up), the
 * browse list never shows such a drive, and Save draft follows the browse rule, so it refuses.
 *
 * Eligibility rules (CGPA, deadline, resume...) are mocked as passing here; Save draft does not
 * repeat them and the submit route runs them again.
 */

const mockGetServerSession = jest.fn();
const mockQuery = jest.fn();
let mockWorld;

jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/serverDebugTracer', () => ({
  createServerDebugTracer: () => ({ log: () => {}, flush: async () => {} }),
}));
jest.mock('@/lib/studentAlumniServer', () => ({ resolveAlumniStudentFlag: async () => mockWorld.isAlumni }));
jest.mock('@/lib/studentServer', () => ({
  getOrCreateStudentProfileId: async () => (mockWorld.archived ? null : mockWorld.studentId),
  isStudentProfileArchived: async () => mockWorld.archived,
}));
jest.mock('@/lib/sessionTenant', () => ({ resolveStudentPlacementTenantIds: async () => mockWorld.tenantIds }));
jest.mock('@/lib/employerTieUp', () => ({
  assertActiveEmployerTieUp: async (tenantId, employerId) =>
    mockWorld.tieUps.has(`${tenantId}:${employerId}`) ? { ok: true } : { ok: false, error: 'No active tie-up.' },
}));
jest.mock('@/lib/studentCv', () => ({
  resolveCvForApplication: async (_s, cvId) =>
    mockWorld.rejectCv && cvId === mockWorld.rejectCv
      ? { ok: false, error: 'CV not available' }
      : { ok: true, studentCvId: cvId || null },
  assertStudentCvVerifiedForCampusApply: async () => ({ ok: true }),
}));
jest.mock('@/lib/migrationReady', () => ({
  hasColumn: async (_table, column) => !(mockWorld.missingColumns || []).includes(column),
  jobVisibilityCollegeApprovedSql: async () => "AND jpv.college_status = 'approved'",
  jobPostingNotDeletedSql: async () => 'AND COALESCE(jp.is_deleted, false) = false',
  programApplicationNotDeletedSql: async () => 'AND COALESCE(pa.is_deleted, false) = false',
}));
jest.mock('@/lib/studentApplyEligibility', () => ({
  assertStudentMayApplyToPlacement: async () => ({ ok: true }),
  assertStudentResumeForApply: async () => ({ ok: true }),
}));
jest.mock('@/lib/studentApplyProfile', () => ({
  loadStudentApplyProfile: async () => ({
    cgpa: 8, branch: 'CSE', department: 'CSE', batchYear: 2027, backlogsActive: 0,
    hasResume: true, isPlacementLocked: false, cvVerificationRequired: false, hasVerifiedCv: true,
  }),
}));
jest.mock('@/lib/internshipPlacementRules', () => ({ assertStudentMayApplyToInternship: async () => ({ ok: true }) }));
jest.mock('@/lib/placementDriveJobFields', () => ({
  driveEligibilityOpportunity: (row) => ({ status: row?.drive_status ?? 'approved' }),
}));
jest.mock('@/lib/employerApplicationCounts', () => ({
  syncPlacementDriveRegisteredCount: async () => {},
  syncPlacementDriveSelectedCount: async () => {},
}));
jest.mock('@/lib/studentApplicationSubmittedNotify', () => ({ notifyStudentApplicationSubmitted: async () => {} }));

const fake = require('./fakeWorld');
const { POST: saveDraft } = require('../route');
const { POST: submitDrive } = require('../../applications/route');
const { POST: submitProgram } = require('../../program-applications/route');

const call = (handler, body) => handler({ json: async () => body });
const accepted = (res) => res.status === 200;

function activate(world) {
  mockWorld = world;
  mockQuery.mockImplementation(fake.makeQuery(world));
  mockGetServerSession.mockImplementation(async () => fake.makeSession(world));
}

/** [name, kind, setup(world), draftExpected, submitExpected, note?] */
const SCENARIOS = [
  // ---- programs
  ['program visible to the campus', 'program', () => {}, true, true],
  ['program visible only to another campus', 'program', (w) => { w.jobs[fake.JOB_ID].visibility = { [fake.T2]: { college_status: 'approved' } }; }, false, false],
  ['program college approval pending', 'program', (w) => { w.jobs[fake.JOB_ID].visibility[fake.T1].college_status = 'pending'; }, false, false],
  ['program employer approval missing', 'program', (w) => { w.jobs[fake.JOB_ID].employerApproved = {}; }, false, false],
  ['program employer tie-up inactive', 'program', (w) => { w.tieUps.clear(); }, false, false],
  ['program posting not published', 'program', (w) => { w.jobs[fake.JOB_ID].status = 'draft'; }, false, false],
  ['program posting closed', 'program', (w) => { w.jobs[fake.JOB_ID].status = 'closed'; }, false, false],
  ['program posting soft-deleted', 'program', (w) => { w.jobs[fake.JOB_ID].is_deleted = true; }, false, false],
  ['program visible through member tenant only', 'program', (w) => {
    w.tenantIds = [fake.T1, fake.T2];
    w.jobs[fake.JOB_ID].visibility = { [fake.T2]: { college_status: 'approved' } };
    w.jobs[fake.JOB_ID].employerApproved = { [fake.T2]: true };
    w.tieUps = new Set([`${fake.T2}:${fake.EMP}`]);
  }, true, true],
  ['alumnus on a campus internship', 'program', (w) => { w.isAlumni = true; }, false, false],
  ['campus student on an alumni job', 'program', (w) => { w.jobs[fake.JOB_ID].job_type = 'full_time'; }, false, false],
  ['alumnus on an alumni job', 'program', (w) => { w.isAlumni = true; w.jobs[fake.JOB_ID].job_type = 'full_time'; }, true, true],
  ['campus student on a hackathon', 'program', (w) => { w.jobs[fake.JOB_ID].job_type = 'hackathon'; }, true, true],
  ['campus student on a short project', 'program', (w) => { w.jobs[fake.JOB_ID].job_type = 'short_project'; }, true, true],
  ['program, archived student', 'program', (w) => { w.archived = true; }, false, false],
  // ---- drives
  ['drive open for the campus', 'drive', () => {}, true, true],
  ['drive scheduled', 'drive', (w) => { w.drives[fake.DRIVE_ID].status = 'scheduled'; }, true, true],
  ['drive still requested', 'drive', (w) => { w.drives[fake.DRIVE_ID].status = 'requested'; }, false, false],
  ['drive cancelled', 'drive', (w) => { w.drives[fake.DRIVE_ID].status = 'cancelled'; }, false, false],
  ['drive completed', 'drive', (w) => { w.drives[fake.DRIVE_ID].status = 'completed'; }, false, false],
  ['drive soft-deleted', 'drive', (w) => { w.drives[fake.DRIVE_ID].is_deleted = true; }, false, false],
  ['drive employer tie-up inactive', 'drive', (w) => { w.tieUps.clear(); }, false, false],
  ['alumnus on a drive', 'drive', (w) => { w.isAlumni = true; }, false, false],
  ['drive, archived student', 'drive', (w) => { w.archived = true; }, false, false],
  // Intentional difference: see the header comment.
  ['drive of another campus whose employer is tied to the student campus', 'drive', (w) => {
    w.drives[fake.DRIVE_ID].tenant_id = fake.T2;
  }, false, true, 'divergence'],
];

describe('Save draft versus the existing submit routes', () => {
  beforeEach(() => jest.clearAllMocks());

  it.each(SCENARIOS)('%s', async (_name, kind, setup, draftExpected, submitExpected) => {
    // submit route on its own copy of the world
    const submitWorld = fake.createWorld();
    setup(submitWorld);
    activate(submitWorld);
    const submitRes = await call(kind === 'drive' ? submitDrive : submitProgram,
      kind === 'drive' ? { drive_id: fake.DRIVE_ID } : { jobId: fake.JOB_ID });
    expect(accepted(submitRes)).toBe(submitExpected);

    // draft route on a fresh copy
    const draftWorld = fake.createWorld();
    setup(draftWorld);
    activate(draftWorld);
    const draftRes = await call(saveDraft, kind === 'drive' ? { driveId: fake.DRIVE_ID } : { jobId: fake.JOB_ID });
    expect(accepted(draftRes)).toBe(draftExpected);
    expect(draftWorld.drafts).toHaveLength(draftExpected ? 1 : 0);

    // the safety rule: a draft is never accepted where the submit route refuses
    if (!submitExpected) expect(accepted(draftRes)).toBe(false);
  });

  it('never accepts a draft where submit refuses, across the whole matrix except the documented divergence', () => {
    for (const [name, , , draftExpected, submitExpected, note] of SCENARIOS) {
      if (note === 'divergence') {
        expect(draftExpected).toBe(false); // stricter than submit, never looser
        continue;
      }
      expect({ name, ok: !draftExpected || submitExpected }).toEqual({ name, ok: true });
    }
  });
});

describe('Submitting from a saved draft', () => {
  beforeEach(() => jest.clearAllMocks());

  it('the existing drive route succeeds and then removes the draft', async () => {
    const w = fake.createWorld();
    activate(w);
    await call(saveDraft, { driveId: fake.DRIVE_ID, cvId: fake.CV_ID, locationPreference: 'Pune' });
    expect(w.drafts).toHaveLength(1);

    const res = await call(submitDrive, { drive_id: fake.DRIVE_ID, cvId: fake.CV_ID, location_preference: 'Pune' });
    expect(res.status).toBe(200);
    expect(w.applications).toHaveLength(1);
    expect(w.drafts).toHaveLength(0);
  });

  it('the existing program route succeeds and then removes the draft', async () => {
    const w = fake.createWorld();
    activate(w);
    await call(saveDraft, { jobId: fake.JOB_ID });
    const res = await call(submitProgram, { jobId: fake.JOB_ID });
    expect(res.status).toBe(200);
    expect(w.programApplications).toHaveLength(1);
    expect(w.drafts).toHaveLength(0);
  });

  it('a refused submit leaves the draft untouched (opening became unavailable)', async () => {
    const w = fake.createWorld();
    activate(w);
    await call(saveDraft, { driveId: fake.DRIVE_ID });
    await call(saveDraft, { jobId: fake.JOB_ID });
    w.drives[fake.DRIVE_ID].status = 'cancelled';
    w.jobs[fake.JOB_ID].status = 'closed';

    const driveRes = await call(submitDrive, { drive_id: fake.DRIVE_ID });
    const programRes = await call(submitProgram, { jobId: fake.JOB_ID });
    expect(driveRes.status).not.toBe(200);
    expect(programRes.status).not.toBe(200);
    expect(w.applications).toHaveLength(0);
    expect(w.programApplications).toHaveLength(0);
    expect(w.drafts).toHaveLength(2);
  });

  it('a draft problem never fails a real submit', async () => {
    const w = fake.createWorld();
    activate(w);
    await call(saveDraft, { jobId: fake.JOB_ID });
    w.draftTableError = '42P01';
    const res = await call(submitProgram, { jobId: fake.JOB_ID });
    expect(res.status).toBe(200);
    expect(w.programApplications).toHaveLength(1);

    const w2 = fake.createWorld();
    activate(w2);
    const base = fake.makeQuery(w2);
    mockQuery.mockImplementation(async (sql, params) => {
      if (String(sql).includes('DELETE FROM student_application_drafts')) throw new Error('connection reset');
      return base(sql, params);
    });
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res2 = await call(submitDrive, { drive_id: fake.DRIVE_ID });
    spy.mockRestore();
    expect(res2.status).toBe(200);
    expect(w2.applications).toHaveLength(1);
  });

  it('a draft is not created for an opening the student already applied to, and does not duplicate the application', async () => {
    const w = fake.createWorld();
    activate(w);
    await call(submitProgram, { jobId: fake.JOB_ID });
    const res = await call(saveDraft, { jobId: fake.JOB_ID });
    expect(res.status).toBe(409);
    expect(w.programApplications).toHaveLength(1);
    expect(w.drafts).toHaveLength(0);
  });
});

describe('CV on a program reapplication', () => {
  const prior = (over = {}) => ({
    id: 'pa-old', student_id: fake.STUDENT_ID, job_id: fake.JOB_ID, status: 'withdrawn',
    employer_withdrawn: true, is_deleted: false, student_cv_id: fake.CV_ID, ...over,
  });
  const worldWith = (rows, over = {}) => {
    const w = fake.createWorld({ programApplications: rows, ...over });
    activate(w);
    return w;
  };
  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['internship', false], ['short_project', false], ['hackathon', false], ['full_time', true], ['contract', true],
  ])('%s: reapplying after an employer withdrawal stores the newly chosen CV', async (jobType, isAlumni) => {
    const w = worldWith([prior()], { isAlumni });
    w.jobs[fake.JOB_ID].job_type = jobType;
    const res = await call(submitProgram, { jobId: fake.JOB_ID, cvId: fake.CV_ID_2 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, id: 'pa-old', status: 'applied' });
    expect(w.programApplications).toHaveLength(1);
    expect(w.programApplications[0].student_cv_id).toBe(fake.CV_ID_2);
  });

  it('stores the CV saved on a reapply draft and removes that draft', async () => {
    const w = worldWith([prior()]);
    expect((await call(saveDraft, { jobId: fake.JOB_ID, cvId: fake.CV_ID_2 })).status).toBe(200);
    const res = await call(submitProgram, { jobId: fake.JOB_ID, cvId: w.drafts[0].student_cv_id, notes: 'Again' });
    expect(res.status).toBe(200);
    expect(w.programApplications[0].student_cv_id).toBe(fake.CV_ID_2);
    expect(w.drafts).toHaveLength(0);
  });

  it('fills in a CV when the old application had none', async () => {
    const w = worldWith([prior({ student_cv_id: null })]);
    await call(submitProgram, { jobId: fake.JOB_ID, cvId: fake.CV_ID });
    expect(w.programApplications[0].student_cv_id).toBe(fake.CV_ID);
  });

  it('keeps the old CV when no CV id is resolved', async () => {
    const w = worldWith([prior()]);
    expect((await call(submitProgram, { jobId: fake.JOB_ID })).status).toBe(200);
    expect(w.programApplications[0]).toMatchObject({ status: 'applied', student_cv_id: fake.CV_ID });
  });

  it('still reopens on a database without student_cv_id', async () => {
    const w = worldWith([prior()], { missingColumns: ['student_cv_id'] });
    expect((await call(submitProgram, { jobId: fake.JOB_ID })).status).toBe(200);
    expect(w.programApplications[0].status).toBe('applied');
    const update = mockQuery.mock.calls.find(([s]) => String(s).includes('UPDATE program_applications pa'));
    expect(update[0]).not.toMatch(/student_cv_id/);
    expect(update[1]).toHaveLength(3);
  });

  it('an unavailable CV leaves the withdrawn application unchanged', async () => {
    const w = worldWith([prior()], { rejectCv: fake.CV_ID_2 });
    expect((await call(submitProgram, { jobId: fake.JOB_ID, cvId: fake.CV_ID_2 })).status).toBe(400);
    expect(w.programApplications[0]).toEqual(prior());
  });

  it('a student withdrawal stays final and keeps its CV', async () => {
    const row = prior({ employer_withdrawn: false });
    const w = worldWith([{ ...row }]);
    expect((await call(submitProgram, { jobId: fake.JOB_ID, cvId: fake.CV_ID_2 })).status).toBe(409);
    expect(w.programApplications[0]).toEqual(row);
  });

  it('does not replace the CV of a live application or of another student', async () => {
    const live = prior({ status: 'shortlisted', employer_withdrawn: false });
    const other = prior({ id: 'pa-other', student_id: fake.OTHER_STUDENT_ID });
    const w = worldWith([{ ...other }, { ...live }]);
    expect((await call(submitProgram, { jobId: fake.JOB_ID, cvId: fake.CV_ID_2 })).status).toBe(200);
    expect(w.programApplications).toEqual([other, live]);

    const w2 = worldWith([{ ...other }, prior()]);
    await call(submitProgram, { jobId: fake.JOB_ID, cvId: fake.CV_ID_2 });
    expect(w2.programApplications[0]).toEqual(other);
    expect(w2.programApplications[1].student_cv_id).toBe(fake.CV_ID_2);
  });
});
