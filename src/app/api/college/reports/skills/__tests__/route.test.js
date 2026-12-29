const mockSession = jest.fn();
let mockDb;
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: (...a) => mockDb.query(...a) }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));

const route = require('../route');
const F = require('@/lib/skillInsights/__tests__/fixtures');
const H = require('@/lib/skillInsights/__tests__/routeHarness');
const { createFakeDb } = require('@/lib/skillInsights/__tests__/fakeDb');
const { collegeResponse } = require('@/lib/skillInsights/response');
const { collegeCsv } = require('@/lib/skillInsights/display');
const { invalidatePlatformSettingsCache } = require('@/lib/platformSettings');
const { isSoftApiFailureBody } = require('@/lib/platformErrorLog');

let w, a;
const get = (qs) => H.call(route.GET, qs);
beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(F.NOW);
  invalidatePlatformSettingsCache();
  w = F.createWorld();
  a = F.addF1(w);
  mockDb = createFakeDb(w);
  mockSession.mockResolvedValue(H.collegeSession(a.tenantId));
});
afterEach(() => jest.restoreAllMocks());

const expectWithheld = (body) => {
  expect(body.coverageShown).toBe(false);
  for (const s of body.skills) expect(s).toMatchObject({ students: null, coveragePercent: null, priority: false });
  expect(body.priorities?.items ?? []).toEqual([]);
  for (const row of collegeCsv(body).rows) expect(row.slice(5, 9)).toEqual(['', '', '', '']);
};

test.each([null, ...['student', 'placement_committee', 'employer', 'super_admin'].map((r) => H.collegeSession('t', r))])('refuses %#', async (s) => {
  mockSession.mockResolvedValue(s);
  expect((await get()).status).toBe(401);
  expect(mockDb.calls).toHaveLength(0);
});

test('tenant handling matches Reports', async () => {
  mockSession.mockResolvedValue({ user: { role: 'college_admin' } });
  expect((await get()).status).toBe(400);
  mockSession.mockResolvedValue({ user: { role: 'college_admin', tenant_id: a.tenantId } });
  expect((await get()).body.state).toBe('ready');
});

test('full response', async () => {
  const r = await get();
  expect(r.headers.get('cache-control')).toBe('private, no-store');
  expect(r.body.priorities).toEqual({ status: 'shown', items: [{ name: 'Power BI', postings: 6, percent: 30, employers: 3, students: 12, coveragePercent: 10 }] });
  expect(r.body.testDataNotice).toBe(false);
  expect(Object.keys(r.body).sort()).toEqual(['availableTypes', 'coverageShown', 'filterOptions', 'filters', 'priorities', 'sample', 'skills', 'state', 'students', 'testDataNotice', 'tooLargeReason']);
  H.expectNoIdentifiers(r.body);
  expect(isSoftApiFailureBody(r.body)).toBe(false);
  expect(mockDb.calls.map((c) => c.kind).sort()).toEqual(['drives', 'postings', 'settings', 'students']);
});

test('isolation across colleges, filters and injected ids', async () => {
  const before = (await get()).body;
  const b = F.addF3(w);
  F.addF4(w, a, b.tenantId);
  expect((await get(`tenantId=${b.tenantId}`)).body).toEqual(before);
  const foreign = (await get(`department=${encodeURIComponent(F.B_ONLY_DEPARTMENT)}`)).body;
  const nowhere = (await get('department=nowhere')).body;
  expect({ ...foreign, filters: { ...foreign.filters, department: 'nowhere' } }).toEqual(nowhere);
  expect((await get('batch=2031')).body.students.total).toBe(0);
  mockSession.mockResolvedValue(H.collegeSession(b.tenantId));
  const other = (await get()).body;
  expect(other.students.total).toBe(12);
  expect(other.skills.map((s) => s.name)).not.toContain('Power BI');
});

test('invalid and alumni filters', async () => {
  expect((await get('types=full_time')).status).toBe(403);
  expect((await get('batch=99')).status).toBe(400);
});

test('withheld coverage and priorities stay hidden in JSON and CSV', async () => {
  const c = F.addF2(w);
  mockSession.mockResolvedValue(H.collegeSession(c.tenantId));
  const com = (await get('department=commerce')).body;
  expect(com.state).toBe('ready');
  expectWithheld(com);
  const mech = (await get('department=mechanical')).body;
  expect(mech).toMatchObject({ state: 'insufficient_data', priorities: null, skills: [] });
  expectWithheld(mech);

  w = F.createWorld();
  mockDb = createFakeDb(w);
  const sparse = F.addF1(w, { tagged: 80 });
  mockSession.mockResolvedValue(H.collegeSession(sparse.tenantId));
  const body = (await get()).body;
  expect(body).toMatchObject({ coverageShown: true, priorities: { status: 'sparse_coverage', items: [] } });
  expect(body.skills.some((s) => s.priority)).toBe(false);
  for (const row of collegeCsv(body).rows) expect(row[8]).toBe('');
});

test('the response builder drops figures even if analysis carried them', () => {
  const row = { name: 'SQL', postings: 5, percent: 50, employers: 2, students: 3, coveragePercent: 60, priority: true, key: 'k' };
  const body = collegeResponse({ filters: { days: 90, types: [], department: null, batch: null }, analysis: { state: 'ready', sample: { counted: 10 }, coverageShown: false, students: { total: 9, withSkills: 5 }, priorities: { status: 'shown', items: [row] }, skills: [row] } });
  expectWithheld(body);
  expect(body.skills[0].key).toBeUndefined();
});

function bulk(postings, students) {
  const rows = F.f7Rows().postingRows.slice(0, Math.min(postings, 5000));
  const real = mockDb.query;
  const seen = [];
  mockDb.query = async (t) => {
    if (t.includes('platform_settings')) return real(t);
    seen.push(t);
    if (t.includes(':students')) return { rows: Array.from({ length: students }, () => F_STUDENT) };
    if (t.includes(':postings')) return { rows: Array.from({ length: postings }, (_, i) => rows[i % 100]) };
    return { rows: [] };
  };
  return seen;
}
const F_STUDENT = { department: 'CS', graduation_year: 2027, eligibility_aux: {}, skills: ['SQL'] };

test('query count is independent of size', async () => {
  const small = bulk(12, 12);
  await get('department=cs');
  const large = bulk(100, 10000);
  expect((await get('department=cs')).status).toBe(200);
  expect(large).toHaveLength(3);
  expect(small).toHaveLength(3);
});

test('row limits', async () => {
  bulk(5001, 5);
  let r = (await get()).body;
  expect(r).toMatchObject({ state: 'too_large', tooLargeReason: 'opportunities', sample: null, skills: [] });
  expect(r.filterOptions.departments).toHaveLength(1);
  expect(isSoftApiFailureBody(r)).toBe(false);
  bulk(1, 10001);
  r = (await get()).body;
  expect(r).toMatchObject({ state: 'too_large', tooLargeReason: 'students' });
});

test('failures are generic', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockDb.failWith = Object.assign(new Error('column college_status does not exist'), { code: '42703' });
  expect(await get()).toMatchObject({ status: 503, body: { error: 'Skill demand could not be loaded.' } });
});
