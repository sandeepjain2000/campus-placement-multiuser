/**
 * GET /api/student/job-tracker
 * The database is a small scripted fake: each recognised SELECT returns the rows set in `data`.
 * getApplyBlockReason is the real function, so draft block reasons are the real texts.
 */

const mockGetServerSession = jest.fn();
const mockQuery = jest.fn();
let mockData;
let mockIsAlumni;

jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/studentAlumniServer', () => ({ resolveAlumniStudentFlag: async () => mockIsAlumni }));
jest.mock('@/lib/migrationReady', () => ({
  hasColumn: async () => true,
  programApplicationNotDeletedSql: async () => 'AND COALESCE(pa.is_deleted, false) = false',
}));
jest.mock('@/lib/studentApplyProfile', () => ({
  loadStudentApplyProfile: async () => ({
    cgpa: 8, branch: 'CSE', department: 'CSE', batchYear: 2027, backlogsActive: 0,
    hasResume: true, isPlacementLocked: false, cvVerificationRequired: false, hasVerifiedCv: true,
  }),
}));
jest.mock('@/lib/internshipPlacementRules', () => ({
  assertStudentMayApplyToInternship: async () => (mockData.internshipLocked ? { ok: false, error: 'locked' } : { ok: true }),
}));
jest.mock('@/lib/placementDriveJobFields', () => ({
  driveEligibilityOpportunity: (row) => ({
    status: row?.drive_status ?? 'approved',
    applicationDeadline: row?.application_deadline ?? null,
    minCgpa: row?.min_cgpa ?? null,
  }),
}));

const { GET } = require('../route');
const { ALUMNI_JOB_TYPES, CAMPUS_PROGRAM_JOB_TYPES } = require('@/lib/studentAlumni');

const NOW = Date.now();
const day = 24 * 60 * 60 * 1000;
const FUTURE = new Date(NOW + 9 * day).toISOString();
const PAST = new Date(NOW - 9 * day).toISOString();

const driveRow = (over = {}) => ({
  id: 'app-d1', drive_id: 'drive-1', status: 'applied', current_round: 0, applied_at: '2026-11-01T00:00:00.000Z',
  withdrawal_reason: null, role: 'SDE', opening_status: 'approved', drive_date: '2099-01-01', drive_type: 'on_campus',
  venue: 'Hall A', company_name: 'Acme', website: null, ...over,
});
const programRow = (over = {}) => ({
  id: 'pa-1', status: 'applied', applied_at: '2026-11-02T00:00:00.000Z', notes: null, job_id: 'job-1',
  title: 'Intern', job_type: 'internship', opening_status: 'published', company_name: 'Beta', website: null, ...over,
});
const offerRow = (over = {}) => ({
  id: 'offer-1', status: 'pending', deadline: FUTURE, application_id: null, program_application_id: null,
  drive_id: null, created_at: '2026-11-10T00:00:00.000Z', is_latest: 1, ...over,
});
const draftRow = (over = {}) => ({
  id: 'draft-1', student_id: 'student-1', drive_id: null, job_id: 'job-9', student_cv_id: 'cv-1',
  location_preference: null, updated_at: '2026-11-20T00:00:00.000Z', student_tenant_id: 't1',
  drive_title: null, drive_status: null, drive_date: null,
  job_title: 'Open role', job_type: 'internship', job_status: 'published',
  jp_min_cgpa: null, jp_max_backlogs: null, jp_eligible_branches: null, jp_batch_year: null, jp_application_deadline: null,
  company_name: 'Gamma', website: null, ...over,
});

