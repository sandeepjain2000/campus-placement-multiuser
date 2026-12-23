/**
 * Regression: the shared student opportunity list cache must never carry one student's
 * application state or applied-only postings to another student on the same campus.
 *
 * The DB is a small in-memory fake that answers the three SQL shapes the route may issue:
 *  - legacy single query (LEFT JOIN program_applications): listed rows + the caller's own applications
 *  - shared listing query (no program_applications): tenant-visible, published, approved rows only
 *  - per-student query (INNER JOIN program_applications): the caller's own applications only
 * so the same tests can fail on the old code and pass on the fix.
 */
const mockGetServerSession = jest.fn();
const mockQuery = jest.fn();

jest.mock('next-auth/next', () => ({
  getServerSession: (...args) => mockGetServerSession(...args),
}));

jest.mock('@/lib/db', () => ({
  query: (...args) => mockQuery(...args),
}));

const TENANT = 'a1000000-0000-0000-0000-000000000001';
const OTHER_TENANT = 'a2000000-0000-0000-0000-000000000002';
let mockTenantIds = [TENANT];

jest.mock('@/lib/sessionTenant', () => ({
  resolveStudentPlacementTenantIds: jest.fn(async () => mockTenantIds),
}));

jest.mock('@/lib/studentServer', () => ({
  getOrCreateStudentProfileId: jest.fn(async (userId) => `profile-${userId}`),
}));

jest.mock('@/lib/studentApplyEligibility', () => ({
  getStudentApplyGate: jest.fn(async () => ({
    hasResume: true,
    placementLocked: false,
    canApply: true,
    applyBlockedReason: null,
  })),
}));

jest.mock('@/lib/studentApplyProfile', () => ({
  loadStudentApplyProfile: jest.fn(async () => null),
}));

const mockGateClosedProfiles = new Set();
jest.mock('@/lib/studentBrowseGate', () => ({
  getStudentBrowseGate: jest.fn(async (profileId) => ({
    canBrowseListings: !mockGateClosedProfiles.has(profileId),
    profileComplete: true,
    hasResume: true,
    browseGateTitle: null,
    browseGateMessage: null,
    profileMissingLabels: [],
  })),
}));

jest.mock('@/lib/studentCv', () => ({
  getStudentCampusCvVerificationGate: jest.fn(async () => ({
    required: false,
    hasVerifiedCv: true,
    applyBlockedReason: null,
  })),
}));

const mockInternshipLocks = new Map();
jest.mock('@/lib/internshipPlacementRules', () => ({
  ...jest.requireActual('@/lib/internshipPlacementRules'),
  getStudentInternshipSelectionLock: jest.fn(async (profileId) =>
    mockInternshipLocks.get(profileId) || { locked: false, selectedJobId: null, selection: null },
  ),
}));

jest.mock('@/lib/studentAlumniServer', () => ({
  resolveAlumniStudentFlag: jest.fn(async () => false),
}));

jest.mock('@/lib/migrationReady', () => ({
  jobPostingNotDeletedSql: jest.fn(async () => 'AND jp.is_deleted = false /*jp_not_deleted*/'),
  jobVisibilityCollegeApprovedSql: jest.fn(async () => "AND jpv.college_status = 'approved'"),
  programApplicationNotDeletedSql: jest.fn(async () => 'AND pa.is_deleted = false /*pa_not_deleted*/'),
}));

const {
  getStudentOpportunityListCache,
  invalidateStudentOpportunityListCache,
} = require('@/lib/jobPostingPublishState');
const { GET } = require('../route');

const STUDENT_A = 'u-a';
const STUDENT_B = 'u-b';

/** Postings. `listed` = published and college+employer approved for TENANT. */
const POSTINGS = {
  listedOne: {
    id: 'job-listed-1',
    title: 'Listed One',
    job_type: 'internship',
    status: 'published',
    created_at: '2026-12-01T00:00:00Z',
    listed: true,
  },
  listedTwo: {
    id: 'job-listed-2',
    title: 'Listed Two',
    job_type: 'internship',
    status: 'published',
    created_at: '2026-11-01T00:00:00Z',
    listed: true,
  },
  closedApplied: {
    id: 'job-closed-applied',
    title: 'Closed After Applying',
    job_type: 'internship',
    status: 'closed',
    created_at: '2026-10-01T00:00:00Z',
    listed: false,
  },
  hackathonApplied: {
    id: 'job-hackathon-applied',
    title: 'Hackathon Applied',
    job_type: 'hackathon',
    status: 'closed',
    created_at: '2026-10-02T00:00:00Z',
    listed: false,
  },
};

