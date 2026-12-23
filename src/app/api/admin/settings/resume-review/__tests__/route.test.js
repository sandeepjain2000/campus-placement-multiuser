/**
 * GET/PATCH /api/admin/settings/resume-review (Stage C, task C2.1/C2.4).
 * No real database: session, query, settings store and audit are mocked. No env file is read.
 */
const mockSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const mockQuery = jest.fn();
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));
const mockSetNamespace = jest.fn(async () => {});
jest.mock('@/lib/platformSettingsStore', () => ({ setPlatformSettingsNamespace: (...a) => mockSetNamespace(...a) }));
const mockAudit = jest.fn();
jest.mock('@/lib/auditLog', () => ({ writeAuditLog: (...a) => mockAudit(...a), getRequestClientIp: () => '127.0.0.1' }));

const { CV_REVIEW_NOTICE_VERSION } = require('@/lib/resumeReview/notice');
const { GET, PATCH } = require('../route');

const FAKE_KEY = 'sk-test-0123456789abcdef0123456789abcdef';
const ENV_KEYS = [
  'DEEPSEEK_API_KEY',
  'RESUME_REVIEW_ENABLED',
  'RESUME_REVIEW_AI_ENABLED',
  'RESUME_REVIEW_AI_APPROVED_NOTICE',
  'RESUME_REVIEW_LOCAL_TEST_OVERRIDE',
  'VERCEL',
];
const savedEnv = {};

const SUPER = { user: { role: 'super_admin', id: '11111111-1111-1111-1111-111111111111' } };
const VALID = {
  enabled: true,
  aiEnabled: false,
  localPerHour: 10,
  localPerDay: 30,
  aiPerHour: 5,
  aiPerDay: 15,
  aiDailyTokenBudget: null,
};
const patchReq = (body) => ({
  json: async () => {
    if (body instanceof Error) throw body;
    return body;
  },
  headers: { get: () => null },
});
const storedRow = (rr) => ({ rows: rr === undefined ? [] : [{ rr }] });

beforeAll(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
});
afterAll(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});
beforeEach(() => {
  jest.clearAllMocks();
  for (const k of ENV_KEYS) delete process.env[k];
  mockSession.mockResolvedValue(SUPER);
  mockQuery.mockResolvedValue(storedRow(undefined));
});

describe('access', () => {
  test.each([
    ['signed out', null],
    ['college admin', { user: { role: 'college_admin', id: 'c' } }],
    ['student', { user: { role: 'student', id: 's' } }],
  ])('%s gets 401 and nothing is read or written', async (_n, session) => {
    mockSession.mockResolvedValue(session);
    expect((await GET()).status).toBe(401);
    expect((await PATCH(patchReq(VALID))).status).toBe(401);
    expect(mockQuery).not.toHaveBeenCalled();
    expect(mockSetNamespace).not.toHaveBeenCalled();
  });

  test('a super admin session carrying an impersonation marker is refused with 403', async () => {
    mockSession.mockResolvedValue({ user: { ...SUPER.user, impersonatorId: 'x' } });
    expect((await GET()).status).toBe(403);
    expect((await PATCH(patchReq(VALID))).status).toBe(403);
    expect(mockSetNamespace).not.toHaveBeenCalled();
  });
});

describe('GET', () => {
  test('nothing saved: defaults, both off, admin reasons listed; no-store', async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = await res.json();
    expect(body.saved).toBe(false);
    expect(body.settings).toEqual({ ...VALID, enabled: false });
    expect(body.status.local.on).toBe(false);
    expect(body.status.local.reasons.map((r) => r.code)).toEqual(['feature_admin_off']);
    expect(body.status.ai.reasons.map((r) => r.code)).toEqual(
      expect.arrayContaining(['feature_off', 'ai_admin_off', 'ai_no_key', 'ai_notice_not_approved']),
    );
    expect(String(mockQuery.mock.calls[0][0])).toMatch(/settings -> 'resumeReview'/);
  });

  test('every gate open: both on; the key value never appears, only keyPresent', async () => {
    process.env.DEEPSEEK_API_KEY = FAKE_KEY;
    process.env.RESUME_REVIEW_AI_APPROVED_NOTICE = CV_REVIEW_NOTICE_VERSION;
    mockQuery.mockResolvedValue(storedRow({ ...VALID, aiEnabled: true }));
    const res = await GET();
    const text = JSON.stringify(await res.json());
    const body = JSON.parse(text);
    expect(body.status.local.on).toBe(true);
    expect(body.status.ai.on).toBe(true);
    expect(body.status.restrictions.keyPresent).toBe(true);
    expect(body.status.restrictions.currentNoticeApproved).toBe(true);
    expect(text).not.toContain(FAKE_KEY);
    expect(text).not.toMatch(/apiKey/);
  });

  test('emergency switches override the saved switches and are reported', async () => {
    process.env.RESUME_REVIEW_ENABLED = 'false';
    process.env.RESUME_REVIEW_AI_ENABLED = 'false';
    mockQuery.mockResolvedValue(storedRow({ ...VALID, aiEnabled: true }));
    const body = await (await GET()).json();
    expect(body.status.local.on).toBe(false);
    expect(body.status.local.reasons[0].code).toBe('feature_emergency_off');
    expect(body.status.restrictions).toEqual(expect.objectContaining({ featureEmergencyOff: true, aiEmergencyOff: true }));
  });

  test('the local test override never shows on the admin view', async () => {
    process.env.RESUME_REVIEW_LOCAL_TEST_OVERRIDE = 'local+ai';
    const body = await (await GET()).json();
    expect(body.status.local.on).toBe(false);
    expect(body.status.ai.on).toBe(false);
  });
});

