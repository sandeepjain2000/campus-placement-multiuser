/** @jest-environment node */
const mockGetServerSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/platformSettings', () => ({ getPlatformSettings: async () => ({}) }));

const { GET } = require('../route');

test('student receives active built-in catalogue entries', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'u1', role: 'student' } });
  const res = await GET();
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.source).toBe('built-in');
  expect(body.entries).toHaveLength(61);
  expect(body.entries[0]).toHaveProperty('name');
});

test('employer is refused', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'e1', role: 'employer' } });
  expect((await GET()).status).toBe(401);
});