/** userId -> list of { job, status, applied_at } */
let applications;

function rowFor(job, app) {
  const { listed, ...columns } = job;
  return {
    ...columns,
    description: '',
    skills_required: ['General'],
    employer_id: 'emp-1',
    company_name: 'Acme',
    website: null,
    application_id: app ? `app-${job.id}` : null,
    application_status: app ? app.status : null,
    applied_at: app ? app.applied_at : null,
  };
}

function installFakeDb() {
  mockQuery.mockImplementation(async (sql, params) => {
    const text = String(sql);
    if (!text.includes('FROM job_postings jp')) return { rows: [] };

    const isLegacy = /LEFT JOIN program_applications/.test(text);
    const isPerStudent = /INNER JOIN program_applications/.test(text);
    const types = params[params.length - 1];
    const typeOk = (job) => types.includes(job.job_type);

    if (isPerStudent) {
      const userId = params[0];
      const rows = (applications[userId] || [])
        .filter((a) => typeOk(a.job))
        .map((a) => rowFor(a.job, a));
      return { rows };
    }

    const tenantIds = params.slice(0, params.length - (isLegacy ? 2 : 1));
    const visible = tenantIds.includes(TENANT);
    const listedRows = Object.values(POSTINGS)
      .filter((job) => job.listed && visible && typeOk(job))
      .map((job) => ({ job }));

    if (isLegacy) {
      const userId = params[params.length - 2];
      const mine = applications[userId] || [];
      const mineById = new Map(mine.map((a) => [a.job.id, a]));
      const rows = listedRows.map(({ job }) => rowFor(job, mineById.get(job.id) || null));
      for (const a of mine) {
        if (typeOk(a.job) && !listedRows.some(({ job }) => job.id === a.job.id)) {
          rows.push(rowFor(a.job, a));
        }
      }
      // Legacy SQL: ORDER BY COALESCE(pa.applied_at, jp.created_at) DESC
      const key = (r) => new Date(r.applied_at || r.created_at).getTime();
      rows.sort((x, y) => key(y) - key(x));
      return { rows };
    }

    // Shared SQL: ORDER BY jp.created_at DESC
    return {
      rows: listedRows
        .map(({ job }) => rowFor(job, null))
        .sort((x, y) => new Date(y.created_at) - new Date(x.created_at)),
    };
  });
}

async function listFor(userId, kind = 'internship') {
  mockGetServerSession.mockResolvedValue({ user: { role: 'student', id: userId, tenantId: TENANT } });
  const res = await GET({ url: `http://localhost/api/student/program-opportunities?kind=${kind}` });
  expect(res.status).toBe(200);
  return res.json();
}

const byId = (body) => Object.fromEntries(body.items.map((i) => [i.id, i]));

