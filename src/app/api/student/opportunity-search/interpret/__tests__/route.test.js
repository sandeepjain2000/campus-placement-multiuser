/**
 * POST /api/student/opportunity-search/interpret
 * No live DeepSeek call is ever made here: the client is mocked (or fetch is a jest.fn).
 */
const mockGetServerSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));

const mockArchived = jest.fn(async () => false);
const mockProfileId = jest.fn(async (u) => `profile-${u}`);
jest.mock('@/lib/studentServer', () => ({
  isStudentProfileArchived: (...a) => mockArchived(...a),
  getOrCreateStudentProfileId: (...a) => mockProfileId(...a),
}));
const mockTenants = jest.fn(async () => ['t1']);
jest.mock('@/lib/sessionTenant', () => ({ resolveStudentPlacementTenantIds: (...a) => mockTenants(...a) }));
const mockGate = jest.fn(async () => ({ canBrowseListings: true }));
jest.mock('@/lib/studentBrowseGate', () => ({ getStudentBrowseGate: (...a) => mockGate(...a) }));
const mockAlumni = jest.fn(async () => false);
jest.mock('@/lib/studentAlumniServer', () => ({ resolveAlumniStudentFlag: (...a) => mockAlumni(...a) }));

const mockWriteLog = jest.fn(async () => null);
jest.mock('@/lib/platformErrorLog', () => ({ writePlatformErrorLog: (...a) => mockWriteLog(...a) }));

const mockInterpret = jest.fn();
jest.mock('@/lib/deepseekClient', () => ({ interpretWithDeepSeek: (...a) => mockInterpret(...a) }));

const { POST } = require('../route');
const { __resetSharedRateLimiterForTests } = require('@/lib/aiSearch/rateLimiter');
const { getSharedUsageMeter } = require('@/lib/aiSearch/usageMeter');

const KEY = 'test-key-0123456789abcdef';
const QUERY = 'react developer who knows typescript QUERYTOKEN';
const OK_RESULT = { ok: true, raw: { mustGroups: [['react'], ['developer']] }, usage: { promptTokens: 900, completionTokens: 100 }, latencyMs: 400 };

const req = (body) => ({ json: async () => body });
const asCampus = (id = 'u1') => mockGetServerSession.mockResolvedValue({ user: { role: 'student', id, tenantId: 't1' } });

let consoleSpies;
const ENV_KEYS = ['DEEPSEEK_API_KEY', 'AI_SEARCH_ENABLED', 'AI_SEARCH_RATE_LIMIT_PER_MIN', 'AI_SEARCH_DAILY_TOKEN_BUDGET'];

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.DEEPSEEK_API_KEY = KEY; // in-process test value only; no env file is read or written
  __resetSharedRateLimiterForTests();
  getSharedUsageMeter().reset();
  mockArchived.mockResolvedValue(false);
  mockProfileId.mockImplementation(async (u) => `profile-${u}`);
  mockTenants.mockResolvedValue(['t1']);
  mockGate.mockResolvedValue({ canBrowseListings: true });
  mockAlumni.mockResolvedValue(false);
  mockInterpret.mockResolvedValue(OK_RESULT);
  asCampus();
  consoleSpies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
});
afterEach(() => {
  consoleSpies.forEach((s) => s.mockRestore());
  for (const k of ENV_KEYS) delete process.env[k];
});

const bodyOf = async (res) => res.json();
const noCall = () => expect(mockInterpret).not.toHaveBeenCalled();

