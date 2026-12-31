/** /auth/continue: returns to Alerts only for the exact allowlisted value, otherwise the role home as before (AC-40). */
const mockGetToken = jest.fn();
const mockLog = jest.fn(async () => {});
jest.mock('next-auth/jwt', () => ({ getToken: (...a) => mockGetToken(...a) }));
jest.mock('@/lib/platformErrorLog', () => ({
  getRequestIp: () => '127.0.0.1',
  writePlatformErrorLog: (...a) => mockLog(...a),
}));

const { GET } = require('../route');

const ROLES = { student: '/dashboard/student', employer: '/dashboard/employer', college_admin: '/dashboard/college', placement_committee: '/dashboard/college', super_admin: '/dashboard/admin' };
const go = async (qs, role) => {
  mockGetToken.mockResolvedValue(role ? { role } : null);
  const res = await GET({ url: `http://localhost:3000/auth/continue${qs}`, headers: { get: () => 'sessioncookie' } });
  return new URL(res.headers.get('location'));
};

describe('GET /auth/continue', () => {
  beforeEach(() => { mockGetToken.mockReset(); mockLog.mockClear(); });

  test.each(Object.entries(ROLES))('%s: no value goes to the role home', async (role, home) => {
    expect((await go('', role)).pathname).toBe(home);
  });

  test.each(Object.keys(ROLES))('%s: the allowlisted value goes to Alerts', async (role) => {
    expect((await go('?next=%2Fdashboard%2Falerts', role)).pathname).toBe('/dashboard/alerts');
  });

  test.each([
    '?next=%2Fdashboard%2Fadmin',
    '?next=https%3A%2F%2Fevil.test%2F',
    '?next=%2F%2Fevil.test',
    '?next=%252Fdashboard%252Falerts',
    '?next=%2Fdashboard%2Falerts%2F',
    '?next=%2Fdashboard%2Falerts%3Fx%3D1',
    '?next=%2Fdashboard%2Falerts&next=%2Fdashboard%2Fadmin',
    '?next=',
    `?next=${'a'.repeat(3000)}`,
  ])('malformed %s goes to the role home on this host', async (qs) => {
    const loc = await go(qs, 'student');
    expect(loc.pathname).toBe('/dashboard/student');
    expect(loc.host).toBe('localhost:3000');
  });

  test('without a session the value is ignored, the failure is logged, and the user returns to sign-in', async () => {
    const loc = await go('?next=%2Fdashboard%2Falerts', null);
    expect(loc.pathname).toBe('/login');
    expect(loc.searchParams.get('error')).toBe('session');
    expect(mockLog).toHaveBeenCalled();
  });

  test('an unknown role is not trusted with the value', async () => {
    const loc = await go('?next=%2Fdashboard%2Falerts', 'visitor');
    expect(loc.pathname).toBe('/login');
  });
});