describe('student program-opportunities list cache isolation (two students, same campus)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    invalidateStudentOpportunityListCache();
    mockTenantIds = [TENANT];
    mockGateClosedProfiles.clear();
    mockInternshipLocks.clear();
    applications = {
      [STUDENT_A]: [
        { job: POSTINGS.listedOne, status: 'shortlisted', applied_at: '2026-12-05T00:00:00Z' },
        { job: POSTINGS.closedApplied, status: 'applied', applied_at: '2026-12-02T00:00:00Z' },
        { job: POSTINGS.hackathonApplied, status: 'applied', applied_at: '2026-12-03T00:00:00Z' },
      ],
      [STUDENT_B]: [],
    };
    installFakeDb();
  });

  it('student B does not inherit student A application status when A loads first', async () => {
    const a = await listFor(STUDENT_A);
    expect(byId(a)['job-listed-1']).toMatchObject({ hasApplied: true, applicationStatus: 'shortlisted' });

    const b = await listFor(STUDENT_B);
    expect(byId(b)['job-listed-1']).toMatchObject({ hasApplied: false, applicationStatus: null });
  });

  it('student A still gets their own status when B loaded (and filled the cache) first', async () => {
    const b = await listFor(STUDENT_B);
    expect(byId(b)['job-listed-1'].hasApplied).toBe(false);

    const a = await listFor(STUDENT_A);
    expect(byId(a)['job-listed-1']).toMatchObject({ hasApplied: true, applicationStatus: 'shortlisted' });
  });

  it('two students who both applied each see their own application status', async () => {
    applications[STUDENT_B] = [
      { job: POSTINGS.listedOne, status: 'rejected', applied_at: '2026-12-06T00:00:00Z' },
    ];
    const a = await listFor(STUDENT_A);
    const b = await listFor(STUDENT_B);
    expect(byId(a)['job-listed-1'].applicationStatus).toBe('shortlisted');
    expect(byId(b)['job-listed-1'].applicationStatus).toBe('rejected');
  });

  it('a posting visible to A only through their own application stays hidden from B', async () => {
    const a = await listFor(STUDENT_A);
    expect(byId(a)['job-closed-applied']).toMatchObject({ hasApplied: true, applicationStatus: 'applied' });

    const b = await listFor(STUDENT_B);
    expect(b.items.map((i) => i.id)).not.toContain('job-closed-applied');
    expect(b.items.map((i) => i.id).sort()).toEqual(['job-listed-1', 'job-listed-2']);
  });

  it('keeps the applied-only posting for A after B has filled the cache', async () => {
    await listFor(STUDENT_B);
    const a = await listFor(STUDENT_A);
    expect(a.items.map((i) => i.id)).toContain('job-closed-applied');
  });

  it('never stores per-student fields or applied-only rows in the shared cache', async () => {
    await listFor(STUDENT_A);
    const cached = getStudentOpportunityListCache([TENANT], 'internship');
    expect(cached).not.toBeNull();
    const items = cached.payload.items;
    expect(items.map((i) => i.id).sort()).toEqual(['job-listed-1', 'job-listed-2']);
    for (const item of items) {
      expect(item.hasApplied).toBe(false);
      expect(item.applicationStatus).toBeNull();
    }
  });

  it('shared caching is still used (second student does not re-run the shared listing query)', async () => {
    await listFor(STUDENT_A);
    await listFor(STUDENT_B);
    const sharedCalls = mockQuery.mock.calls.filter(
      ([sql]) =>
        String(sql).includes('FROM job_postings jp') && !/program_applications/.test(String(sql)),
    );
    // Legacy code issues one query per user and never emits a no-program_applications query,
    // so this only passes once the shared query exists and is cached across students.
    expect(sharedCalls).toHaveLength(1);
  });

  it('keeps opportunity-type scoping: an applied hackathon never appears in the internship list', async () => {
    const a = await listFor(STUDENT_A, 'internship');
    expect(a.items.map((i) => i.id)).not.toContain('job-hackathon-applied');
    const h = await listFor(STUDENT_A, 'hackathon');
    expect(h.items.map((i) => i.id)).toEqual(['job-hackathon-applied']);
  });

  it('applies soft-delete filters to the per-student applied lookup too', async () => {
    await listFor(STUDENT_A);
    const perStudent = mockQuery.mock.calls
      .map(([sql]) => String(sql))
      .filter((sql) => /INNER JOIN program_applications/.test(sql));
    expect(perStudent.length).toBeGreaterThan(0);
    for (const sql of perStudent) {
      expect(sql).toContain('/*jp_not_deleted*/');
      expect(sql).toContain('/*pa_not_deleted*/');
    }
  });

  it('does not leak across tenants: a student on another campus gets a different cache entry', async () => {
    await listFor(STUDENT_A);
    mockTenantIds = [OTHER_TENANT];
    const other = await listFor(STUDENT_B);
    expect(other.items).toEqual([]);
    expect(getStudentOpportunityListCache([TENANT], 'internship').payload.items).toHaveLength(2);
  });

  it('closed browse gate returns no items and does not fill the shared cache', async () => {
    mockGateClosedProfiles.add(`profile-${STUDENT_A}`);
    const a = await listFor(STUDENT_A);
    expect(a.canBrowseListings).toBe(false);
    expect(a.items).toEqual([]);
    expect(getStudentOpportunityListCache([TENANT], 'internship')).toBeNull();
  });

  it('internship selection lock still narrows only the locked student', async () => {
    mockInternshipLocks.set(`profile-${STUDENT_A}`, {
      locked: true,
      selectedJobId: 'job-listed-1',
      selection: { jobId: 'job-listed-1', title: 'Listed One', companyName: 'Acme', website: null, status: 'shortlisted' },
    });
    const a = await listFor(STUDENT_A);
    expect(a.items.map((i) => i.id)).toEqual(['job-listed-1']);
    expect(a.internshipLocked).toBe(true);

    const b = await listFor(STUDENT_B);
    expect(b.internshipLocked).toBe(false);
    expect(b.items.map((i) => i.id).sort()).toEqual(['job-listed-1', 'job-listed-2']);
  });

  it('orders a student list as before: applied postings by applied_at, others by created_at', async () => {
    const a = await listFor(STUDENT_A);
    // listed-1 applied 12-05, closed-applied applied 12-02, listed-2 created 11-01
    expect(a.items.map((i) => i.id)).toEqual(['job-listed-1', 'job-closed-applied', 'job-listed-2']);
  });
});