describe('1 to 4: permissions are enforced on the server, before any DeepSeek call', () => {
  it('401 without a session, and for non-student roles', async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect((await POST(req({ page: 'internship', text: QUERY }))).status).toBe(401);
    for (const role of ['employer', 'college_admin', 'super_admin']) {
      mockGetServerSession.mockResolvedValue({ user: { role, id: 'x' } });
      expect((await POST(req({ page: 'internship', text: QUERY }))).status).toBe(401);
    }
    noCall();
  });

  it('403 for an archived profile, even with bad input (permission is checked first)', async () => {
    mockArchived.mockResolvedValue(true);
    expect((await POST(req({ page: 'internship', text: QUERY }))).status).toBe(403);
    expect((await POST(req({ page: 'internship', text: '' }))).status).toBe(403);
    noCall();
  });

  it('403 when no student profile can be resolved', async () => {
    mockProfileId.mockResolvedValue(null);
    expect((await POST(req({ page: 'internship', text: QUERY }))).status).toBe(403);
    noCall();
  });

  it('403 for a campus student on the alumni jobs page, and for an alumnus on every campus page', async () => {
    mockAlumni.mockResolvedValue(false);
    expect((await POST(req({ page: 'job', text: QUERY }))).status).toBe(403);
    mockAlumni.mockResolvedValue(true);
    for (const page of ['drives', 'internship', 'project', 'hackathon']) {
      expect((await POST(req({ page, text: QUERY }))).status).toBe(403);
    }
    noCall();
  });

  it('an alumnus is allowed on the alumni jobs page', async () => {
    mockAlumni.mockResolvedValue(true);
    expect((await POST(req({ page: 'job', text: QUERY }))).status).toBe(200);
    expect(mockInterpret).toHaveBeenCalledTimes(1);
  });

  it('browse gate closed or no tenant -> browse_blocked, no call', async () => {
    mockGate.mockResolvedValue({ canBrowseListings: false });
    expect(await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).toEqual({ ok: false, reason: 'browse_blocked' });
    mockGate.mockResolvedValue({ canBrowseListings: true });
    mockTenants.mockResolvedValue([]);
    expect(await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).toEqual({ ok: false, reason: 'browse_blocked' });
    noCall();
  });

  it('the alumni and gate checks use the database-backed helpers with the authenticated user', async () => {
    asCampus('user-42');
    await POST(req({ page: 'internship', text: QUERY }));
    expect(mockArchived).toHaveBeenCalledWith('user-42');
    expect(mockAlumni).toHaveBeenCalledWith('user-42', expect.objectContaining({ id: 'user-42' }));
    expect(mockGate).toHaveBeenCalledWith('profile-user-42', 't1');
  });
});

describe('switch, key and input validation', () => {
  it.each([
    ['no key', () => { delete process.env.DEEPSEEK_API_KEY; }],
    ['empty or placeholder key', () => { process.env.DEEPSEEK_API_KEY = 'x'; }],
    ['kill switch', () => { process.env.AI_SEARCH_ENABLED = 'false'; }],
  ])('%s -> disabled, no call, and the reason is not revealed', async (_n, setup) => {
    setup();
    const body = await bodyOf(await POST(req({ page: 'internship', text: QUERY })));
    expect(body).toEqual({ ok: false, reason: 'disabled' });
    noCall();
  });

  it.each([
    ['too short', 'ab'],
    ['blank', '    '],
    ['symbols only', '!!! ??? ***'],
    ['over 300 characters', 'a'.repeat(301)],
  ])('%s -> 400, fixed body, input not echoed, no call', async (_n, text) => {
    const res = await POST(req({ page: 'internship', text }));
    expect(res.status).toBe(400);
    const body = await bodyOf(res);
    expect(body).toEqual({ ok: false, reason: 'invalid_input' });
    expect(JSON.stringify(body)).not.toContain(text.trim() || 'zzzz');
    noCall();
  });

  it.each([
    ['unknown page', { page: 'everything', text: QUERY }],
    ['missing page', { text: QUERY }],
    ['non-string text', { page: 'internship', text: { q: QUERY } }],
    ['absurdly long text', { page: 'internship', text: 'a'.repeat(2001) }],
    ['null body', null],
  ])('%s -> 400', async (_n, body) => {
    const res = await POST(req(body));
    expect(res.status).toBe(400);
    noCall();
  });

  it('an unreadable body -> 400', async () => {
    const res = await POST({ json: async () => { throw new SyntaxError('Unexpected token'); } });
    expect(res.status).toBe(400);
    noCall();
  });

  it('accepts 3 to 300 characters, strips control characters, and sends the cleaned text', async () => {
    await POST(req({ page: 'internship', text: '  react\u0000\u0007   developer  ' }));
    expect(mockInterpret).toHaveBeenCalledWith(expect.objectContaining({ text: 'react developer', page: 'internship' }));
    mockInterpret.mockClear();
    __resetSharedRateLimiterForTests();
    expect((await POST(req({ page: 'internship', text: 'a'.repeat(300) }))).status).toBe(200);
    expect(mockInterpret).toHaveBeenCalledTimes(1);
  });
});