function fakeQuery(sql, params = []) {
  const text = String(sql);
  const rows = (r) => ({ rows: r, rowCount: r.length });
  if (text.includes('FROM drive_rounds')) return Promise.resolve(rows(mockData.rounds));
  if (text.includes('FROM student_application_drafts dft')) {
    if (mockData.draftsError) return Promise.reject(Object.assign(new Error('missing'), { code: mockData.draftsError }));
    return Promise.resolve(rows(mockData.drafts));
  }
  if (text.includes('FROM placement_drives d WHERE d.id = ANY')) return Promise.resolve(rows(mockData.driveElig));
  if (text.includes('FROM applications a')) return Promise.resolve(rows(mockData.drives));
  if (text.includes('FROM program_applications pa') && text.includes('LEFT JOIN job_postings')) {
    return Promise.resolve(rows(mockData.programs));
  }
  if (text.includes('FROM internship_ppo')) {
    if (mockData.ppoError) return Promise.reject(Object.assign(new Error('missing'), { code: mockData.ppoError }));
    return Promise.resolve(rows(mockData.ppo));
  }
  if (text.includes('FROM offers o')) {
    const withLatest = text.includes('o.is_latest');
    if (mockData.offersFail === 'all' || (mockData.offersFail === 'is_latest' && withLatest)) {
      return Promise.reject(Object.assign(new Error('column does not exist'), { code: '42703' }));
    }
    return Promise.resolve(rows(mockData.offers.map((o) => (withLatest ? o : { ...o, is_latest: undefined }))));
  }
  return Promise.resolve(rows([]));
}

const call = async () => {
  const res = await GET();
  return { status: res.status, json: await res.json() };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockIsAlumni = false;
  mockData = { drives: [], programs: [], offers: [], ppo: [], rounds: [], drafts: [], driveElig: [], offersFail: null };
  mockQuery.mockImplementation(fakeQuery);
  mockGetServerSession.mockResolvedValue({ user: { id: 'user-1', role: 'student', isAlumni: false } });
});

const byKey = (json, key) => json.items.find((i) => i.key === key);

describe('access', () => {
  it('401 without a session and for other roles', async () => {
    mockGetServerSession.mockResolvedValueOnce(null);
    expect((await call()).status).toBe(401);
    mockGetServerSession.mockResolvedValueOnce({ user: { id: 'u', role: 'employer' } });
    expect((await call()).status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it('only ever reads: every statement is a SELECT', async () => {
    mockData.drives = [driveRow({ status: 'selected' })];
    mockData.programs = [programRow({ status: 'selected' })];
    mockData.offers = [offerRow({ application_id: 'app-d1', deadline: PAST })];
    mockData.drafts = [draftRow()];
    await call();
    for (const [sql] of mockQuery.mock.calls) expect(String(sql).trim()).toMatch(/^SELECT/i);
  });

  it('never returns updated_at', async () => {
    mockData.drives = [driveRow()];
    const { json } = await call();
    expect(JSON.stringify(json)).not.toMatch(/updated_at|updatedAt/);
  });
});

describe('audience', () => {
  it('a campus student reads drives and campus program types only', async () => {
    await call();
    const sqls = mockQuery.mock.calls.map(([s]) => String(s));
    expect(sqls.some((s) => s.includes('JOIN placement_drives d ON d.id = a.drive_id'))).toBe(true);
    const programCall = mockQuery.mock.calls.find(([s]) => String(s).includes('FROM program_applications pa'));
    expect(programCall[1][1]).toEqual(CAMPUS_PROGRAM_JOB_TYPES);
  });

  it('an alumnus never queries drive applications and reads alumni job types only', async () => {
    mockIsAlumni = true;
    mockData.programs = [programRow({ job_type: 'full_time' })];
    const { status, json } = await call();
    expect(status).toBe(200);
    expect(json.audience).toBe('alumni');
    const sqls = mockQuery.mock.calls.map(([s]) => String(s));
    expect(sqls.some((s) => s.includes('JOIN placement_drives d ON d.id = a.drive_id'))).toBe(false);
    const programCall = mockQuery.mock.calls.find(([s]) => String(s).includes('FROM program_applications pa'));
    expect(programCall[1][1]).toEqual(ALUMNI_JOB_TYPES);
    expect(json.items[0].links.myApplications).toBe('/dashboard/student/applications/jobs');
  });

  it('uses the database alumni flag, not the session flag', async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: 'user-1', role: 'student', isAlumni: false } });
    mockIsAlumni = true; // changed after sign-in
    expect((await call()).json.audience).toBe('alumni');
  });

  it('an alumnus does not get drive drafts left over from an earlier account type', async () => {
    mockIsAlumni = true;
    mockData.drafts = [draftRow({ id: 'old-drive', drive_id: 'drive-5', job_id: null, drive_title: 'Old drive', drive_status: 'approved', drive_date: '2099-01-01' })];
    expect((await call()).json.items).toHaveLength(0);
  });
});

