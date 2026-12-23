/**
 * GET /api/admin/resume-review/usage (Stage C, task C2.2/C2.4). Query mocked; no database.
 */
const mockSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const mockQuery = jest.fn();
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));

const { GET } = require('../route');

const SUPER = { user: { role: 'super_admin', id: '11111111-1111-1111-1111-111111111111' } };
const req = (qs = '') => ({ url: `http://localhost:3000/api/admin/resume-review/usage${qs}` });

beforeEach(() => {
  jest.clearAllMocks();
  mockSession.mockResolvedValue(SUPER);
  mockQuery.mockResolvedValue({
    rows: [
      {
        created_at: '2026-12-15T11:00:00Z',
        details: { hour: '2026-12-15T10', calls: 2, outcomes: { ok: 1, timeout: 1 }, promptTokens: 3000, completionTokens: 900, estimatedCostUsd: 0.0012, rateLimited: 1, budgetBlocked: 0, events: { review_local: 4, review_ai: 1, unreadable_scanned: 1 } },
      },
    ],
  });
});

test('non super admin: 401, no query', async () => {
  mockSession.mockResolvedValue({ user: { role: 'employer', id: 'e' } });
  expect((await GET(req())).status).toBe(401);
  expect(mockQuery).not.toHaveBeenCalled();
});

test('impersonating: 403', async () => {
  mockSession.mockResolvedValue({ user: { ...SUPER.user, impersonatorId: 'x' } });
  expect((await GET(req())).status).toBe(403);
});

test('bounded query: context, info severity, days, row limit; selects only created_at and details', async () => {
  const res = await GET(req('?days=30'));
  expect(res.status).toBe(200);
  const [sql, params] = mockQuery.mock.calls[0];
  expect(sql).toMatch(/SELECT created_at, details\s+FROM platform_error_logs/);
  expect(sql).toMatch(/severity = 'info'/);
  expect(sql).toMatch(/LIMIT \$3/);
  expect(params).toEqual(['api_resume_review_usage', 30, 5000]);
  const body = await res.json();
  expect(body.days).toBe(30);
  expect(body.perInstance).toBe(true);
  expect(body).not.toHaveProperty('expiredAwaitingDeletion');
  expect(body).not.toHaveProperty('lastCleanup');
  expect(body.summary).toEqual(
    expect.objectContaining({ reviewsLocal: 4, reviewsAi: 1, aiRequests: 2, providerFailures: 1, promptTokens: 3000 }),
  );
  expect(body.summary.extractionFailures).toEqual({ scanned: 1 });
});

test('the usage report runs exactly one bounded query and never reads stored reviews', async () => {
  await GET(req('?days=7'));
  expect(mockQuery).toHaveBeenCalledTimes(1);
  expect(mockQuery.mock.calls.some(([sql]) => /student_cv_reviews|to_regclass/.test(sql))).toBe(false);
});

test.each(['', '?days=1', '?days=abc', '?days=365'])('days %p falls back to 7', async (qs) => {
  await GET(req(qs));
  expect(mockQuery.mock.calls[0][1][1]).toBe(7);
});