describe('rate limit and token budget', () => {
  it('10 DeepSeek calls per user per minute by default; the 11th is refused with a friendly reason and no call', async () => {
    for (let i = 0; i < 10; i += 1) expect((await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).ok).toBe(true);
    const res = await POST(req({ page: 'internship', text: QUERY }));
    const body = await bodyOf(res);
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ ok: false, reason: 'rate_limited' });
    expect(body.retryAfterSec).toBeGreaterThanOrEqual(1);
    expect(mockInterpret).toHaveBeenCalledTimes(10);
  });

  it('another user is unaffected', async () => {
    process.env.AI_SEARCH_RATE_LIMIT_PER_MIN = '1';
    expect((await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).ok).toBe(true);
    expect((await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).reason).toBe('rate_limited');
    asCampus('u2');
    expect((await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).ok).toBe(true);
  });

  it('a failed DeepSeek call still counts against the limit', async () => {
    process.env.AI_SEARCH_RATE_LIMIT_PER_MIN = '2';
    mockInterpret.mockResolvedValue({ ok: false, outcome: 'http_error', status: 500, usage: { promptTokens: 0, completionTokens: 0 }, latencyMs: 10 });
    await POST(req({ page: 'internship', text: QUERY }));
    await POST(req({ page: 'internship', text: QUERY }));
    expect((await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).reason).toBe('rate_limited');
    expect(mockInterpret).toHaveBeenCalledTimes(2);
  });

  it('invalid input and denials do NOT consume the limit', async () => {
    process.env.AI_SEARCH_RATE_LIMIT_PER_MIN = '1';
    for (let i = 0; i < 5; i += 1) await POST(req({ page: 'internship', text: 'ab' }));
    mockGate.mockResolvedValueOnce({ canBrowseListings: false });
    await POST(req({ page: 'internship', text: QUERY }));
    expect((await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).ok).toBe(true);
  });

  it('the optional daily token budget stops further calls once reached', async () => {
    process.env.AI_SEARCH_DAILY_TOKEN_BUDGET = '1500';
    mockInterpret.mockResolvedValue({ ...OK_RESULT, usage: { promptTokens: 1200, completionTokens: 400 } });
    expect((await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).ok).toBe(true);
    expect(await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).toEqual({ ok: false, reason: 'budget' });
    expect(mockInterpret).toHaveBeenCalledTimes(1);
  });

  it('no budget configured means no cap', async () => {
    mockInterpret.mockResolvedValue({ ...OK_RESULT, usage: { promptTokens: 5_000_000, completionTokens: 0 } });
    process.env.AI_SEARCH_RATE_LIMIT_PER_MIN = '100';
    for (let i = 0; i < 3; i += 1) expect((await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).ok).toBe(true);
  });

  it('refusals and calls are counted in the metadata-only usage meter', async () => {
    process.env.AI_SEARCH_RATE_LIMIT_PER_MIN = '1';
    await POST(req({ page: 'internship', text: QUERY }));
    await POST(req({ page: 'internship', text: QUERY }));
    const snap = getSharedUsageMeter().snapshot();
    expect(snap).toMatchObject({ calls: 1, rateLimited: 1, promptTokens: 900, completionTokens: 100 });
    expect(snap.outcomes).toEqual({ ok: 1 });
  });
});

