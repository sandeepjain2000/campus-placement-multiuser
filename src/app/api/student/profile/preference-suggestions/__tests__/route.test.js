/** @jest-environment node */
const mockGetServerSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/studentAlumniServer', () => ({ resolveAlumniStudentFlag: async (_id, user) => Boolean(user?.isAlumni) }));
jest.mock('@/lib/sessionTenant', () => ({ resolveStudentPlacementTenantIds: async () => ['tenant-1'] }));
jest.mock('@/lib/studentServer', () => ({ getOrCreateStudentProfileId: async () => 'student-1' }));
jest.mock('@/lib/studentBrowseGate', () => ({ getStudentBrowseGate: async () => ({ canBrowseListings: true }) }));

const mockLoad = jest.fn();
jest.mock('@/lib/studentPreferenceSuggestions', () => ({
  loadStudentPreferenceSuggestions: (...args) => mockLoad(...args),
}));

const { GET } = require('../route');

beforeEach(() => {
  mockLoad.mockReset();
  mockLoad.mockResolvedValue({ titles: ['Software Engineer'], locations: ['Pune'] });
});

test('unauthenticated request is refused', async () => {
  mockGetServerSession.mockResolvedValue(null);
  expect((await GET()).status).toBe(401);
  expect(mockLoad).not.toHaveBeenCalled();
});

test('campus student suggestions stay on campus listing kinds', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'u1', role: 'student', tenantId: 'tenant-1' } });
  const res = await GET();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ titles: ['Software Engineer'], locations: ['Pune'] });
  expect(mockLoad).toHaveBeenCalledWith(expect.objectContaining({ isAlumni: false, canBrowse: true }));
});

test('alumni suggestions request alumni listing kinds', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'u2', role: 'student', tenantId: 'tenant-1', isAlumni: true } });
  const res = await GET();
  expect(res.status).toBe(200);
  expect(Object.keys(await res.json()).sort()).toEqual(['locations', 'titles']);
  expect(mockLoad).toHaveBeenCalledWith(expect.objectContaining({ isAlumni: true }));
});
