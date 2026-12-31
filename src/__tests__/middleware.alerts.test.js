/**
 * Middleware part of the Alerts return path (D11, AC-40). getToken is mocked; nothing else is.
 * Covers normal sign-in pages, forced login, every role, and malformed values.
 */
const mockGetToken = jest.fn();
jest.mock('next-auth/jwt', () => ({ getToken: (...a) => mockGetToken(...a) }));
// securityHeaders is an ES module at the repository root that Jest cannot parse; header details are not under test here.
jest.mock('@/lib/securityHeaders', () => ({
  applySecurityHeaders: () => {},
  buildContentSecurityPolicy: () => 'default-src \'self\'',
  shouldForceHttps: () => false,
}));

const { NextRequest } = require('next/server');
const proxy = require('../middleware').default;

const ROLES = ['student', 'employer', 'college_admin', 'placement_committee', 'super_admin'];
const HOME = {
  student: '/dashboard/student', employer: '/dashboard/employer', college_admin: '/dashboard/college',
  placement_committee: '/dashboard/college', super_admin: '/dashboard/admin',
};

const call = async (url, role) => {
  mockGetToken.mockResolvedValue(role ? { role, id: 'u1' } : null);
  const res = await proxy(new NextRequest(`http://localhost:3000${url}`));
  const loc = res.headers.get('location');
  return { status: res.status, location: loc ? new URL(loc) : null };
};

describe('middleware: return to Alerts', () => {
  beforeEach(() => mockGetToken.mockReset());

  test('signed out, opening Alerts, is sent to sign-in with the exact allowlisted value', async () => {
    const r = await call('/dashboard/alerts', null);
    expect(r.location.pathname).toBe('/login');
    expect(r.location.searchParams.getAll('next')).toEqual(['/dashboard/alerts']);
  });

  test.each(['/dashboard/student', '/dashboard/student/drives', '/dashboard/admin', '/dashboard/college/students', '/dashboard/alerts/extra'])(
    'signed out, opening %s, gets no return value',
    async (path) => {
      const r = await call(path, null);
      expect(r.location.pathname).toBe('/login');
      expect(r.location.searchParams.has('next')).toBe(false);
    },
  );

  test.each(ROLES)('%s signed in, opening /login with the Alerts value, goes to Alerts', async (role) => {
    const r = await call('/login?next=%2Fdashboard%2Falerts', role);
    expect(r.location.pathname).toBe('/dashboard/alerts');
  });

  test.each(ROLES)('%s signed in, opening /login with no value, goes to the role home as before', async (role) => {
    expect((await call('/login', role)).location.pathname).toBe(HOME[role]);
    expect((await call('/sign-in', role)).location.pathname).toBe(HOME[role]);
  });

  test.each([
    '/login?next=%2Fdashboard%2Fadmin',
    '/login?next=https%3A%2F%2Fevil.test',
    '/login?next=%2F%2Fevil.test',
    '/login?next=%252Fdashboard%252Falerts',
    '/login?next=%2Fdashboard%2Falerts%2F',
    '/login?next=%2Fdashboard%2Falerts&next=%2Fdashboard%2Fadmin',
    '/login?next=',
  ])('malformed %s goes to the role home, never anywhere else', async (url) => {
    const r = await call(url, 'student');
    expect(r.location.pathname).toBe('/dashboard/student');
    expect(r.location.host).toBe('localhost:3000');
  });

  test('forced sign-in (?force=1) is left alone so the account can be switched', async () => {
    const r = await call('/login?force=1&next=%2Fdashboard%2Falerts', 'student');
    expect(r.status).toBe(200);
    expect(r.location).toBeNull();
  });

  test('signed out on /login nothing is redirected', async () => {
    const r = await call('/login?next=%2Fdashboard%2Falerts', null);
    expect(r.status).toBe(200);
  });

  test('a signed-in user of any role can open Alerts (shared route) with no redirect', async () => {
    for (const role of ROLES) {
      const r = await call('/dashboard/alerts', role);
      expect([role, r.status, r.location]).toEqual([role, 200, null]);
    }
  });
});