describe('classification', () => {
  it.each([
    ['applied', 'active', 'awaiting_review'],
    ['shortlisted', 'active', 'in_progress'],
    ['in_progress', 'active', 'in_progress'],
    ['on_hold', 'active', 'in_progress'],
    ['selected', 'outcomes', 'selected'],
    ['rejected', 'outcomes', 'not_selected'],
    ['withdrawn', 'withdrawn', null],
  ])('%s is shown once, in %s', async (status, view, stage) => {
    mockData.drives = [driveRow({ status })];
    mockData.programs = [programRow({ status })];
    const { json } = await call();
    expect(json.items).toHaveLength(2);
    for (const item of json.items) {
      expect(item.view).toBe(view);
      expect(item.stage).toBe(stage);
    }
  });

  it('a status change moves the application to the new view without duplicating it', async () => {
    mockData.drives = [driveRow({ status: 'applied' })];
    expect((await call()).json.items.map((i) => i.view)).toEqual(['active']);
    mockData.drives = [driveRow({ status: 'shortlisted' })];
    const second = (await call()).json;
    expect(second.items).toHaveLength(1);
    expect(second.items[0].stage).toBe('in_progress');
  });

  it('keeps the original submission date and the current status', async () => {
    mockData.drives = [driveRow({ status: 'shortlisted', applied_at: '2026-10-05T00:00:00.000Z' })];
    const item = (await call()).json.items[0];
    expect(item.appliedAt).toBe('2026-10-05T00:00:00.000Z');
    expect(item.status).toBe('shortlisted');
  });

  it('puts In progress before Awaiting review', async () => {
    mockData.programs = [
      programRow({ id: 'pa-new', status: 'applied', applied_at: '2026-12-01T00:00:00.000Z' }),
      programRow({ id: 'pa-old', status: 'shortlisted', applied_at: '2026-10-01T00:00:00.000Z' }),
    ];
    expect((await call()).json.items.map((i) => i.id)).toEqual(['pa-old', 'pa-new']);
  });

  it('counts each view once and actions separately', async () => {
    mockData.drives = [driveRow({ id: 'a1', status: 'applied' }), driveRow({ id: 'a2', status: 'selected', drive_id: 'drive-2' })];
    mockData.programs = [programRow({ id: 'p1', status: 'withdrawn' })];
    mockData.drafts = [draftRow()];
    mockData.offers = [offerRow({ application_id: 'a2' })];
    expect((await call()).json.counts).toEqual({ active: 1, incomplete: 1, outcomes: 1, withdrawn: 1, needsAction: 1 });
  });
});

