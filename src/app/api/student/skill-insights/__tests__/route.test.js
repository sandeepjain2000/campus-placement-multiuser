const mockSession = jest.fn();
const mockGate = jest.fn();
let mockDb;
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: (...a) => mockDb.query(...a) }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/studentBrowseGate', () => ({ getStudentBrowseGate: (...a) => mockGate(...a) }));

const route = require('../route');
const F = require('@/lib/skillInsights/__tests__/fixtures');
const H = require('@/lib/skillInsights/__tests__/routeHarness');
const { createFakeDb } = require('@/lib/skillInsights/__tests__/fakeDb');
const { invalidatePlatformSettingsCache } = require('@/lib/platformSettings');
const { BUILT_IN_SKILL_ENTRIES } = require('@/lib/suggestSkillsFromResume');
const { isSoftApiFailureBody } = require('@/lib/platformErrorLog');

let w, a;
const get = (qs) => H.call(route.GET, qs);
const as = (s, extra) => mockSession.mockResolvedValue(H.studentSession(s, extra));
const kinds = () => mockDb.calls.map((c) => c.kind);

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(F.NOW);
  invalidatePlatformSettingsCache();
  w = F.createWorld();
  a = F.addF1(w);
  mockDb = createFakeDb(w);
  mockGate.mockReset().mockResolvedValue(H.GATE_OPEN);
  as(a.students[0]);
});
afterEach(() => jest.restoreAllMocks());

test('only GET is exported', () => {
  expect(Object.keys(route).filter((k) => /^[A-Z]+$/.test(k))).toEqual(['GET']);
});

test.each([null, { user: { id: 'x', role: 'student-x' } }, ...['college_admin', 'placement_committee', 'employer', 'super_admin'].map((r) => H.collegeSession('t', r)), { user: { role: 'student' } }])('refuses %#', async (s) => {
  mockSession.mockResolvedValue(s);
  const r = await get();
  expect(r.status).toBe(401);
  expect(r.headers.get('cache-control')).toBe('private, no-store');
  expect(mockDb.calls).toHaveLength(0);
});

test('no tenant context is 400', async () => {
  mockSession.mockResolvedValue({ user: { id: F.uuid(123456), role: 'student' } });
  expect((await get()).status).toBe(400);
});

test('campus response', async () => {
  const r = await get();
  expect(r.status).toBe(200);
  expect(r.headers.get('cache-control')).toBe('private, no-store');
  expect(r.body).toMatchObject({ state: 'ready', audience: 'campus', testDataNotice: false, branchMatchingApplied: true, hasProfileSkills: true, sample: { counted: 20, withoutSkills: 4, employers: 6 } });
  expect(r.body.skills.find((s) => s.name === 'SQL')).toEqual({ name: 'SQL', postings: 8, percent: 40, recorded: true });
  expect(r.body.skills.find((s) => s.name === 'Power BI').recorded).toBe(false);
  H.expectNoIdentifiers(r.body);
  expect(isSoftApiFailureBody(r.body)).toBe(false);
  expect(mockGate).toHaveBeenCalledWith(a.students[0].id, a.tenantId);
});

test('editing profile skills shows on the next request', async () => {
  w.student_skills.push({ student_id: a.students[0].id, skill_name: 'power bi' });
  expect((await get()).body.skills.find((s) => s.name === 'Power BI').recorded).toBe(true);
});

test('other colleges, excluded rows and injected ids change nothing', async () => {
  const before = (await get()).body;
  const b = F.addF3(w);
  F.addF4(w, a, b.tenantId);
  F.addF5(w, a);
  expect((await get(`tenantId=${b.tenantId}&studentId=${b.students[0].id}&userId=${b.students[0].user_id}`)).body).toEqual(before);
  as(b.students[0]);
  const other = (await get()).body;
  expect(other.sample.counted).toBe(14);
  expect(other.skills.map((s) => s.name)).toContain(F.B_ONLY_SKILL);
});

