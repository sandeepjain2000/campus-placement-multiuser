/**
 * Student A hides a posting. Student B on the same campus still sees it.
 * The shared cache keeps the unfiltered tenant list and never stores exclusion fields.
 */
const mockGetServerSession = jest.fn();
const mockQuery = jest.fn();

jest.mock('next-auth/next', () => ({
  getServerSession: (...args) => mockGetServerSession(...args),
}));
jest.mock('@/lib/db', () => ({ query: (...args) => mockQuery(...args) }));
jest.mock('@/lib/sessionTenant', () => ({
  resolveStudentPlacementTenantIds: jest.fn(async () => [TENANT]),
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
jest.mock('@/lib/studentApplyProfile', () => ({ loadStudentApplyProfile: jest.fn(async () => null) }));
jest.mock('@/lib/studentBrowseGate', () => ({
  getStudentBrowseGate: jest.fn(async () => ({
    canBrowseListings: true,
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
jest.mock('@/lib/internshipPlacementRules', () => ({
  ...jest.requireActual('@/lib/internshipPlacementRules'),
  getStudentInternshipSelectionLock: jest.fn(async () => ({
    locked: false,
    selectedJobId: null,
    selection: null,
  })),
}));
jest.mock('@/lib/studentAlumniServer', () => ({
  resolveAlumniStudentFlag: jest.fn(async () => false),
}));
jest.mock('@/lib/migrationReady', () => ({
  jobPostingNotDeletedSql: jest.fn(async () => ''),
  jobVisibilityCollegeApprovedSql: jest.fn(async () => ''),
  programApplicationNotDeletedSql: jest.fn(async () => ''),
  applicationNotDeletedSql: jest.fn(async () => ''),
  hasColumn: jest.fn(async () => true),
}));

const TENANT = 'a1000000-0000-0000-0000-000000000001';
const {
  getStudentOpportunityListCache,
  invalidateStudentOpportunityListCache,
} = require('@/lib/jobPostingPublishState');
const { resetExclusionTableCache } = require('@/lib/studentOpportunityExclusions');
const { GET } = require('../route');

const JOB_A = {
  id: 'job-listed-1',
  title: 'Analyst',
  job_type: 'internship',
  status: 'published',
  created_at: '2026-12-01T00:00:00Z',
};
const JOB_B = {
  id: 'job-listed-2',
  title: 'Analyst',
  job_type: 'internship',
  status: 'published',
  created_at: '2026-11-01T00:00:00Z',
};

let exclusionsByStudent;
let draftsByStudent;
let applicationRecordsByStudent;
let tablePresent;
let exclusionSelects;
let draftSelects;
let applicationRecordSelects;

function listingRow(job) {
  return {
    ...job,
    description: '',
    skills_required: [],
    employer_id: 'emp-1',
    company_name: 'Acme',
    website: null,
    application_id: null,
    application_status: null,
    applied_at: null,
  };
}

function installDb() {
  mockQuery.mockImplementation(async (sql, params) => {
    const text = String(sql);
    if (text.includes("to_regclass('public.student_opportunity_exclusions')")) {
      return { rows: [{ present: tablePresent }] };
    }
    if (text.includes("to_regclass('public.student_application_drafts')")) {
      return { rows: [{ present: true }] };
    }
    if (text.includes('FROM student_opportunity_exclusions')) {
      exclusionSelects += 1;
      const studentId = params[0];
      return { rows: (exclusionsByStudent[studentId] || []).map((job_id) => ({ drive_id: null, job_id })) };
    }
    if (text.includes('FROM student_application_drafts')) {
      draftSelects += 1;
      const studentId = params[0];
      return { rows: (draftsByStudent[studentId] || []).map((job_id) => ({ drive_id: null, job_id })) };
    }
    if (text.includes('FROM program_applications pa') && text.includes('pa.job_id AS id')) {
      applicationRecordSelects += 1;
      const studentId = params[0];
      return { rows: (applicationRecordsByStudent[studentId] || []).map((id) => ({ id })) };
    }
    if (text.includes('FROM job_postings jp')) {
      if (/INNER JOIN program_applications/.test(text)) return { rows: [] };
      return { rows: [listingRow(JOB_A), listingRow(JOB_B)] };
    }
    return { rows: [] };
  });
}

async function listFor(userId) {
  mockGetServerSession.mockResolvedValue({ user: { role: 'student', id: userId, tenantId: TENANT } });
  const res = await GET({ url: 'http://localhost/api/student/program-opportunities?kind=internship' });
  expect(res.status).toBe(200);
  return res.json();
}

describe('program listing exclusions stay per student', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    invalidateStudentOpportunityListCache();
    resetExclusionTableCache();
    tablePresent = true;
    exclusionSelects = 0;
    draftSelects = 0;
    applicationRecordSelects = 0;
    exclusionsByStudent = { 'profile-u-a': ['job-listed-1'] };
    draftsByStudent = {};
    applicationRecordsByStudent = {};
    installDb();
  });

  it('hides the posting only for the student who marked it, and leaves a same-title row visible', async () => {
    const a = await listFor('u-a');
    expect(a.items.map((row) => row.id)).toEqual(['job-listed-2']);
    expect(a.notInterestedItems.map((row) => row.id)).toEqual(['job-listed-1']);
    expect(a.notInterestedAvailable).toBe(true);

    const b = await listFor('u-b');
    expect(b.items.map((row) => row.id).sort()).toEqual(['job-listed-1', 'job-listed-2']);
    expect(b.notInterestedItems).toEqual([]);
  });

  it('does not write a student-filtered list into the shared cache', async () => {
    await listFor('u-a');
    const cached = getStudentOpportunityListCache([TENANT], 'internship');
    expect(cached.payload.items.map((row) => row.id).sort()).toEqual(['job-listed-1', 'job-listed-2']);
    for (const item of cached.payload.items) {
      expect(item.hasApplied).toBe(false);
      expect(item.hasDraft).toBeUndefined();
      expect(item.excluded).toBeUndefined();
    }
  });

  it('uses one exclusion query and one draft query, not one query per row', async () => {
    await listFor('u-a');
    expect(exclusionSelects).toBe(1);
    expect(draftSelects).toBe(1);
    expect(applicationRecordSelects).toBe(1);
  });

  it('keeps a withdrawn or rejected application visible even if an exclusion row exists', async () => {
    applicationRecordsByStudent['profile-u-a'] = ['job-listed-1'];
    const a = await listFor('u-a');
    expect(a.items.map((row) => row.id).sort()).toEqual(['job-listed-1', 'job-listed-2']);
    expect(a.items.find((row) => row.id === 'job-listed-1').hasApplicationRecord).toBe(true);
    expect(a.notInterestedItems).toEqual([]);
  });

  it('hides nothing when the exclusion table is missing', async () => {
    tablePresent = false;
    const a = await listFor('u-a');
    expect(a.items.map((row) => row.id).sort()).toEqual(['job-listed-1', 'job-listed-2']);
    expect(a.notInterestedItems).toEqual([]);
    expect(a.notInterestedAvailable).toBe(false);
  });

  it('keeps a drafted posting on the normal list even if an exclusion row exists', async () => {
    draftsByStudent['profile-u-a'] = ['job-listed-1'];
    const a = await listFor('u-a');
    expect(a.items.map((row) => row.id)).toContain('job-listed-1');
    expect(a.items.find((row) => row.id === 'job-listed-1').hasDraft).toBe(true);
    expect(a.notInterestedItems).toEqual([]);
  });
});
