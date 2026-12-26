const mockGetServerSession = jest.fn();
const mockQuery = jest.fn();

jest.mock('next-auth/next', () => ({ getServerSession: (...args) => mockGetServerSession(...args) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: (...args) => mockQuery(...args) }));
jest.mock('@/lib/platformErrorRoute', () => ({
  withApiHandlers: (handlers) => handlers,
  respondPlatformError: jest.fn(),
}));
jest.mock('@/lib/studentAlumniServer', () => ({ resolveAlumniStudentFlag: jest.fn(async () => false) }));
jest.mock('@/lib/applicationOutcomeSync', () => ({
  reconcileApplicationsWithOffersForStudent: jest.fn(async () => {}),
}));
jest.mock('@/lib/migrationReady', () => ({
  jobPostingNotDeletedSql: jest.fn(async () => ''),
  programApplicationNotDeletedSql: jest.fn(async () => ''),
  placementDriveSalarySelectSql: jest.fn(async () => 'NULL AS salary'),
  applicationNotDeletedSql: jest.fn(async () => ''),
  placementDriveNotDeletedSql: jest.fn(async () => ''),
  hasColumn: jest.fn(async () => true),
}));
jest.mock('@/lib/studentProfileCompletion', () => ({
  evaluateStudentOverviewCompletion: jest.fn(async () => ({ complete: true })),
}));
jest.mock('@/lib/studentOffersCount', () => ({
  countStudentVisibleOffers: jest.fn(async () => 0),
}));

const { resetExclusionTableCache } = require('@/lib/studentOpportunityExclusions');
const { GET } = require('../route');

const DRIVES = [
  { id: 'd1', company: 'A', role: 'One', date: '2026-12-27', type: 'on_campus', status: 'approved' },
  { id: 'd2', company: 'B', role: 'Two', date: '2026-12-28', type: 'on_campus', status: 'approved' },
  { id: 'd3', company: 'C', role: 'Three', date: '2026-12-29', type: 'on_campus', status: 'approved' },
  { id: 'd4', company: 'D', role: 'Four', date: '2026-12-30', type: 'on_campus', status: 'approved' },
];

describe('student dashboard discovery exclusions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetExclusionTableCache();
    mockGetServerSession.mockResolvedValue({
      user: { role: 'student', id: 'user-1', tenantId: 'tenant-1' },
    });
    mockQuery.mockImplementation(async (sql, params) => {
      const text = String(sql);
      if (text.includes('FROM student_profiles sp WHERE sp.user_id')) {
        return { rows: [{ id: 'student-1' }] };
      }
      if (text.includes("to_regclass('public.student_opportunity_exclusions')")) {
        return { rows: [{ present: true }] };
      }
      if (text.includes("to_regclass('public.student_application_drafts')")) {
        return { rows: [{ present: true }] };
      }
      if (text.includes('FROM student_opportunity_exclusions')) {
        return { rows: [{ id: 'd1' }] };
      }
      if (text.includes('FROM placement_drives d')) {
        expect(text).toMatch(/LIMIT 3/);
        expect(text).toMatch(/NOT \(d\.id = ANY/);
        expect(params[1]).toEqual(['d1']);
        const hidden = new Set(params[1] || []);
        return { rows: DRIVES.filter((row) => !hidden.has(row.id)).slice(0, 3) };
      }
      if (text.includes('COUNT(*)')) return { rows: [{ totalApplications: 0, shortlisted: 0 }] };
      if (text.includes('FROM applications a')) return { rows: [] };
      return { rows: [] };
    });
  });

  it('skips a hidden first drive in SQL and fills the third slot from the next visible drive', async () => {
    const res = await GET({});
    expect(res.status).toBe(200);
    const body = await res.json();
    const ids = (body.recentDrives || []).map((row) => row.id);
    expect(ids).toEqual(['d2', 'd3', 'd4']);
    expect(body.stats.upcomingDrives).toBe(3);
  });
});
