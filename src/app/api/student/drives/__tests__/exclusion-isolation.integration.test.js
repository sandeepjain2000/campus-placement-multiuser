const mockGetServerSession = jest.fn();
const mockQuery = jest.fn();

jest.mock('next-auth/next', () => ({ getServerSession: (...args) => mockGetServerSession(...args) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: (...args) => mockQuery(...args) }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (handlers) => handlers }));
jest.mock('@/lib/studentAlumniServer', () => ({ resolveAlumniStudentFlag: jest.fn(async () => false) }));
jest.mock('@/lib/studentServer', () => ({
  getOrCreateStudentProfileId: jest.fn(async (userId) => `profile-${userId}`),
}));
jest.mock('@/lib/applicationOutcomeSync', () => ({
  reconcileApplicationsWithOffersForStudent: jest.fn(async () => {}),
}));
jest.mock('@/lib/studentApplyEligibility', () => ({
  getStudentApplyGate: jest.fn(async () => ({
    hasResume: true,
    placementLocked: false,
    canApply: true,
    applyBlockedReason: null,
  })),
}));
jest.mock('@/lib/studentCv', () => ({
  getStudentCampusCvVerificationGate: jest.fn(async () => ({
    required: false,
    hasVerifiedCv: true,
    applyBlockedReason: null,
  })),
}));
jest.mock('@/lib/collegeCvVerification', () => ({
  mergeCampusCvVerificationApplyGate: (gate) => gate,
}));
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
jest.mock('@/lib/studentApplyProfile', () => ({ loadStudentApplyProfile: jest.fn(async () => ({})) }));

const { resetExclusionTableCache } = require('@/lib/studentOpportunityExclusions');
const { GET } = require('../route');

const DRIVES = [
  {
    id: 'drive-1',
    company: 'Acme',
    role: 'Analyst',
    date: '2026-12-30',
    type: 'on_campus',
    status: 'approved',
    applied: false,
    application_status: null,
  },
  {
    id: 'drive-2',
    company: 'Beta',
    role: 'Analyst',
    date: '2026-12-31',
    type: 'on_campus',
    status: 'approved',
    applied: false,
    application_status: null,
  },
];

let exclusionsByStudent;

function installDb() {
  mockQuery.mockImplementation(async (sql, params) => {
    const text = String(sql);
    if (text.includes("to_regclass('public.student_opportunity_exclusions')")) {
      return { rows: [{ present: true }] };
    }
    if (text.includes("to_regclass('public.student_application_drafts')")) {
      return { rows: [{ present: true }] };
    }
    if (text.includes('FROM student_opportunity_exclusions')) {
      const studentId = params[0];
      return { rows: (exclusionsByStudent[studentId] || []).map((drive_id) => ({ drive_id, job_id: null })) };
    }
    if (text.includes('FROM student_application_drafts')) return { rows: [] };
    if (text.includes('FROM placement_drives d')) return { rows: DRIVES };
    return { rows: [] };
  });
}

async function listFor(userId) {
  mockGetServerSession.mockResolvedValue({
    user: { role: 'student', id: userId, tenantId: 'tenant-1' },
  });
  const res = await GET();
  expect(res.status).toBe(200);
  return res.json();
}

describe('drive listing exclusions stay per student', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetExclusionTableCache();
    exclusionsByStudent = { 'profile-u-a': ['drive-1'] };
    installDb();
  });

  it('hides a drive only for the student who marked it', async () => {
    const a = await listFor('u-a');
    expect(a.drives.map((row) => row.id)).toEqual(['drive-2']);
    expect(a.notInterestedDrives.map((row) => row.id)).toEqual(['drive-1']);

    const b = await listFor('u-b');
    expect(b.drives.map((row) => row.id).sort()).toEqual(['drive-1', 'drive-2']);
    expect(b.notInterestedDrives).toEqual([]);
  });
});
