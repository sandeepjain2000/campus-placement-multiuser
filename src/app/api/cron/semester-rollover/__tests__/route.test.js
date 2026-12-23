/**
 * /api/cron/semester-rollover must refuse every request when no cron secret is set.
 */
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (handlers) => handlers }));
const mockRun = jest.fn(async () => ({ rolled: 0 }));
jest.mock('@/lib/studentSemesterRollover', () => ({
  runSemesterRolloverAllTenants: (...a) => mockRun(...a),
  runSemesterRolloverForTenant: jest.fn(),
}));

const { GET, POST } = require('../route');

const saved = { ...process.env };
const req = (token) => ({
  headers: new Headers(token ? { authorization: `Bearer ${token}` } : {}),
  json: async () => ({}),
});

beforeEach(() => {
  mockRun.mockClear();
  delete process.env.CRON_SECRET;
  delete process.env.SEMESTER_ROLLOVER_CRON_SECRET;
  process.env.NODE_ENV = 'development';
});
afterAll(() => {
  process.env = saved;
});

describe('semester-rollover cron authorization', () => {
  it('refuses requests when no secret is set, including outside production', async () => {
    expect((await GET(req())).status).toBe(401);
    expect((await POST(req())).status).toBe(401);
    expect(mockRun).not.toHaveBeenCalled();
  });

  it('refuses a wrong secret and accepts the configured secret', async () => {
    process.env.CRON_SECRET = 'cron-test-secret';
    expect((await GET(req('wrong'))).status).toBe(401);
    expect((await GET(req('cron-test-secret'))).status).toBe(200);
    expect(mockRun).toHaveBeenCalledTimes(1);
  });
});
