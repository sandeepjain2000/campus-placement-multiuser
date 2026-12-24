/** @jest-environment node */
const mockGetServerSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const mockTenant = jest.fn(async () => 'tenant-1');
jest.mock('@/lib/sessionTenant', () => ({ resolveCollegeStaffTenantFromSession: (...a) => mockTenant(...a) }));

const STUDENT = '11111111-1111-4111-8111-111111111111';
const mockQuery = jest.fn(async (sql) => {
  if (/FROM student_profiles/.test(sql)) return { rows: [{ id: STUDENT }] };
  if (/FROM student_certifications/.test(sql)) {
    return { rows: [{ id: 'c1', name: 'IELTS', issuer: 'IELTS partners', issue_month: '2025-01', expiry_month: '', credential_id: '', credential_url: '', description: '', catalogue_entry_id: '', updated_at: '2026-12-23T10:00:00.000Z' }] };
  }
  throw new Error(sql);
});
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));

const { GET } = require('../route');

test('college staff of the tenant can read certifications', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'c1', role: 'college_admin' } });
  const res = await GET({}, { params: Promise.resolve({ id: STUDENT }) });
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.certifications[0].name).toBe('IELTS');
});

test('students cannot read the college certifications route', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 's1', role: 'student' } });
  const res = await GET({}, { params: Promise.resolve({ id: STUDENT }) });
  expect(res.status).toBe(401);
});