describe('offers and pending actions', () => {
  it('selected with no offer yet', async () => {
    mockData.drives = [driveRow({ status: 'selected' })];
    const item = (await call()).json.items[0];
    expect(item.offer.state).toBe('awaiting_formal_offer');
    expect(item.actionRequired).toBe(false);
  });

  it('pending offer before its deadline needs action and shows the deadline', async () => {
    mockData.drives = [driveRow({ status: 'selected' })];
    mockData.offers = [offerRow({ application_id: 'app-d1' })];
    const { json } = await call();
    const item = json.items[0];
    expect(item.offer.state).toBe('offer_pending');
    expect(item.offer.deadline).toBe(FUTURE);
    expect(item.actionRequired).toBe(true);
    expect(json.counts.needsAction).toBe(1);
  });

  it('a pending offer with no deadline needs action and shows no deadline', async () => {
    mockData.programs = [programRow({ status: 'selected' })];
    mockData.offers = [offerRow({ program_application_id: 'pa-1', deadline: null })];
    const item = (await call()).json.items[0];
    expect(item.actionRequired).toBe(true);
    expect(item.offer.deadline).toBeNull();
  });

  it('a pending offer past its deadline is shown as expired, with no action', async () => {
    mockData.drives = [driveRow({ status: 'selected' })];
    mockData.offers = [offerRow({ application_id: 'app-d1', deadline: PAST })];
    const item = (await call()).json.items[0];
    expect(item.offer.state).toBe('offer_expired');
    expect(item.actionRequired).toBe(false);
  });

  it('a declined offer leaves the application in Outcomes as declined', async () => {
    mockData.drives = [driveRow({ status: 'selected' })];
    mockData.offers = [offerRow({ application_id: 'app-d1', status: 'rejected' })];
    const item = (await call()).json.items[0];
    expect(item.view).toBe('outcomes');
    expect(item.offer.state).toBe('offer_declined');
    expect(item.actionRequired).toBe(false);
  });

  it('matches offers by id only, never by company and role text', async () => {
    mockData.drives = [driveRow({ id: 'app-d1', status: 'selected', company_name: 'Acme', role: 'SDE' })];
    mockData.offers = [offerRow({ application_id: 'someone-else', drive_id: 'drive-77' })];
    expect((await call()).json.items[0].offer.state).toBe('awaiting_formal_offer');
  });

  it('an internship PPO waiting for the student needs action and has no deadline', async () => {
    mockData.programs = [programRow({ status: 'selected' })];
    mockData.ppo = [{ program_application_id: 'pa-1', status: 'pending_student' }];
    const item = (await call()).json.items[0];
    expect(item.actionRequired).toBe(true);
    expect(item.ppo).toMatchObject({ status: 'pending_student', actionRequired: true });
    expect(item.ppo.deadline).toBeUndefined();
  });

  it('a withdrawn application never shows an action, even with a pending offer', async () => {
    mockData.programs = [programRow({ status: 'withdrawn', notes: 'Employer withdrew this posting.', opening_status: 'cancelled' })];
    mockData.offers = [offerRow({ program_application_id: 'pa-1' })];
    mockData.ppo = [{ program_application_id: 'pa-1', status: 'pending_student' }];
    const item = (await call()).json.items[0];
    expect(item.view).toBe('withdrawn');
    expect(item.actionRequired).toBe(false);
  });

  it('works on a database without offers.is_latest', async () => {
    mockData.offersFail = 'is_latest';
    mockData.drives = [driveRow({ status: 'selected' })];
    mockData.offers = [offerRow({ application_id: 'app-d1' })];
    const { status, json } = await call();
    expect(status).toBe(200);
    expect(json.items[0].offer.state).toBe('offer_pending');
  });

  it('still returns applications when offers cannot be read at all', async () => {
    mockData.offersFail = 'all';
    mockData.drives = [driveRow({ status: 'selected' })];
    const { status, json } = await call();
    expect(status).toBe(200);
    expect(json.offersUnavailable).toBe(true);
    expect(json.items).toHaveLength(1);
    expect(json.items[0].offer).toBeNull();
  });

  it('still returns applications when the PPO table is missing', async () => {
    mockData.ppoError = '42P01';
    mockData.programs = [programRow({ status: 'selected' })];
    expect((await call()).status).toBe(200);
  });
});

describe('withdrawn origin', () => {
  it('student withdrawal of a drive', async () => {
    mockData.drives = [driveRow({ status: 'withdrawn', withdrawal_reason: 'Student cancelled' })];
    expect((await call()).json.items[0].withdrawalOrigin).toBe('student');
  });

  it('student withdrawal of a program application', async () => {
    mockData.programs = [programRow({ status: 'withdrawn', notes: 'x\\nWithdrawal Reason: Student cancelled' })];
    expect((await call()).json.items[0].withdrawalOrigin).toBe('student');
  });

  it('employer withdrew the posting', async () => {
    mockData.programs = [programRow({ status: 'withdrawn', notes: 'Employer withdrew this posting.', opening_status: 'cancelled' })];
    expect((await call()).json.items[0].withdrawalOrigin).toBe('employer');
  });

  it('shows no origin when it cannot be told (assessment-style withdrawal)', async () => {
    mockData.drives = [driveRow({ status: 'withdrawn', withdrawal_reason: null })];
    mockData.programs = [programRow({ status: 'withdrawn', notes: null })];
    for (const item of (await call()).json.items) expect(item.withdrawalOrigin).toBeNull();
  });

  it('origin is only set on withdrawn rows', async () => {
    mockData.drives = [driveRow({ status: 'shortlisted', withdrawal_reason: 'Student cancelled' })];
    expect((await call()).json.items[0].withdrawalOrigin).toBeNull();
  });
});

