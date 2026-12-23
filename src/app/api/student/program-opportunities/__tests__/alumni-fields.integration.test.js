/**
 * Phase 4 (tasks 4.1 to 4.3): alumni-job attributes in the program-opportunities response.
 * Additive and alumni-only; no change to visibility, gating, caching or campus payloads.
 */
const mockGetServerSession = jest.fn();
const mockQuery = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));
jest.mock('@/lib/sessionTenant', () => ({ resolveStudentPlacementTenantIds: jest.fn(async () => ['t1']) }));
jest.mock('@/lib/studentServer', () => ({ getOrCreateStudentProfileId: jest.fn(async (u) => `profile-${u}`) }));
jest.mock('@/lib/studentApplyEligibility', () => ({
  getStudentApplyGate: jest.fn(async () => ({ hasResume: true, placementLocked: false, canApply: true, applyBlockedReason: null })),
}));
jest.mock('@/lib/studentApplyProfile', () => ({ loadStudentApplyProfile: jest.fn(async () => null) }));
jest.mock('@/lib/studentBrowseGate', () => ({
  getStudentBrowseGate: jest.fn(async () => ({
    canBrowseListings: true, profileComplete: true, hasResume: true, browseGateTitle: null, browseGateMessage: null, profileMissingLabels: [],
  })),
}));
jest.mock('@/lib/studentCv', () => ({
  getStudentCampusCvVerificationGate: jest.fn(async () => ({ required: false, hasVerifiedCv: true, applyBlockedReason: null })),
}));
jest.mock('@/lib/internshipPlacementRules', () => ({
  ...jest.requireActual('@/lib/internshipPlacementRules'),
  getStudentInternshipSelectionLock: jest.fn(async () => ({ locked: false, selectedJobId: null, selection: null })),
}));
let mockIsAlumni = false;
jest.mock('@/lib/studentAlumniServer', () => ({ resolveAlumniStudentFlag: jest.fn(async () => mockIsAlumni) }));
jest.mock('@/lib/migrationReady', () => ({
  jobPostingNotDeletedSql: jest.fn(async () => 'AND jp.is_deleted = false /*jp_not_deleted*/'),
  jobVisibilityCollegeApprovedSql: jest.fn(async () => "AND jpv.college_status = 'approved'"),
  programApplicationNotDeletedSql: jest.fn(async () => 'AND pa.is_deleted = false /*pa_not_deleted*/'),
}));

const { invalidateStudentOpportunityListCache, getStudentOpportunityListCache } = require('@/lib/jobPostingPublishState');
const { GET } = require('../route');

const ALUMNI_COLS = ['jp.locations', 'jp.work_mode', 'jp.seniority_level', 'jp.min_experience_years', 'jp.max_experience_years'];
const hasAlumniCols = (sql) => ALUMNI_COLS.every((c) => String(sql).includes(c));
const hasNoAlumniCols = (sql) => ALUMNI_COLS.every((c) => !String(sql).includes(c));

const rowBase = {
  title: 'Role', description: '', skills_required: ['General'], employer_id: 'e1', company_name: 'Acme', website: null,
  created_at: '2026-12-01T00:00:00Z', application_id: null, application_status: null, applied_at: null, status: 'published',
};
const ALUMNI_ROW = {
  ...rowBase, id: 'job-a', job_type: 'full_time', locations: ['Bangalore'], work_mode: 'remote', seniority_level: 'mid',
  min_experience_years: 2, max_experience_years: 5,
};
const INTERNSHIP_ROW = { ...rowBase, id: 'int-1', job_type: 'internship', locations: ['India'], work_mode: null, seniority_level: null, min_experience_years: null, max_experience_years: null };

let sqlLog;
let listingRows;
let failWith; // (sql) => error | null

function installDb() {
  mockQuery.mockImplementation(async (sql) => {
    const text = String(sql);
    if (!text.includes('FROM job_postings jp')) return { rows: [] };
    sqlLog.push(text);
    const err = failWith && failWith(text);
    if (err) throw err;
    if (/INNER JOIN program_applications/.test(text)) return { rows: [] };
    return { rows: listingRows };
  });
}

async function call(kind, userId = 'u1') {
  mockGetServerSession.mockResolvedValue({ user: { role: 'student', id: userId, tenantId: 't1' } });
  return GET({ url: `http://localhost/api/student/program-opportunities?kind=${kind}` });
}

beforeEach(() => {
  jest.clearAllMocks();
  invalidateStudentOpportunityListCache();
  sqlLog = [];
  failWith = null;
  mockIsAlumni = false;
  listingRows = [];
  installDb();
});

