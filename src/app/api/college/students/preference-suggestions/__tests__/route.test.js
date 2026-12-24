/** @jest-environment node */
const mockGetServerSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/sessionTenant', () => ({ resolveCollegeStaffTenantFromSession: async () => 'tenant-1' }));

const mockLoad = jest.fn();
jest.mock('@/lib/studentPreferenceSuggestions', () => ({
  loadCollegePreferenceSuggestions: (...args) => mockLoad(...args),
}));

const { GET } = require('../route');

beforeEach(() => {
  mockLoad.mockReset();
  mockLoad.mockResolvedValue({ titles: ['Finance Analyst'], locations: ['India'] });
});

test('unauthenticated request is refused', async () => {
  mockGetServerSession.mockResolvedValue(null);
  const res = await GET();
  expect(res.status).toBe(401);
  expect(mockLoad).not.toHaveBeenCalled();
});

test('employer cannot load college preference suggestions', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'e1', role: 'employer' } });
  expect((await GET()).status).toBe(401);
  expect(mockLoad).not.toHaveBeenCalled();
});

test('college staff receive titles and locations only', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'c1', role: 'college_admin' } });
  const res = await GET();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ titles: ['Finance Analyst'], locations: ['India'] });
  expect(mockLoad).toHaveBeenCalledWith('tenant-1');
});
