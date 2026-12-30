/** GET /api/admin/employers paging contract. Query mocked; no database. */
const mockSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const mockQuery = jest.fn();
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));

const { GET } = require('@/app/api/admin/employers/route');
const { fetchAllAdminListRows, parseAdminListQuery } = require('@/lib/adminListPaging');
const { EMPLOYER_VERIFIED_FILTER_OPTIONS } = require('@/lib/tableQueryPresets');

const get = (qs = '') => GET({ url: `http://localhost/api/admin/employers${qs}` });
const pageCall = () => mockQuery.mock.calls.find(([sql]) => sql.includes('OFFSET'));
const countCall = () => mockQuery.mock.calls.find(([sql, p]) => sql.includes('COUNT(*)') && p);

beforeEach(() => {
  jest.clearAllMocks();
  mockSession.mockResolvedValue({ user: { role: 'super_admin', id: 'a' } });
  mockQuery.mockImplementation(async (sql, params) => {
    if (sql.includes('COUNT(*)')) return { rows: [{ n: params?.length ? 3 : 80 }] };
    return { rows: [{ id: 'e1', user_id: 'u1', company_name: 'Acme', total_hires: '4', is_verified: true, is_blacklisted: null, account_active: true, account_email: 'hr@x.test' }] };
  });
});

test('refuses anyone but a super admin', async () => {
  mockSession.mockResolvedValue({ user: { role: 'employer' } });
  expect((await get()).status).toBe(401);
  expect(mockQuery).not.toHaveBeenCalled();
});

test('default call keeps the old shape and order and adds totals', async () => {
  const body = await (await get()).json();
  expect(body).toMatchObject({ total: 80, totalAll: 80, page: 1, limit: 50, sort: 'date_desc' });
  expect(body.employers[0]).toMatchObject({ id: 'e1', userId: 'u1', name: 'Acme', industry: '—', hires: 4, verified: true, blacklisted: false, active: true, accountEmail: 'hr@x.test' });
  expect(pageCall()[0]).toContain('ep.created_at DESC NULLS LAST, ep.id DESC');
  expect(pageCall()[1]).toEqual([50, 0]);
});

test('search, filter and sort apply before paging, and the count uses the same filter', async () => {
  const body = await (await get('?page=3&limit=10&sort=name_asc&status=pending&q=50%25_off')).json();
  expect(body).toMatchObject({ total: 3, totalAll: 80, page: 3, limit: 10 });
  const [sql, params] = pageCall();
  expect(params).toEqual(['%50\\%\\_off%', 10, 20]);
  expect(countCall()[1]).toEqual([params[0]]);
  for (const s of [sql, countCall()[0]]) {
    expect(s).toContain('NOT COALESCE(ep.is_verified, false)');
    expect(s).toContain('u.email');
  }
  expect(sql.indexOf('ILIKE')).toBeLessThan(sql.indexOf('OFFSET'));
  expect(sql).toContain('LOWER(ep.company_name) ASC, ep.id ASC');
});

test('every toolbar filter is accepted and anything else is refused', async () => {
  for (const o of EMPLOYER_VERIFIED_FILTER_OPTIONS) expect((await get(`?status=${o.value || ''}`)).status).toBe(200);
  expect((await get('?status=constructor')).status).toBe(400);
});

test('fetchAllAdminListRows reads every page', async () => {
  const all = Array.from({ length: 230 }, (_, i) => ({ id: String(i) }));
  const fetchPage = jest.fn(async (url) => {
    const { offset, limit } = parseAdminListQuery(new URL(url, 'http://x').searchParams, ['verified']);
    return { employers: all.slice(offset, offset + limit), total: all.length };
  });
  expect(await fetchAllAdminListRows('/api/admin/employers', 'employers', fetchPage, { status: 'verified' })).toHaveLength(230);
  expect(fetchPage).toHaveBeenCalledTimes(3);
});
