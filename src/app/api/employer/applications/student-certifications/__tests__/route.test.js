/** @jest-environment node */
const mockGetServerSession = jest.fn();
jest.mock('next-auth', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const mockEmployerId = jest.fn(async () => 'emp-1');
const mockAccess = jest.fn(async () => true);
jest.mock('@/lib/employerApplicationAccess', () => ({
  getEmployerProfileId: (...a) => mockEmployerId(...a),
  canEmployerAccessStudent: (...a) => mockAccess(...a),
}));
const mockQuery = jest.fn(async () => ({
  rows: [{ id: 'c1', name: 'IELTS', issuer: '', issue_month: '', expiry_month: '', credential_id: '', credential_url: '', description: '', catalogue_entry_id: '', updated_at: '2026-12-23T10:00:00.000Z' }],
}));
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));

const { GET } = require('../route');
const STUDENT = '11111111-1111-4111-8111-111111111111';

test('employer with access can read', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'e1', role: 'employer' } });
  mockAccess.mockResolvedValue(true);
  const res = await GET({ url: `http://localhost/api/employer/applications/student-certifications?studentId=${STUDENT}` });
  expect(res.status).toBe(200);
  expect((await res.json()).certifications[0].name).toBe('IELTS');
});

test('employer without access is refused', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'e1', role: 'employer' } });
  mockAccess.mockResolvedValue(false);
  const res = await GET({ url: `http://localhost/api/employer/applications/student-certifications?studentId=${STUDENT}` });
  expect(res.status).toBe(403);
});
