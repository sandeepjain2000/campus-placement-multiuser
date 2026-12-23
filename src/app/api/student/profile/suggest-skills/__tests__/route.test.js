/** @jest-environment node */
/**
 * GET/POST /api/student/profile/suggest-skills (PH-SEC-02): roles, response shape, fixed messages only.
 * The service is mocked (its flow is covered in skillSuggest/__tests__/service.test.js).
 */
const mockGetServerSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
const mockProfileId = jest.fn(async (u) => (u === 'u1' ? 's1' : null));
jest.mock('@/lib/studentServer', () => ({ getOrCreateStudentProfileId: (...a) => mockProfileId(...a) }));
const mockService = jest.fn();
jest.mock('@/lib/skillSuggest/service', () => ({ suggestSkillsForStudent: (...a) => mockService(...a) }));

const { GET, POST } = require('../route');
const { SKILL_SUGGEST_MESSAGES: M, SKILL_SUGGEST_NOTICE_VERSION: V } = require('@/lib/skillSuggest/notice');

const KEY = 'sk-test-0123456789abcdef';
const post = (body) =>
  POST(new Request('http://localhost/api/student/profile/suggest-skills', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
const get = () => GET(new Request('http://localhost/api/student/profile/suggest-skills'));

const savedEnv = {};
const ENV_KEYS = ['DEEPSEEK_API_KEY', 'SKILL_SUGGEST_AI_APPROVED_NOTICE', 'SKILL_SUGGEST_AI_ENABLED'];
beforeEach(() => {
  mockService.mockReset();
  mockGetServerSession.mockResolvedValue({ user: { id: 'u1', role: 'student' } });
  for (const k of ENV_KEYS) { savedEnv[k] = process.env[k]; delete process.env[k]; }
});
afterEach(() => {
  for (const k of ENV_KEYS) { if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k]; }
});

test.each([
  [null, 401, 'unauthorized'],
  [{ user: { id: 'u9', role: 'employer' } }, 401, 'unauthorized'],
  [{ user: { id: 'u9', role: 'student' } }, 404, 'not_found'],
])('session %p → %i', async (session, status, code) => {
  mockGetServerSession.mockResolvedValue(session);
  for (const res of [await get(), await post({ mode: 'keywords' })]) {
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ ok: false, failure: { code, message: M[code] } });
  }
  expect(mockService).not.toHaveBeenCalled();
});

test('GET returns only whether AI is available and the notice version (no key, no limits)', async () => {
  let res = await get();
  expect(await res.json()).toEqual({ ok: true, aiAvailable: false, noticeVersion: V });
  process.env.DEEPSEEK_API_KEY = KEY;
  process.env.SKILL_SUGGEST_AI_APPROVED_NOTICE = V;
  res = await get();
  const body = await res.json();
  expect(body).toEqual({ ok: true, aiAvailable: true, noticeVersion: V });
  expect(JSON.stringify(body)).not.toContain(KEY);
});

test('POST passes the parsed body and the student ids to the service and returns its answer', async () => {
  mockService.mockResolvedValue({ status: 200, body: { ok: true, suggestions: ['Tally'], source: 'cv', aiUsed: false, message: 'm', notes: [] } });
  const res = await post({ mode: 'ai', noticeVersion: V });
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true, suggestions: ['Tally'] });
  expect(mockService).toHaveBeenCalledWith({ studentId: 's1', userId: 'u1', body: { mode: 'ai', noticeVersion: V } });
});

test('an unexpected error returns a fixed message, never the raw error', async () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
  mockService.mockRejectedValue(new Error('relation "student_cvs" does not exist at db host 10.0.0.5'));
  const res = await post({ mode: 'keywords' });
  expect(res.status).toBe(500);
  const body = await res.json();
  expect(body).toEqual({ ok: false, failure: { code: 'server_error', message: M.server_error } });
  expect(JSON.stringify(spy.mock.calls)).not.toContain('10.0.0.5');
  spy.mockRestore();
});

test('the response never contains provider, key-count or debug fields', async () => {
  mockService.mockResolvedValue({ status: 200, body: { ok: true, suggestions: ['SQL'], source: 'cv', aiUsed: true, message: 'm', notes: [] } });
  const body = await (await post({ mode: 'keywords' })).json();
  for (const k of ['meta', 'nvidiaKeyCount', 'totalKeysAvailable', 'keysTried', 'aiLabel', 'aiProvider', 'warnings']) {
    expect(body).not.toHaveProperty(k);
  }
});