describe('success and failure responses', () => {
  it('returns the VALIDATED intent only, with no-store caching', async () => {
    mockInterpret.mockResolvedValue({
      ...OK_RESULT,
      raw: { mustGroups: [['React'], ['<script>x</script>']], workModes: ['remote', 'moon'], sneaky: 'x', eligibleOnly: 'yes' },
    });
    const res = await POST(req({ page: 'job', text: QUERY }));
    mockAlumni.mockResolvedValue(true);
    const res2 = await POST(req({ page: 'job', text: QUERY }));
    expect(res.status).toBe(403); // campus student on job page, as before
    expect(res2.status).toBe(200);
    expect(res2.headers.get('cache-control')).toBe('no-store');
    const body = await bodyOf(res2);
    expect(body.ok).toBe(true);
    expect(body.intent.mustGroups).toEqual([['react']]);
    expect(body.intent.workModes).toEqual(['remote']);
    expect(body.intent.eligibleOnly).toBe(false);
    expect(JSON.stringify(body)).not.toContain('sneaky');
    expect(Object.keys(body).sort()).toEqual(['intent', 'ok']);
  });

  it('passes only the cleaned text and the page to the client (no user, tenant or profile data)', async () => {
    await POST(req({ page: 'internship', text: QUERY }));
    expect(mockInterpret).toHaveBeenCalledTimes(1);
    const arg = mockInterpret.mock.calls[0][0];
    expect(Object.keys(arg).sort()).toEqual(['config', 'page', 'text']);
    expect(JSON.stringify({ text: arg.text, page: arg.page })).not.toMatch(/u1|t1|profile-/);
  });

  it.each(['timeout', 'network', 'http_error', 'invalid', 'empty'])('client outcome %s -> ok:false unavailable (HTTP 200), with nothing from the provider', async (outcome) => {
    mockInterpret.mockResolvedValue({ ok: false, outcome, status: 429, usage: { promptTokens: 0, completionTokens: 0 }, latencyMs: 8000 });
    const res = await POST(req({ page: 'internship', text: QUERY }));
    expect(res.status).toBe(200);
    expect(await bodyOf(res)).toEqual({ ok: false, reason: 'unavailable' });
    expect(getSharedUsageMeter().snapshot().outcomes).toEqual({ [outcome]: 1 });
  });

  it('model output that is not an object is refused as unavailable', async () => {
    mockInterpret.mockResolvedValue({ ...OK_RESULT, raw: [1, 2, 3] });
    expect(await bodyOf(await POST(req({ page: 'internship', text: QUERY })))).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('an empty but valid intent is a success, so the page can fall back to local ranking', async () => {
    mockInterpret.mockResolvedValue({ ...OK_RESULT, raw: {} });
    const body = await bodyOf(await POST(req({ page: 'internship', text: QUERY })));
    expect(body.ok).toBe(true);
    expect(body.intent.mustGroups).toEqual([]);
  });

  it('an unexpected exception -> 500 with a fixed body; only the error class is logged', async () => {
    mockInterpret.mockRejectedValue(new TypeError(`boom ${QUERY} ${KEY}`));
    const res = await POST(req({ page: 'internship', text: QUERY }));
    expect(res.status).toBe(500);
    expect(await bodyOf(res)).toEqual({ ok: false, reason: 'unavailable' });
    const logged = consoleSpies.flatMap((s) => s.mock.calls).map((a) => a.map(String).join(' ')).join('\n');
    expect(logged).toContain('TypeError');
    expect(logged).not.toContain('QUERYTOKEN');
    expect(logged).not.toContain(KEY);
  });
});

describe('privacy: the typed text and the key never reach logs, errors or responses', () => {
  it('across success, refusal, validation and exception paths', async () => {
    const responses = [];
    responses.push(await POST(req({ page: 'internship', text: QUERY })));
    process.env.AI_SEARCH_RATE_LIMIT_PER_MIN = '1';
    responses.push(await POST(req({ page: 'internship', text: QUERY }))); // rate limited
    mockInterpret.mockResolvedValueOnce({ ok: false, outcome: 'http_error', status: 400, usage: { promptTokens: 0, completionTokens: 0 }, latencyMs: 1 });
    asCampus('u9');
    responses.push(await POST(req({ page: 'internship', text: QUERY })));
    responses.push(await POST(req({ page: 'internship', text: 'ab QUERYTOKEN'.slice(0, 2) })));
    asCampus('u10');
    mockInterpret.mockRejectedValueOnce(new Error(`secret ${QUERY}`));
    responses.push(await POST(req({ page: 'internship', text: QUERY })));
    getSharedUsageMeter().flushNow();
    await new Promise((r) => setImmediate(r));

    for (const r of responses) {
      const text = JSON.stringify(await r.json());
      expect(text).not.toContain('QUERYTOKEN');
      expect(text).not.toContain(KEY);
    }
    const allLogs = consoleSpies.flatMap((s) => s.mock.calls).map((a) => a.map(String).join(' ')).join('\n');
    expect(allLogs).not.toContain('QUERYTOKEN');
    expect(allLogs).not.toContain(KEY);
    // the only thing written to platform_error_logs is the metadata-only usage summary
    expect(mockWriteLog.mock.calls.length).toBeGreaterThan(0);
    for (const [payload] of mockWriteLog.mock.calls) {
      expect(payload.context).toBe('api_ai_search_usage');
      expect(payload.severity).toBe('info');
      const text = JSON.stringify(payload);
      expect(text).not.toContain('QUERYTOKEN');
      expect(text).not.toContain(KEY);
    }
  });
});

describe('end to end with the real client and a mocked fetch (no network)', () => {
  it('sends only the typed text, never user data, and never returns the key', async () => {
    jest.resetModules();
    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"mustGroups":[["react"]]}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 800, completion_tokens: 60 } }),
    }));
    const realFetch = global.fetch;
    global.fetch = fetchMock;
    try {
      jest.doMock('@/lib/deepseekClient', () => jest.requireActual('@/lib/deepseekClient'));
      const { POST: POST2 } = require('../route');
      const res = await POST2(req({ page: 'internship', text: QUERY }));
      const body = await res.json();
      expect(body).toMatchObject({ ok: true, intent: { mustGroups: [['react']] } });
      expect(JSON.stringify(body)).not.toContain(KEY);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.deepseek.com/chat/completions');
      const sent = init.body;
      expect(sent).toContain('QUERYTOKEN'); // the typed text is the ONE user datum that is sent
      for (const forbidden of ['u1', 'profile-u1', 't1', 'tenant', 'user_id', 'email', '@']) expect(sent).not.toContain(forbidden);
      expect(sent).not.toContain(KEY);
    } finally {
      global.fetch = realFetch;
    }
  });
});