describe('4.2 SQL scope: alumni columns are selected for alumni jobs only', () => {
  it('kind=job selects the five columns in both the shared and the per-student query', async () => {
    mockIsAlumni = true;
    listingRows = [ALUMNI_ROW];
    const res = await call('job');
    expect(res.status).toBe(200);
    const shared = sqlLog.filter((s) => !/INNER JOIN program_applications/.test(s));
    const own = sqlLog.filter((s) => /INNER JOIN program_applications/.test(s));
    expect(shared.length).toBe(1);
    expect(own.length).toBe(1);
    expect(shared.every(hasAlumniCols)).toBe(true);
    expect(own.every(hasAlumniCols)).toBe(true);
  });

  it.each(['internship', 'project', 'hackathon'])('kind=%s does not select them and returns no alumni keys', async (kind) => {
    listingRows = [{ ...INTERNSHIP_ROW, job_type: kind === 'project' ? 'short_project' : kind === 'hackathon' ? 'hackathon' : 'internship' }];
    const res = await call(kind);
    const body = await res.json();
    expect(sqlLog.every(hasNoAlumniCols)).toBe(true);
    expect(body.items).toHaveLength(1);
    for (const k of ['locations', 'workMode', 'seniorityLevel', 'minExperienceYears', 'maxExperienceYears']) expect(body.items[0]).not.toHaveProperty(k);
  });

  it('visibility, publication and approval conditions are unchanged for alumni jobs', async () => {
    mockIsAlumni = true;
    listingRows = [ALUMNI_ROW];
    await call('job');
    const shared = sqlLog.find((s) => !/INNER JOIN program_applications/.test(s));
    expect(shared).toContain("jp.status = 'published'");
    expect(shared).toContain('job_posting_visibility');
    expect(shared).toContain("ea.status = 'approved'");
    expect(shared).toContain("jpv.college_status = 'approved'");
    expect(shared).toContain('/*jp_not_deleted*/');
    const own = sqlLog.find((s) => /INNER JOIN program_applications/.test(s));
    expect(own).toContain('/*pa_not_deleted*/');
    expect(own).toContain('/*jp_not_deleted*/');
  });
});

describe('4.1 response for alumni jobs', () => {
  it('returns the new attributes', async () => {
    mockIsAlumni = true;
    listingRows = [ALUMNI_ROW];
    const body = await (await call('job')).json();
    expect(body.items[0]).toMatchObject({
      id: 'job-a', isAlumniJob: true, locations: ['Bangalore'], workMode: 'remote', seniorityLevel: 'mid', minExperienceYears: 2, maxExperienceYears: 5,
    });
  });

  it('the shared cache holds the new fields (posting attributes) and still no per-student fields', async () => {
    mockIsAlumni = true;
    listingRows = [ALUMNI_ROW];
    await call('job', 'u1');
    const cached = getStudentOpportunityListCache(['t1'], 'job').payload.items;
    expect(cached[0]).toMatchObject({ workMode: 'remote', locations: ['Bangalore'] });
    expect(cached[0].hasApplied).toBe(false);
    expect(cached[0].applicationStatus).toBeNull();
    const sharedCallsBefore = sqlLog.filter((s) => !/INNER JOIN program_applications/.test(s)).length;
    await call('job', 'u2');
    expect(sqlLog.filter((s) => !/INNER JOIN program_applications/.test(s)).length).toBe(sharedCallsBefore);
  });
});

describe('4.2 missing-column fallback', () => {
  const missing = (col) => Object.assign(new Error(`column jp.${col} does not exist`), { code: '42703' });

  it('retries without the alumni columns when one is missing; fields come back null; the list still loads', async () => {
    mockIsAlumni = true;
    listingRows = [{ ...ALUMNI_ROW, locations: undefined, work_mode: undefined, seniority_level: undefined, min_experience_years: undefined, max_experience_years: undefined }];
    failWith = (sql) => (hasAlumniCols(sql) ? missing('work_mode') : null);
    const res = await call('job');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items[0]).toMatchObject({ id: 'job-a', locations: null, workMode: null, seniorityLevel: null, minExperienceYears: null, maxExperienceYears: null });
    // first attempt with columns, then the retry without, for each of the two queries
    expect(sqlLog.filter(hasAlumniCols).length).toBe(2);
    expect(sqlLog.filter(hasNoAlumniCols).length).toBe(2);
  });

  it.each(['locations', 'seniority_level', 'min_experience_years', 'max_experience_years'])('also handles a missing %s column', async (col) => {
    mockIsAlumni = true;
    listingRows = [ALUMNI_ROW];
    failWith = (sql) => (hasAlumniCols(sql) ? missing(col) : null);
    expect((await call('job')).status).toBe(200);
  });

  it('does NOT swallow other missing-column errors', async () => {
    mockIsAlumni = true;
    listingRows = [ALUMNI_ROW];
    failWith = () => Object.assign(new Error('column jp.internship_start_date does not exist'), { code: '42703' });
    const res = await call('job');
    expect(res.status).toBe(500);
  });

  it('does not swallow other error codes even if the message names a column', async () => {
    mockIsAlumni = true;
    listingRows = [ALUMNI_ROW];
    failWith = () => Object.assign(new Error('deadlock while reading work_mode'), { code: '40P01' });
    expect((await call('job')).status).toBe(500);
  });

  it('campus kinds never retry (no alumni columns to drop)', async () => {
    listingRows = [INTERNSHIP_ROW];
    failWith = () => Object.assign(new Error('column jp.work_mode does not exist'), { code: '42703' });
    expect((await call('internship')).status).toBe(500);
    expect(sqlLog).toHaveLength(1);
  });
});

describe('gating is unchanged', () => {
  it('a campus student cannot request alumni jobs; an alumnus cannot request campus kinds', async () => {
    mockIsAlumni = false;
    expect((await call('job')).status).toBe(403);
    mockIsAlumni = true;
    expect((await call('internship')).status).toBe(403);
    expect((await call('hackathon')).status).toBe(403);
    expect(sqlLog).toHaveLength(0);
  });
});