describe('PATCH', () => {
  test('valid body: writes only the resumeReview namespace, audits old/new namespace only', async () => {
    mockQuery.mockResolvedValue(storedRow({ ...VALID, enabled: false }));
    const res = await PATCH(patchReq({ ...VALID, aiDailyTokenBudget: '250000', extra: 'ignored' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.settings.aiDailyTokenBudget).toBe(250000);
    expect(mockSetNamespace).toHaveBeenCalledTimes(1);
    const [ns, value] = mockSetNamespace.mock.calls[0];
    expect(ns).toBe('resumeReview');
    expect(value).toEqual({ ...VALID, aiDailyTokenBudget: 250000 });
    expect(value).not.toHaveProperty('extra');
    expect(mockAudit).toHaveBeenCalledTimes(1);
    const audit = mockAudit.mock.calls[0][0];
    expect(audit.action).toBe('UPDATE_RESUME_REVIEW_SETTINGS');
    expect(audit.oldValues).toEqual({ ...VALID, enabled: false });
    expect(audit.newValues).toEqual(value);
  });

  test('SuperAdmin can approve the current consent notice without a redeploy', async () => {
    process.env.DEEPSEEK_API_KEY = FAKE_KEY;
    mockQuery.mockResolvedValue(storedRow({ ...VALID, aiEnabled: true }));
    const res = await PATCH(patchReq({ noticeApproval: { target: 'resumeReview', action: 'approve', noticeVersion: CV_REVIEW_NOTICE_VERSION } }));
    expect(res.status).toBe(200);
    const body = await res.json();
    const [ns, value] = mockSetNamespace.mock.calls[0];
    expect(ns).toBe('resumeReview');
    expect(value.approvedNoticeVersions).toEqual([CV_REVIEW_NOTICE_VERSION]);
    expect(value.aiEnabled).toBe(true);
    expect(body.status.restrictions.currentNoticeApproved).toBe(true);
    expect(body.notices.resumeReview.approvedByAdmin).toBe(true);
    expect(body.status.ai.on).toBe(true);
  });

  test('a stale consent notice version is refused', async () => {
    const res = await PATCH(patchReq({ noticeApproval: { target: 'resumeReview', action: 'approve', noticeVersion: 'cvreview-v0-old' } }));
    expect(res.status).toBe(409);
    expect(mockSetNamespace).not.toHaveBeenCalled();
  });

  test('saving the AI switches keeps an earlier SuperAdmin notice approval', async () => {
    mockQuery.mockResolvedValue(storedRow({ ...VALID, approvedNoticeVersions: [CV_REVIEW_NOTICE_VERSION] }));
    const res = await PATCH(patchReq(VALID));
    expect(res.status).toBe(200);
    expect(mockSetNamespace.mock.calls[0][1].approvedNoticeVersions).toEqual([CV_REVIEW_NOTICE_VERSION]);
  });

  test('first save audits oldValues null', async () => {
    await PATCH(patchReq(VALID));
    expect(mockAudit.mock.calls[0][0].oldValues).toBeNull();
  });

  test('the audit never contains the key', async () => {
    process.env.DEEPSEEK_API_KEY = FAKE_KEY;
    await PATCH(patchReq(VALID));
    expect(JSON.stringify(mockAudit.mock.calls)).not.toContain(FAKE_KEY);
  });

  test.each([
    ['missing field', { ...VALID, aiPerDay: undefined }, 'aiPerDay'],
    ['not boolean', { ...VALID, enabled: 'true' }, 'enabled'],
    ['too high', { ...VALID, localPerHour: 101 }, 'localPerHour'],
    ['fraction', { ...VALID, aiPerHour: 2.5 }, 'aiPerHour'],
    ['day below hour', { ...VALID, aiPerHour: 9, aiPerDay: 3 }, 'aiPerDay'],
    ['budget too small', { ...VALID, aiDailyTokenBudget: 999 }, 'aiDailyTokenBudget'],
  ])('%s: 400 with field errors, nothing written or audited', async (_n, body, field) => {
    const res = await PATCH(patchReq(body));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.fields).toHaveProperty(field);
    expect(mockSetNamespace).not.toHaveBeenCalled();
    expect(mockAudit).not.toHaveBeenCalled();
  });

  test('unreadable JSON: 400', async () => {
    expect((await PATCH(patchReq(new Error('bad json')))).status).toBe(400);
    expect(mockSetNamespace).not.toHaveBeenCalled();
  });
});