describe('interview information', () => {
  it('shown for a shortlisted drive as drive schedule, with the round time', async () => {
    mockData.drives = [driveRow({ status: 'shortlisted', current_round: 2 })];
    mockData.rounds = [{ drive_id: 'drive-1', round_number: 2, start_time: '10:30:00', venue: 'Lab 3' }];
    expect((await call()).json.items[0].interview).toEqual({ date: '2099-01-01', time: '10:30', venue: 'Lab 3', mode: 'on_campus' });
  });

  it('not shown for selected, rejected, applied or program applications', async () => {
    mockData.drives = ['selected', 'rejected', 'applied'].map((status, i) => driveRow({ id: `a${i}`, status, drive_id: `d${i}` }));
    mockData.programs = [programRow({ status: 'shortlisted' })];
    for (const item of (await call()).json.items) expect(item.interview).toBeNull();
  });

  it('a missing drive_rounds table does not break the page', async () => {
    mockData.drives = [driveRow({ status: 'in_progress' })];
    const base = fakeQuery;
    mockQuery.mockImplementation((sql, p) =>
      String(sql).includes('FROM drive_rounds')
        ? Promise.reject(Object.assign(new Error('missing'), { code: '42P01' }))
        : base(sql, p),
    );
    const { status, json } = await call();
    expect(status).toBe(200);
    expect(json.items[0].interview.time).toBeNull();
  });
});

describe('incomplete drafts', () => {
  it('lists a draft in the Incomplete view with no block reason when the opening is open', async () => {
    mockData.drafts = [draftRow()];
    const { json } = await call();
    expect(json.items[0]).toMatchObject({ kind: 'draft', view: 'incomplete', actionRequired: false });
    expect(json.items[0].draft.blockReason).toBeNull();
    expect(json.items[0].draft.cvId).toBe('cv-1');
  });

  it('keeps a draft visible, with the reason, when the posting is closed or unpublished', async () => {
    mockData.drafts = [draftRow({ id: 'd-closed', job_status: 'closed' }), draftRow({ id: 'd-unpub', job_id: 'job-10', job_status: 'draft' })];
    const { json } = await call();
    expect(json.items).toHaveLength(2);
    for (const item of json.items) {
      expect(item.view).toBe('incomplete');
      expect(item.draft.blockReason).toBe('This opening is not accepting applications.');
    }
  });

  it('keeps a draft visible, with the reason, when the deadline has passed', async () => {
    mockData.drafts = [draftRow({ jp_application_deadline: PAST })];
    expect((await call()).json.items[0].draft.blockReason).toMatch(/deadline/i);
  });

  it('keeps a drive draft visible, with the reason, when the drive is cancelled', async () => {
    mockData.drafts = [draftRow({ id: 'dd', drive_id: 'drive-8', job_id: null, drive_title: 'Campus drive', drive_status: 'cancelled', drive_date: '2099-01-01', job_title: null, job_type: null, job_status: null })];
    mockData.driveElig = [{ id: 'drive-8' }];
    const item = (await call()).json.items[0];
    expect(item.view).toBe('incomplete');
    expect(item.draft.blockReason).toBe('This opening is not accepting applications.');
  });

  it('keeps a drive draft visible, with the reason, when the drive date has passed', async () => {
    mockData.drafts = [draftRow({ id: 'dd', drive_id: 'drive-8', job_id: null, drive_title: 'Old drive', drive_status: 'approved', drive_date: '2020-01-01', job_title: null, job_type: null, job_status: null })];
    mockData.driveElig = [{ id: 'drive-8' }];
    expect((await call()).json.items[0].draft.blockReason).toMatch(/drive date has passed/i);
  });

  it('keeps an internship draft visible, with the reason, when the student already holds another selected internship', async () => {
    mockData.internshipLocked = true;
    mockData.drafts = [draftRow()];
    expect((await call()).json.items[0].draft.blockReason).toBeTruthy();
  });

  it('a draft is never listed as an application and never counts as one', async () => {
    mockData.drafts = [draftRow()];
    const { json } = await call();
    expect(json.counts).toEqual({ active: 0, incomplete: 1, outcomes: 0, withdrawn: 0, needsAction: 0 });
    expect(json.items.every((i) => i.kind === 'draft')).toBe(true);
  });

  it('the query hides drafts that already have an application, and drafts of deleted openings', async () => {
    await call();
    const sql = mockQuery.mock.calls.map(([s]) => String(s)).find((s) => s.includes('FROM student_application_drafts dft'));
    expect(sql).toMatch(/NOT EXISTS[\s\S]*FROM applications a[\s\S]*COALESCE\(a\.is_deleted, false\) = false/);
    expect(sql).toMatch(/NOT EXISTS[\s\S]*FROM program_applications pa[\s\S]*COALESCE\(pa\.is_deleted, false\) = false/);
    expect(sql).toMatch(/COALESCE\(d\.is_deleted, false\) = false/);
    expect(sql).toMatch(/COALESCE\(jp\.is_deleted, false\) = false/);
  });

  it('the page loads when the draft table does not exist yet', async () => {
    mockData.draftsError = '42P01';
    mockData.drives = [driveRow()];
    const { status, json } = await call();
    expect(status).toBe(200);
    expect(json.items).toHaveLength(1);
  });
});

