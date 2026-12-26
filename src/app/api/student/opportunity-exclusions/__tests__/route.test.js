const mockGetServerSession = jest.fn();
const mockAlumni = jest.fn(async () => false);
const mockProfile = jest.fn(async () => 'student-1');
const mockTenants = jest.fn(async () => ['tenant-1']);
const mockBrowse = jest.fn(async () => ({ canBrowseListings: true, browseGateMessage: null }));
const mockTable = jest.fn(async () => true);
const mockVisible = jest.fn(async () => true);
const mockHasApp = jest.fn(async () => false);
const mockHasDraft = jest.fn(async () => false);
const mockInsert = jest.fn(async () => {});
const mockDelete = jest.fn(async () => {});

jest.mock('next-auth/next', () => ({ getServerSession: (...args) => mockGetServerSession(...args) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (handlers) => handlers }));
jest.mock('@/lib/studentAlumniServer', () => ({ resolveAlumniStudentFlag: (...args) => mockAlumni(...args) }));
jest.mock('@/lib/studentServer', () => ({ getOrCreateStudentProfileId: (...args) => mockProfile(...args) }));
jest.mock('@/lib/sessionTenant', () => ({ resolveStudentPlacementTenantIds: (...args) => mockTenants(...args) }));
jest.mock('@/lib/studentBrowseGate', () => ({ getStudentBrowseGate: (...args) => mockBrowse(...args) }));
jest.mock('@/lib/studentOpportunityExclusions', () => {
  const actual = jest.requireActual('@/lib/studentOpportunityExclusions');
  return {
    ...actual,
    exclusionsTablePresent: (...args) => mockTable(...args),
    opportunityVisibleToStudent: (...args) => mockVisible(...args),
    studentHasApplication: (...args) => mockHasApp(...args),
    studentHasDraft: (...args) => mockHasDraft(...args),
    insertExclusion: (...args) => mockInsert(...args),
    deleteExclusion: (...args) => mockDelete(...args),
  };
});

const { POST, DELETE } = require('../route');

const JOB = '11111111-1111-4111-8111-111111111111';
const post = (body) => POST({ json: async () => body });
const del = (body) => DELETE({ json: async () => body });

beforeEach(() => {
  jest.clearAllMocks();
  mockGetServerSession.mockResolvedValue({ user: { role: 'student', id: 'user-1', tenantId: 'tenant-1' } });
  mockAlumni.mockResolvedValue(false);
  mockTable.mockResolvedValue(true);
  mockVisible.mockResolvedValue(true);
  mockHasApp.mockResolvedValue(false);
  mockHasDraft.mockResolvedValue(false);
});

describe('POST/DELETE /api/student/opportunity-exclusions', () => {
  it('refuses a signed-out caller', async () => {
    mockGetServerSession.mockResolvedValue(null);
    const res = await post({ kind: 'internship', opportunityId: JOB });
    expect(res.status).toBe(401);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('refuses a campus student hiding an alumni job', async () => {
    const res = await post({ kind: 'job', opportunityId: JOB });
    expect(res.status).toBe(403);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('refuses an opportunity the student cannot see', async () => {
    mockVisible.mockResolvedValue(false);
    const res = await post({ kind: 'internship', opportunityId: JOB });
    expect(res.status).toBe(404);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('refuses hide when an application or draft exists, including a rejected application', async () => {
    mockHasApp.mockResolvedValue(true);
    const res = await post({ kind: 'internship', opportunityId: JOB });
    expect(res.status).toBe(409);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('marks a visible internship and treats a duplicate mark as success', async () => {
    const first = await post({ kind: 'internship', opportunityId: JOB });
    const second = await post({ kind: 'internship', opportunityId: JOB });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(mockInsert).toHaveBeenCalledTimes(2);
    expect(mockInsert).toHaveBeenCalledWith({ studentId: 'student-1', kind: 'internship', opportunityId: JOB });
  });

  it('restores only through the session student id', async () => {
    const res = await del({ kind: 'internship', opportunityId: JOB, studentId: 'someone-else' });
    expect(res.status).toBe(200);
    expect(mockDelete).toHaveBeenCalledWith({ studentId: 'student-1', kind: 'internship', opportunityId: JOB });
  });

  it('returns 503 when the exclusion table is missing', async () => {
    mockTable.mockResolvedValue(false);
    const res = await post({ kind: 'internship', opportunityId: JOB });
    expect(res.status).toBe(503);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('refuses an alumni student hiding a campus internship', async () => {
    mockAlumni.mockResolvedValue(true);
    const res = await post({ kind: 'internship', opportunityId: JOB });
    expect(res.status).toBe(403);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('refuses hide when a draft exists', async () => {
    mockHasDraft.mockResolvedValue(true);
    const res = await post({ kind: 'internship', opportunityId: JOB });
    expect(res.status).toBe(409);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('returns 503 on restore when the exclusion table is missing', async () => {
    mockTable.mockResolvedValue(false);
    const res = await del({ kind: 'internship', opportunityId: JOB });
    expect(res.status).toBe(503);
    expect(mockDelete).not.toHaveBeenCalled();
  });
});