test('revoking a tie-up takes effect on the next request', async () => {
  await get();
  w.employer_approvals.find((x) => x.employer_id === a.employers[5]).status = 'revoked';
  const r = (await get()).body;
  expect(r.sample.counted).toBe(15);
  expect(r.skills.map((s) => s.name)).not.toContain('Tally');
});

test('audiences are separated using the stored flag', async () => {
  const alum = F.addF5(w, a);
  let r = await get('types=full_time');
  expect(r.status).toBe(403);
  expect(r.body.error).toMatch(/alumni/i);
  expect(r.headers.get('cache-control')).toBe('private, no-store');
  as(a.students[0], { isAlumni: true }); // stale token
  expect((await get()).body.audience).toBe('campus');

  mockDb.calls.length = 0;
  as(alum, { isAlumni: false });
  r = await get('relevant=1');
  expect(r.body).toMatchObject({ audience: 'alumni', branchMatchingApplied: null, availableTypes: ['full_time', 'contract'], sample: { counted: 15 } });
  expect(r.body.filters).toEqual({ days: 365, types: ['full_time', 'contract'] });
  expect(kinds()).not.toContain('drives');
  r = await get('types=internship');
  expect(r.status).toBe(403);
  expect((await get('days=7')).status).toBe(400);
});

test('gated and profile-less students get no demand and no demand query', async () => {
  mockGate.mockResolvedValue(H.GATE_CLOSED);
  const r = await get();
  expect(r.body).toMatchObject({ state: 'gated', sample: null, skills: [], hasProfileSkills: false, gate: { profileMissingLabels: ['Branch'] } });
  expect(kinds()).toEqual(['tenants', 'profile']);
  w.users.push({ id: F.uuid(555555), tenant_id: a.tenantId });
  as({ user_id: F.uuid(555555), tenant_id: a.tenantId });
  expect((await get()).body.state).toBe('gated');
  expect(mockGate).toHaveBeenLastCalledWith(null, a.tenantId);
});

test('placement lock does not hide aggregates', async () => {
  mockGate.mockResolvedValue({ ...H.GATE_OPEN, placementLocked: true, canApply: false });
  expect((await get()).body.state).toBe('ready');
});

test('drives use the session tenant; postings use all resolved tenants', async () => {
  const b = F.addF3(w);
  const s = w.student(a.tenantId, [], { member: b.tenantId });
  as(s);
  expect((await get()).body.sample.counted).toBe(32);
});

test('insufficient and too-large states', async () => {
  let r = await get('types=drive');
  expect(r.body).toMatchObject({ state: 'insufficient_data', skills: [], sample: { counted: 0, insufficientReason: 'few_postings' } });
  expect(isSoftApiFailureBody(r.body)).toBe(false);
  const real = mockDb.query;
  mockDb.query = async (t, v) => (t.includes('skill-insights:postings') ? { rows: F.f7Rows().postingRows.concat([{}]) } : real(t, v));
  r = await get();
  expect(r.body).toMatchObject({ state: 'too_large', tooLargeReason: 'opportunities', sample: null, skills: [] });
  expect(isSoftApiFailureBody(r.body)).toBe(false);
});

test('an alias from the stored admin dictionary applies', async () => {
  mockDb.settings = { skillDictionary: { schema: 1, version: 3, updatedAt: '2026-12-20T10:00:00.000Z', entries: [...BUILT_IN_SKILL_ENTRIES.filter((e) => e.name !== 'Docker'), { name: 'Containers', aliases: ['Docker'], matchCase: false }] } };
  expect((await get()).body.skills.map((s) => s.name)).toContain('Containers');
});

test('failures are generic', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  mockDb.failWith = Object.assign(new Error('relation secret_table does not exist'), { code: '42P01' });
  const r = await get();
  expect(r).toMatchObject({ status: 503, body: { error: 'Skill insights could not be loaded.' } });
  expect(JSON.stringify(log.mock.calls)).not.toContain('secret_table');
});
