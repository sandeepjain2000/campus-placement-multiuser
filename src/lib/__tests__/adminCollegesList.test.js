/** GET /api/admin/colleges paging contract. Query mocked; no database. */
const mockSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const mockQuery = jest.fn();
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a), transaction: jest.fn() }));
jest.mock('@/lib/registrationNotify', () => ({}));
jest.mock('@/lib/shardBinding', () => ({}));
jest.mock('@/lib/auditLog', () => ({}));
jest.mock('@/lib/mailQueue/notice', () => ({}));
jest.mock('@/lib/adminOrganizationActive', () => ({ healCollegeTenantsWithoutActiveAdmin: jest.fn() }));

const { GET } = require('@/app/api/admin/colleges/route');
const { COLLEGE_ACTIVE_SQL, resolveCollegePlatformStatus } = require('@/lib/collegePlatformStatus');
const { fetchAllAdminColleges, parseAdminCollegesQuery } = require('@/lib/adminCollegesList');

const get = (qs = '') => GET({ url: `http://localhost/api/admin/colleges${qs}` });
const pageCall = () => mockQuery.mock.calls.find(([sql]) => sql.includes('OFFSET'));
const countCall = () => mockQuery.mock.calls.find(([sql, p]) => sql.includes('COUNT(*)') && p);

beforeEach(() => {
  jest.clearAllMocks();
  mockSession.mockResolvedValue({ user: { role: 'super_admin', id: 'a' } });
  mockQuery.mockImplementation(async (sql, params) => {
    if (sql.includes('COUNT(*)')) return { rows: [{ n: params?.length ? 3 : 66 }] };
    return { rows: [{ id: 'c1', name: 'Alpha', is_active: true, has_college_admin: true, has_active_college_admin: true, students: '4', placed: '1', email: 'c@x.test', admin_email: 'a@x.test' }] };
  });
});

test('refuses anyone but a super admin', async () => {
  mockSession.mockResolvedValue({ user: { role: 'college_admin' } });
  expect((await get()).status).toBe(401);
  expect(mockQuery).not.toHaveBeenCalled();
});

test('default call keeps the old shape and order and adds totals', async () => {
  const body = await (await get()).json();
  expect(body).toMatchObject({ total: 66, totalAll: 66, page: 1, limit: 50, sort: 'date_desc' });
  expect(body.colleges[0]).toMatchObject({ id: 'c1', city: '—', naac: '—', students: 4, placed: 1, active: true, platformStatus: 'active', email: 'c@x.test', adminEmail: 'a@x.test' });
  expect(pageCall()[0]).toContain('t.created_at DESC');
  expect(pageCall()[1]).toEqual([50, 0]);
});

test('search, filter and sort apply before paging, and the count uses the same filter', async () => {
  const body = await (await get('?page=3&limit=10&sort=name_asc&status=inactive&q=50%25_off')).json();
  expect(body).toMatchObject({ total: 3, totalAll: 66, page: 3, limit: 10 });
  const [sql, params] = pageCall();
  expect(params).toEqual(['%50\\%\\_off%', 10, 20]);
  expect(countCall()[1]).toEqual([params[0]]);
  for (const s of [sql, countCall()[0]]) {
    expect(s).toContain(`NOT ${COLLEGE_ACTIVE_SQL}`);
    expect(s).toContain('u.email');
  }
  expect(sql.indexOf('ILIKE')).toBeLessThan(sql.indexOf('OFFSET'));
  expect(sql).toContain('LOWER(t.name) ASC, t.id ASC');
});

test('bad input falls back or is refused', async () => {
  const p = (qs) => parseAdminCollegesQuery(new URLSearchParams(qs));
  expect(p('page=abc&limit=-4&sort=constructor')).toMatchObject({ page: 1, limit: 50, sort: 'date_desc' });
  expect(p('limit=5000').limit).toBe(100);
  expect(p('q=%20%20Aruna%09%20Sivaji%00').q).toBe('Aruna Sivaji');
  expect((await get('?status=nope')).status).toBe(400);
});

test('the SQL active rule matches the resolver', () => {
  for (let i = 0; i < 128; i += 1) {
    const b = (n) => Boolean(i & (1 << n));
    const s = resolveCollegePlatformStatus({ tenantActive: b(0), hasActiveCollegeAdmin: b(1), hasCollegeAdmin: b(2), hasApprovedCollegeAdmin: b(3), hasPendingCollegeAdmin: b(4), hasUnverifiedCollegeAdmin: b(5), hasRejectedCollegeAdmin: b(6) });
    expect(s.active).toBe(b(0) && b(1));
  }
});

test('fetchAllAdminColleges reads every page', async () => {
  const all = Array.from({ length: 230 }, (_, i) => ({ id: String(i) }));
  const fetchPage = jest.fn(async (url) => {
    const { offset, limit } = parseAdminCollegesQuery(new URL(url, 'http://x').searchParams);
    return { colleges: all.slice(offset, offset + limit), total: all.length };
  });
  expect(await fetchAllAdminColleges(fetchPage, { status: 'active' })).toHaveLength(230);
  expect(fetchPage).toHaveBeenCalledTimes(3);
  expect(fetchPage.mock.calls[2][0]).toContain('status=active');
});
