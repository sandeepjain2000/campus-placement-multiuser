/**
 * POST /api/student/cv-review/{cvId} and GET /api/student/cv-review/config
 * Fake database that honours the ownership and archived clauses; file reading and DeepSeek are mocked.
 * No network call, no real database, no file storage.
 *
 * Stage C: `stage: 'local' | 'ai'` (legacy `useAi` mapped), separate local and AI allowances, AI stage
 * refused before the CV is read when a gate is closed, no in-memory result reuse.
 */
const mockGetServerSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));

const mockArchived = jest.fn(async () => false);
const mockProfileId = jest.fn(async (u) => (u === 'u1' ? S1 : u === 'u2' ? S2 : null));
jest.mock('@/lib/studentServer', () => ({
  isStudentProfileArchived: (...a) => mockArchived(...a),
  getOrCreateStudentProfileId: (...a) => mockProfileId(...a),
}));

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const CV_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CV_ARCH = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CV_OTHER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const WORLD = {
  cvs: [
    { id: CV_A, student_id: S1, label: 'Product CV', file_url: 'https://b.s3.amazonaws.com/students/u1/a.pdf', file_size: 1000, file_extension: '.pdf', archived_at: null, created_at: '2026-12-01T10:00:00Z' },
    { id: CV_ARCH, student_id: S1, label: 'Old CV', file_url: 'https://b.s3.amazonaws.com/students/u1/b.pdf', file_size: 1000, file_extension: '.pdf', archived_at: '2026-12-02T10:00:00Z', created_at: '2026-11-01T10:00:00Z' },
    { id: CV_OTHER, student_id: S2, label: 'Other CV', file_url: 'https://b.s3.amazonaws.com/students/u2/c.pdf', file_size: 1000, file_extension: '.pdf', archived_at: null, created_at: '2026-12-01T10:00:00Z' },
  ],
  profiles: {
    [S1]: { first_name: 'Aarav', last_name: 'Synthetic', email: 'aarav@example.com', communication_email: null, phone: '9876543210', roll_number: '21CS1045', enrollment_number: null, date_of_birth: null, is_alumni: false, college_name: 'Example Institute of Technology', member_college_name: null },
    [S2]: { first_name: 'Meera', last_name: 'Synthetic', email: 'meera@example.com', communication_email: null, phone: '9123456780', roll_number: null, enrollment_number: null, date_of_birth: null, is_alumni: true, college_name: 'Example College', member_college_name: 'Example Alumni College' },
  },
};

// Fake `student_cv_reviews` (migration 121). Off unless a test turns it on. The upsert follows the documented
// rules (design §15.11); the real SQL was verified on PostgreSQL temp tables (tasks C5.2c).
const STORE = { present: false, rows: new Map(), failWrites: false };
function fakeUpsert(params) {
  const [cvId, studentId, , extraction, local, localAt, ai, aiAt, aiVer] = params;
  const cv = WORLD.cvs.find((c) => c.id === cvId && c.student_id === studentId && c.archived_at == null);
  if (!cv) return { rows: [], rowCount: 0 };
  if (params.length !== 10) throw new Error('unexpected upsert parameters');
  const old = STORE.rows.get(cvId);
  const localWins = !old || localAt >= old.local_reviewed_at;
  const aiWins = Boolean(aiAt) && (!old || aiAt >= (old.ai_reviewed_at || ''));
  if (old && !localWins && !aiWins) return { rows: [], rowCount: 0 };
  const next = {
    student_cv_id: cvId,
    student_id: studentId,
    extraction: localWins ? JSON.parse(extraction) : old.extraction,
    local_findings: localWins ? JSON.parse(local) : old.local_findings,
    local_reviewed_at: localWins ? localAt : old.local_reviewed_at,
    ai_findings: aiWins ? JSON.parse(ai) : old?.ai_findings ?? null,
    ai_reviewed_at: aiWins ? aiAt : old?.ai_reviewed_at ?? null,
    ai_notice_version: aiWins ? aiVer : old?.ai_notice_version ?? null,
  };
  STORE.rows.set(cvId, next);
  return { rows: [next], rowCount: 1 };
}