describe('draft query fallback', () => {
  const isDraftSql = (s) => String(s).includes('FROM student_application_drafts dft');
  const draftCalls = () => mockQuery.mock.calls.filter(([s]) => isDraftSql(s));
  const dbError = (code, message) => Object.assign(new Error(message), { code });
  /** Fail any draft statement that reads assessments; optionally fail the retry too. */
  const breakAssessments = (first, retry = null) => {
    mockQuery.mockImplementation((sql, p) => {
      if (!isDraftSql(sql)) return fakeQuery(sql, p);
      if (String(sql).includes('employer_assessment')) return Promise.reject(first);
      return retry ? Promise.reject(retry) : fakeQuery(sql, p);
    });
  };

  it('uses the reapply rules and runs once on a current database', async () => {
    mockData.drafts = [draftRow()];
    await call();
    expect(draftCalls()).toHaveLength(1);
    expect(draftCalls()[0][0]).toMatch(/employer_assessment_rows/);
    expect(draftCalls()[0][0]).toMatch(/jp_draft\.status/);
  });

  it.each([
    ['42P01', 'relation "employer_assessment_rows" does not exist'],
    ['42703', 'column ear_hr.hiring_result does not exist'],
  ])('still lists drafts after %s (%s)', async (code, message) => {
    mockData.drafts = [draftRow()];
    mockData.drives = [driveRow()];
    breakAssessments(dbError(code, message));
    const { status, json } = await call();
    expect(status).toBe(200);
    expect(json.counts).toMatchObject({ active: 1, incomplete: 1 });
    const [[, firstParams], [retrySql, retryParams]] = draftCalls();
    expect(retryParams).toEqual(firstParams);
    expect(retrySql).not.toMatch(/employer_assessment/);
    expect(retrySql.match(/AND NOT false\)/g)).toHaveLength(2);
    expect(retrySql).toMatch(/sp\.user_id = \$1::uuid/);
  });

  it('the retry still drops drive drafts for alumni', async () => {
    mockIsAlumni = true;
    mockData.drafts = [draftRow({ id: 'old-drive', drive_id: 'drive-5', job_id: null }), draftRow({ job_type: 'full_time' })];
    breakAssessments(dbError('42P01', 'relation "employer_assessment_rows" does not exist'));
    const { json } = await call();
    expect(json.items.map((i) => i.id)).toEqual(['draft-1']);
  });

  it.each([['first query', false], ['retry', true]])('answers 503 when the %s fails for another reason', async (_n, onRetry) => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const lost = new Error('connection lost');
    if (onRetry) breakAssessments(dbError('42P01', 'missing'), lost);
    else breakAssessments(lost);
    expect((await call()).status).toBe(503);
    expect(draftCalls()).toHaveLength(onRetry ? 2 : 1);
    spy.mockRestore();
  });
});

describe('failure', () => {
  it('answers 503 when an application query fails', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockQuery.mockRejectedValue(new Error('connection lost'));
    expect((await call()).status).toBe(503);
    spy.mockRestore();
  });
});