const mockQuery = jest.fn(async (text, params) => {
  if (/to_regclass/.test(text)) return { rows: [{ present: STORE.present }] };
  if (/INSERT INTO student_cv_reviews/.test(text)) {
    if (STORE.failWrites) throw new Error('write failed');
    return fakeUpsert(params);
  }
  if (/FROM student_cv_reviews r\s+JOIN student_cvs/.test(text)) {
    const [cvId, studentId] = params;
    const row = STORE.rows.get(cvId);
    const cv = WORLD.cvs.find((c) => c.id === cvId && c.archived_at == null);
    if (/expires_at/.test(text)) throw new Error('expiry must not be read');
    const ok = row && cv && row.student_id === studentId;
    return { rows: ok ? [{ ...row }] : [] };
  }
  if (/FROM student_cvs/.test(text)) {
    // The clauses must be present, or the fake world refuses to answer.
    if (!/student_id = \$2::uuid/.test(text) || !/archived_at IS NULL/.test(text)) throw new Error('ownership clause missing');
    const [id, studentId] = params;
    return { rows: WORLD.cvs.filter((c) => c.id === id && c.student_id === studentId && c.archived_at == null) };
  }
  if (/FROM student_profiles sp/.test(text)) return { rows: WORLD.profiles[params[0]] ? [WORLD.profiles[params[0]]] : [] };
  throw new Error(`unexpected query: ${text.slice(0, 40)}`);
});
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));

const CV_TEXT = `Aarav Synthetic
aarav@example.com | 9876543210
EDUCATION
B.Tech, Computer Science, Example Institute of Technology, 2022 – 2026
PROJECTS
Campus Event App – Devloped a React Native app for college events.
SKILLS
Python, React`;
const mockExtract = jest.fn();
jest.mock('@/lib/resumeReview/extractCvText', () => ({ extractCvText: (...a) => mockExtract(...a) }));
// Stored SuperAdmin settings (platform_settings.settings.resumeReview), read through the settings cache.
let mockResumeReviewSettings = {};
jest.mock('@/lib/platformSettings', () => ({ getPlatformSettings: async () => ({ resumeReview: mockResumeReviewSettings }) }));
const mockAi = jest.fn();
jest.mock('@/lib/resumeReview/deepseekReviewClient', () => ({ reviewWithDeepSeek: (...a) => mockAi(...a) }));

const { POST } = require('../[cvId]/route');
const { GET } = require('../config/route');
const { CV_REVIEW_NOTICE_VERSION } = require('@/lib/resumeReview/notice');
const { __resetReviewLimitsForTests } = require('@/lib/resumeReview/limits');
const { getResumeReviewMeter } = require('@/lib/resumeReview/usage');
const { __resetStoredReviewStateForTests } = require('@/lib/resumeReview/storedReview');
const { GET: GET_STORED } = require('../[cvId]/route');

const KEY = 'sk-test-0123456789abcdef';
const ENV = [
  'RESUME_REVIEW_ENABLED',
  'RESUME_REVIEW_AI_ENABLED',
  'RESUME_REVIEW_AI_APPROVED_NOTICE',
  'RESUME_REVIEW_LOCAL_TEST_OVERRIDE',
  'DEEPSEEK_API_KEY',
  'VERCEL',
];
const EXTRACT_OK = { ok: true, kind: 'pdf', text: CV_TEXT, pagesTotal: 1, pagesRead: 1, charsRead: CV_TEXT.length, truncated: false, lowDensity: false, partialReason: null };
const AI_OK = {
  ok: true,
  raw: { findings: [{ category: 'spelling_grammar', type: 'spelling', severity: 'fix', section: 'Projects', quote: 'Devloped', issue: '"Devloped" is misspelled.', suggestion: 'Correct the spelling.', replacement: 'Developed' }] },
  usage: { promptTokens: 800, completionTokens: 120 },
  latencyMs: 900,
};

const req = (body) => ({ text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
const call = (cvId, body) => POST(req(body), { params: Promise.resolve({ cvId }) });
const as = (id, extra = {}) => mockGetServerSession.mockResolvedValue({ user: { role: 'student', id, ...extra } });
const LOCAL = { stage: 'local' };
const AI = { stage: 'ai', noticeVersion: CV_REVIEW_NOTICE_VERSION };

let consoleSpies;
beforeEach(() => {
  jest.clearAllMocks();
  for (const k of ENV) delete process.env[k]; // in-process test values only; no env file is read or written
  mockResumeReviewSettings = { enabled: true, aiEnabled: false }; // SuperAdmin: local review on, AI off
  __resetReviewLimitsForTests();
  __resetStoredReviewStateForTests();
  STORE.present = false;
  STORE.rows.clear();
  STORE.failWrites = false;
  getResumeReviewMeter().reset();
  mockArchived.mockResolvedValue(false);
  mockExtract.mockResolvedValue(EXTRACT_OK);
  mockAi.mockResolvedValue(AI_OK);
  as('u1');
  consoleSpies = ['log', 'info', 'warn', 'error', 'debug'].map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
});
afterEach(() => {
  for (const s of consoleSpies) {
    // No CV text, identifiers or findings may ever be logged.
    for (const args of s.mock.calls) expect(JSON.stringify(args)).not.toMatch(/Aarav|Devloped|aarav@example|9876543210/);
    s.mockRestore();
  }
  for (const k of ENV) delete process.env[k];
});

/** SuperAdmin AI toggle on, plus the env key and the privacy release gate for the current notice. */
const enableAi = (extra = {}) => {
  mockResumeReviewSettings = { ...mockResumeReviewSettings, aiEnabled: true, ...extra };
  process.env.DEEPSEEK_API_KEY = KEY;
  process.env.RESUME_REVIEW_AI_APPROVED_NOTICE = CV_REVIEW_NOTICE_VERSION;
};

describe('access (R2)', () => {
  test('401 for no session and for non-students', async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect((await call(CV_A, LOCAL)).status).toBe(401);
    mockGetServerSession.mockResolvedValue({ user: { role: 'employer', id: 'e1' } });
    expect((await call(CV_A, LOCAL)).status).toBe(401);
    expect(mockExtract).not.toHaveBeenCalled();
  });

  test('403 for an impersonated session', async () => {
    as('u1', { impersonatorId: 'admin-1' });
    const res = await call(CV_A, LOCAL);
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe('forbidden');
    expect(mockExtract).not.toHaveBeenCalled();
  });

  test('403 for an archived student, before any file is read', async () => {
    mockArchived.mockResolvedValue(true);
    const res = await call(CV_A, LOCAL);
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe('archived');
    expect(mockExtract).not.toHaveBeenCalled();
  });

  test("another student's CV and an archived CV give the same 404 as a missing one", async () => {
    const bodies = [];
    for (const id of [CV_OTHER, CV_ARCH, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd']) {
      const res = await call(id, LOCAL);
      expect(res.status).toBe(404);
      bodies.push(await res.json());
    }
    expect(bodies[0]).toEqual(bodies[1]);
    expect(bodies[1]).toEqual(bodies[2]);
    expect(mockExtract).not.toHaveBeenCalled();
  });

  test('404 "disabled" when the SuperAdmin switch is off (the default)', async () => {
    mockResumeReviewSettings = {};
    const res = await call(CV_A, LOCAL);
    expect(res.status).toBe(404);
    expect((await res.json()).reason).toBe('disabled');
    expect(mockExtract).not.toHaveBeenCalled();
  });

  test('the env emergency switch beats the SuperAdmin switch', async () => {
    process.env.RESUME_REVIEW_ENABLED = 'false';
    const res = await call(CV_A, LOCAL);
    expect(res.status).toBe(404);
    expect((await res.json()).reason).toBe('disabled');
  });

  test('an unset env never switches the feature on by itself', async () => {
    mockResumeReviewSettings = {};
    process.env.RESUME_REVIEW_ENABLED = 'true'; // legacy "on" value: no longer an on switch
    expect((await call(CV_A, LOCAL)).status).toBe(404);
  });

  test('400 for a bad id or body', async () => {
    expect((await call('not-a-uuid', LOCAL)).status).toBe(400);
    expect((await call(CV_A, 'not json')).status).toBe(400);
    expect((await call(CV_A, { useAi: 'yes' })).status).toBe(400);
    expect((await call(CV_A, { stage: 'everything' })).status).toBe(400);
    expect((await call(CV_A, {})).status).toBe(400);
    expect((await call(CV_A, 'x'.repeat(3000))).status).toBe(400);
    expect(mockExtract).not.toHaveBeenCalled();
  });

  test('an alumnus can review their own CV', async () => {
    as('u2');
    expect((await call(CV_OTHER, LOCAL)).status).toBe(200);
  });
});

describe('local stage', () => {
  test('local results; AI categories "not checked"; nothing sent; AI available reported as not run yet', async () => {
    enableAi();
    const res = await call(CV_A, LOCAL);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(body.review.localOnly).toBe(true);
    expect(body.review.ai.status).toBe('not_requested');
    expect(body.review.categories.spelling_grammar.status).toBe('not_checked');
    expect(mockAi).not.toHaveBeenCalled();
  });

  test('with AI off the local result says AI checks are not available', async () => {
    const body = await (await call(CV_A, LOCAL)).json();
    expect(body.review.ai.status).toBe('disabled');
    expect(mockAi).not.toHaveBeenCalled();
  });

  test('legacy { useAi: false } maps to the local stage', async () => {
    enableAi();
    const body = await (await call(CV_A, { useAi: false })).json();
    expect(body.review.ai.status).toBe('not_requested');
    expect(mockAi).not.toHaveBeenCalled();
  });

  test('unreadable file: one clear reason, every category "not checked"', async () => {
    mockExtract.mockResolvedValue({ ok: false, reason: 'no_text' });
    const body = await (await call(CV_A, LOCAL)).json();
    expect(body.review.extraction).toEqual({ readable: false, reason: 'no_text' });
  });
});

describe('AI stage', () => {
  test('only redacted text is sent; the finding shows original text', async () => {
    enableAi();
    const body = await (await call(CV_A, AI)).json();
    expect(body.review.ai.status).toBe('done');
    expect(body.review.localOnly).toBe(false);
    expect(body.review.categories.spelling_grammar).toMatchObject({ status: 'issues', count: 1 });
    expect(body.review.categories.spelling_grammar.findings[0]).toMatchObject({ quote: 'Devloped', replacement: 'Developed', source: 'ai' });
    const sent = mockAi.mock.calls[0][0].cvText;
    for (const s of ['Aarav', 'Synthetic', 'aarav@example.com', '9876543210', 'Example Institute of Technology']) expect(sent).not.toContain(s);
    expect(sent).toContain('Campus Event App');
    expect(mockAi.mock.calls[0][0].audience).toBe('student');
  });

  test('the AI stage re-reads the CV on the server (no CV text held between stages)', async () => {
    enableAi();
    await call(CV_A, LOCAL);
    await call(CV_A, AI);
    expect(mockExtract).toHaveBeenCalledTimes(2);
  });

  test('legacy { useAi: true } maps to the AI stage', async () => {
    enableAi();
    const body = await (await call(CV_A, { useAi: true, noticeVersion: CV_REVIEW_NOTICE_VERSION })).json();
    expect(body.review.ai.status).toBe('done');
  });

  test('outdated notice version: refused (409) before the file is read', async () => {
    enableAi();
    const res = await call(CV_A, { stage: 'ai', noticeVersion: 'old' });
    expect(res.status).toBe(409);
    expect((await res.json()).reason).toBe('notice_outdated');
    expect(mockExtract).not.toHaveBeenCalled();
    expect(mockAi).not.toHaveBeenCalled();
  });

  test.each([
    ['SuperAdmin AI switch off', () => { mockResumeReviewSettings = { ...mockResumeReviewSettings, aiEnabled: false }; }],
    ['AI emergency switch', () => { process.env.RESUME_REVIEW_AI_ENABLED = 'off'; }],
    ['privacy release gate closed', () => { delete process.env.RESUME_REVIEW_AI_APPROVED_NOTICE; }],
    ['no key', () => { delete process.env.DEEPSEEK_API_KEY; }],
  ])('%s: refused (409 ai_unavailable) before the file is read; nothing sent', async (_n, close) => {
    enableAi();
    close();
    const res = await call(CV_A, AI);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.reason).toBe('ai_unavailable');
    expect(body.message).toMatch(/isn't available/);
    expect(mockExtract).not.toHaveBeenCalled();
    expect(mockAi).not.toHaveBeenCalled();
  });

  test.each([
    ['timeout', { ok: false, outcome: 'timeout', usage: { promptTokens: 0, completionTokens: 0 }, latencyMs: 15000 }, 'timeout'],
    ['http error', { ok: false, outcome: 'http_error', status: 500, usage: { promptTokens: 0, completionTokens: 0 }, latencyMs: 100 }, 'unavailable'],
    ['invalid output', { ok: true, raw: { findings: 'oops' }, usage: { promptTokens: 1, completionTokens: 1 }, latencyMs: 100 }, 'unavailable'],
  ])('AI %s: local results still shown, AI checks "not checked"', async (_n, aiResult, status) => {
    enableAi();
    mockAi.mockResolvedValue(aiResult);
    const body = await (await call(CV_A, AI)).json();
    expect(body.review.ai.status).toBe(status);
    expect(body.review.localOnly).toBe(true);
    expect(body.review.categories.spelling_grammar.status).toBe('not_checked');
  });

  test('daily token budget reached: refused (429 ai_budget) before the file is read', async () => {
    enableAi({ aiDailyTokenBudget: 1000 });
    getResumeReviewMeter().recordCall({ outcome: 'ok', latencyMs: 1, promptTokens: 900, completionTokens: 200, estimatedCostUsd: 0 });
    const res = await call(CV_A, AI);
    expect(res.status).toBe(429);
    expect((await res.json()).reason).toBe('ai_budget');
    expect(mockExtract).not.toHaveBeenCalled();
    // the local stage is not affected by the AI budget
    expect((await call(CV_A, LOCAL)).status).toBe(200);
  });
});

describe('allowances, lock and no in-memory reuse (Stage C)', () => {
  test('there is no in-memory reuse: every local review reads the file again', async () => {
    const first = await (await call(CV_A, LOCAL)).json();
    const second = await (await call(CV_A, LOCAL)).json();
    expect(first.review.fromCache).toBe(false);
    expect(second.review.fromCache).toBe(false);
    expect(mockExtract).toHaveBeenCalledTimes(2);
  });

  test('a CV archived after a review is refused (404) on the next request', async () => {
    await call(CV_A, LOCAL);
    const row = WORLD.cvs.find((c) => c.id === CV_A);
    row.archived_at = '2026-12-15T10:00:00Z';
    try {
      expect((await call(CV_A, LOCAL)).status).toBe(404);
    } finally {
      row.archived_at = null;
    }
  });

  test('the local allowance (here 3/hour) applies to local reviews only; then 429 with a retry time', async () => {
    enableAi({ localPerHour: 3, aiPerHour: 2 });
    for (let i = 0; i < 3; i += 1) expect((await call(CV_A, LOCAL)).status).toBe(200);
    const res = await call(CV_A, LOCAL);
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.reason).toBe('rate_limited');
    expect(body.retryAfterSec).toBeGreaterThan(0);
    // The AI allowance is separate and still available.
    expect((await call(CV_A, AI)).status).toBe(200);
  });

  test('the AI allowance (here 2/hour) counts AI requests only; a local review then still works', async () => {
    enableAi({ localPerHour: 2, aiPerHour: 2 });
    expect((await call(CV_A, AI)).status).toBe(200);
    expect((await call(CV_A, AI)).status).toBe(200);
    const res = await call(CV_A, AI);
    expect(res.status).toBe(429);
    expect((await res.json()).reason).toBe('ai_rate_limited');
    expect(mockAi).toHaveBeenCalledTimes(2);
    // Two AI stages did not use local allowance: both local reviews are still allowed.
    expect((await call(CV_A, LOCAL)).status).toBe(200);
    expect((await call(CV_A, LOCAL)).status).toBe(200);
    expect((await call(CV_A, LOCAL)).status).toBe(429);
  });

  test('local then AI uses exactly one allowance of each kind', async () => {
    enableAi({ localPerHour: 1, aiPerHour: 1 });
    expect((await call(CV_A, LOCAL)).status).toBe(200);
    expect((await call(CV_A, AI)).status).toBe(200);
    expect((await call(CV_A, LOCAL)).status).toBe(429);
    expect((await call(CV_A, AI)).status).toBe(429);
  });

  test('a refused AI stage (gate closed or outdated notice) uses no allowance', async () => {
    enableAi({ aiPerHour: 1 });
    expect((await call(CV_A, { stage: 'ai', noticeVersion: 'old' })).status).toBe(409);
    expect((await call(CV_A, AI)).status).toBe(200);
  });

  test('a second review of the same CV while one is running is refused (409)', async () => {
    let finish;
    mockExtract.mockImplementationOnce(() => new Promise((r) => { finish = r; }));
    const first = call(CV_A, LOCAL);
    await new Promise((r) => setTimeout(r, 10));
    const second = await call(CV_A, LOCAL);
    expect(second.status).toBe(409);
    expect((await second.json()).reason).toBe('in_progress');
    finish(EXTRACT_OK);
    expect((await first).status).toBe(200);
  });
});

describe('response content', () => {
  test('nothing outside findings carries CV text, and no score fields exist', async () => {
    enableAi();
    const body = await (await call(CV_A, AI)).json();
    const withoutFindings = JSON.parse(JSON.stringify(body));
    for (const c of Object.values(withoutFindings.review.categories)) c.findings = [];
    const s = JSON.stringify(withoutFindings);
    for (const t of ['Aarav', 'Devloped', 'Campus Event App', 'aarav@example.com']) expect(s).not.toContain(t);
    expect(s).not.toMatch(/"(score|total|grade|percent|rank)"/i);
  });

  test('an unexpected error returns a fixed message and logs only the error class', async () => {
    mockExtract.mockRejectedValue(new TypeError('boom with Aarav Synthetic in it'));
    const res = await call(CV_A, LOCAL);
    expect(res.status).toBe(500);
    expect((await res.json()).reason).toBe('unavailable');
    const errorSpy = consoleSpies[3];
    expect(errorSpy).toHaveBeenCalledWith('POST /api/student/cv-review failed:', 'TypeError');
    errorSpy.mockClear();
  });
});

describe('stored latest review (Stage C5)', () => {
  const open = (cvId) => GET_STORED({}, { params: Promise.resolve({ cvId }) });

  test('without the table: GET answers review null and POST still works (memory-only behaviour)', async () => {
    expect((await call(CV_A, LOCAL)).status).toBe(200);
    const body = await (await open(CV_A)).json();
    expect(body).toEqual({ ok: true, review: null });
  });

  test('a local review is stored; opening it reads the store only (no extraction, no AI, no allowance)', async () => {
    STORE.present = true;
    mockResumeReviewSettings = { enabled: true, aiEnabled: false, localPerHour: 1 };
    expect((await call(CV_A, LOCAL)).status).toBe(200);
    expect(STORE.rows.has(CV_A)).toBe(true);
    const stored = JSON.parse(JSON.stringify(STORE.rows.get(CV_A)));
    for (let i = 0; i < 3; i += 1) {
      const body = await (await open(CV_A)).json();
      expect(body.review).toMatchObject({ stored: true, cvId: CV_A, label: 'Product CV' });
    }
    expect(mockExtract).toHaveBeenCalledTimes(1);
    expect(mockAi).not.toHaveBeenCalled();
    // Opening never changes the stored row and never counts: the one local allowance is used up by the POST only.
    expect(STORE.rows.get(CV_A)).toEqual(stored);
    expect((await call(CV_A, LOCAL)).status).toBe(429);
  });

  test('local → AI → local again: the local re-review keeps the completed AI part and returns it', async () => {
    STORE.present = true;
    enableAi();
    await call(CV_A, LOCAL);
    const ai = await (await call(CV_A, AI)).json();
    expect(ai.review.ai.status).toBe('done');
    expect(ai.review).not.toHaveProperty('expiresAt');
    await new Promise((r) => setTimeout(r, 5));
    const again = await (await call(CV_A, LOCAL)).json();
    expect(again.review.stored).toBe(false);
    expect(again.review.aiPreviouslyGenerated).toBe(true);
    expect(again.review.categories.spelling_grammar.findings[0]).toMatchObject({ quote: 'Devloped', source: 'ai' });
    expect(mockAi).toHaveBeenCalledTimes(1);
  });

  test('one completed AI review per CV version: a second AI request is refused before any file read or AI call', async () => {
    STORE.present = true;
    enableAi();
    expect((await (await call(CV_A, AI)).json()).review.ai.status).toBe('done');
    const extracts = mockExtract.mock.calls.length;
    const res = await call(CV_A, AI);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ ok: false, reason: 'ai_already_reviewed', message: expect.stringMatching(/Upload a revised CV/) });
    expect(mockAi).toHaveBeenCalledTimes(1);
    expect(mockExtract.mock.calls.length).toBe(extracts);
    // The local stage still runs and keeps the AI part.
    expect((await call(CV_A, LOCAL)).status).toBe(200);
  });

  test('an incomplete AI stage does not use up the one AI review; a hidden (withdrawn) AI part does not either', async () => {
    STORE.present = true;
    enableAi();
    mockAi.mockResolvedValueOnce({ ok: false, outcome: 'timeout', usage: { promptTokens: 0, completionTokens: 0 }, latencyMs: 15000 });
    await call(CV_A, AI);
    expect((await call(CV_A, AI)).status).toBe(200);
    expect(STORE.rows.get(CV_A).ai_findings).not.toBeNull();
    // Stored under a version that is no longer approved: not shown, so a new AI review is allowed.
    STORE.rows.get(CV_A).ai_notice_version = 'cvreview-v0-withdrawn';
    expect((await call(CV_A, AI)).status).toBe(200);
  });

  test('an incomplete AI stage (timeout) never stores an AI part', async () => {
    STORE.present = true;
    enableAi();
    mockAi.mockResolvedValue({ ok: false, outcome: 'timeout', usage: { promptTokens: 0, completionTokens: 0 }, latencyMs: 15000 });
    await call(CV_A, AI);
    expect(STORE.rows.get(CV_A).ai_findings).toBeNull();
    expect(STORE.rows.get(CV_A).local_reviewed_at).toEqual(expect.any(String));
    expect(Array.isArray(STORE.rows.get(CV_A).local_findings.findings)).toBe(true);
  });

  test('stored AI part: shown when new AI is off (FD3), hidden when its notice approval is withdrawn (G7)', async () => {
    STORE.present = true;
    enableAi();
    await call(CV_A, AI);
    mockResumeReviewSettings = { ...mockResumeReviewSettings, aiEnabled: false };
    const off = await (await open(CV_A)).json();
    expect(off.review.aiPreviouslyGenerated).toBe(true);
    expect(off.review.ai.status).toBe('done');
    process.env.RESUME_REVIEW_AI_APPROVED_NOTICE = 'cvreview-v9-2099-01-01';
    const withdrawn = await (await open(CV_A)).json();
    expect(withdrawn.review.aiPreviouslyGenerated).toBe(false);
    expect(JSON.stringify(withdrawn.review)).not.toMatch(/Devloped/);
  });

  test('feature off hides stored reviews; other students, archived CVs and impersonation get nothing', async () => {
    STORE.present = true;
    await call(CV_A, LOCAL);
    mockResumeReviewSettings = {};
    expect((await open(CV_A)).status).toBe(404);
    mockResumeReviewSettings = { enabled: true };
    as('u2');
    expect((await open(CV_A)).status).toBe(404);
    as('u1', { impersonatorId: 'admin-1' });
    expect((await open(CV_A)).status).toBe(403);
    as('u1');
    const row = WORLD.cvs.find((c) => c.id === CV_A);
    row.archived_at = '2026-12-15T10:00:00Z';
    try {
      expect((await open(CV_A)).status).toBe(404);
    } finally {
      row.archived_at = null;
    }
  });

  test('no expiry: a review saved long ago is still returned while its CV is active', async () => {
    STORE.present = true;
    await call(CV_A, LOCAL);
    STORE.rows.get(CV_A).local_reviewed_at = '2020-01-01T00:00:00.000Z';
    const body = await (await open(CV_A)).json();
    expect(body.review).toMatchObject({ stored: true, localReviewedAt: '2020-01-01T00:00:00.000Z' });
    expect(body.review).not.toHaveProperty('expiresAt');
  });

  test('re-reviewing updates the one row for the CV (no duplicates)', async () => {
    STORE.present = true;
    await call(CV_A, LOCAL);
    await new Promise((r) => setTimeout(r, 5));
    await call(CV_A, LOCAL);
    expect([...STORE.rows.keys()]).toEqual([CV_A]);
  });

  test('saving a review never issues a DELETE or clean-up query', async () => {
    STORE.present = true;
    await call(CV_A, LOCAL);
    expect(mockQuery.mock.calls.some(([sql]) => /DELETE|expires_at/i.test(sql))).toBe(false);
  });

  test('a failed store write never fails the review', async () => {
    STORE.present = true;
    STORE.failWrites = true;
    const res = await call(CV_A, LOCAL);
    expect(res.status).toBe(200);
    expect((await res.json()).review.stored).toBe(false);
  });

  test('GET: bad id → 400; signed out → 401', async () => {
    expect((await open('nope')).status).toBe(400);
    mockGetServerSession.mockResolvedValue(null);
    expect((await open(CV_A)).status).toBe(401);
  });
});

describe('GET /api/student/cv-review/config', () => {
  const at = (host) => ({ headers: { get: (h) => (h === 'host' ? host : null) } });

  test('students get the effective switches and notice versions only; others get 401', async () => {
    enableAi();
    const body = await (await GET()).json();
    expect(body).toEqual({
      enabled: true,
      aiAvailable: true,
      noticeVersion: CV_REVIEW_NOTICE_VERSION,
      approvedNoticeVersions: [CV_REVIEW_NOTICE_VERSION],
    });
    expect(JSON.stringify(body)).not.toContain(KEY);
    mockGetServerSession.mockResolvedValue({ user: { role: 'college_admin', id: 'c1' } });
    expect((await GET()).status).toBe(401);
  });

  test('both off by default; students never see admin reason codes', async () => {
    mockResumeReviewSettings = {};
    process.env.RESUME_REVIEW_AI_ENABLED = 'off';
    const body = await (await GET()).json();
    expect(body).toEqual({
      enabled: false,
      aiAvailable: false,
      noticeVersion: CV_REVIEW_NOTICE_VERSION,
      approvedNoticeVersions: [],
    });
    expect(JSON.stringify(body)).not.toMatch(/feature_|ai_admin|ai_emergency|ai_no_key|ai_notice|reason/);
  });

  test('the local test override works only for a localhost request off Vercel', async () => {
    mockResumeReviewSettings = {};
    process.env.RESUME_REVIEW_LOCAL_TEST_OVERRIDE = 'local';
    expect(await (await GET(at('localhost:3000'))).json()).toMatchObject({ enabled: true, testOverride: true });
    expect(await (await GET(at('127.0.0.1:3000'))).json()).toMatchObject({ enabled: true, testOverride: true });
    const remote = await (await GET(at('app.placementhub.online'))).json();
    expect(remote.enabled).toBe(false);
    expect(remote).not.toHaveProperty('testOverride');
    process.env.VERCEL = '1';
    expect((await (await GET(at('localhost:3000'))).json()).enabled).toBe(false);
  });

  test('the override accepts only its two exact values', async () => {
    mockResumeReviewSettings = {};
    for (const v of ['true', 'LOCAL', 'on', 'local ai', '1']) {
      process.env.RESUME_REVIEW_LOCAL_TEST_OVERRIDE = v;
      expect((await (await GET(at('localhost:3000'))).json()).enabled).toBe(false);
    }
  });

  test.each([
    ['G1 feature emergency switch', () => { process.env.RESUME_REVIEW_ENABLED = 'false'; }, { enabled: false, aiAvailable: false }],
    ['G3 AI emergency switch', () => { process.env.RESUME_REVIEW_AI_ENABLED = 'false'; }, { enabled: true, aiAvailable: false }],
    ['G5 key missing', () => { delete process.env.DEEPSEEK_API_KEY; }, { enabled: true, aiAvailable: false }],
    ['G6 privacy gate closed', () => { delete process.env.RESUME_REVIEW_AI_APPROVED_NOTICE; }, { enabled: true, aiAvailable: false }],
  ])('override local+ai cannot open %s', async (_n, close, expected) => {
    mockResumeReviewSettings = {};
    process.env.DEEPSEEK_API_KEY = KEY;
    process.env.RESUME_REVIEW_AI_APPROVED_NOTICE = CV_REVIEW_NOTICE_VERSION;
    process.env.RESUME_REVIEW_LOCAL_TEST_OVERRIDE = 'local+ai';
    close();
    expect(await (await GET(at('localhost:3000'))).json()).toMatchObject(expected);
  });

  test('override local+ai with every env gate open turns AI on for localhost only', async () => {
    mockResumeReviewSettings = {};
    process.env.DEEPSEEK_API_KEY = KEY;
    process.env.RESUME_REVIEW_AI_APPROVED_NOTICE = CV_REVIEW_NOTICE_VERSION;
    process.env.RESUME_REVIEW_LOCAL_TEST_OVERRIDE = 'local+ai';
    expect(await (await GET(at('localhost:3000'))).json()).toMatchObject({ enabled: true, aiAvailable: true, testOverride: true });
    expect(await (await GET(at('placementhub.vercel.app'))).json()).toMatchObject({ enabled: false, aiAvailable: false });
  });
});
