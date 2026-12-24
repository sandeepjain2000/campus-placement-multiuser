/**
 * POST /api/admin/settings (RA7 settings-save correction): the General/Security/Email/Storage form writes only
 * its whitelisted keys through the merging store, so CV review settings can never be erased or set from it.
 * No real database: the store, audit and session are mocked.
 */
const mockSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const mockQuery = jest.fn(async () => ({ rows: [{ settings: { platformName: 'Old', resumeReview: { enabled: true } } }] }));
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));
const mockMerge = jest.fn(async () => {});
jest.mock('@/lib/platformSettingsStore', () => ({ mergePlatformSettings: (...a) => mockMerge(...a) }));
const mockAudit = jest.fn();
jest.mock('@/lib/auditLog', () => ({ writeAuditLog: (...a) => mockAudit(...a), getRequestClientIp: () => '127.0.0.1' }));

const { POST } = require('../route');

const req = (body) => ({ json: async () => body, headers: { get: () => null } });
const VALID = {
  platformName: 'PlacementHub',
  supportEmail: 'support@example.com',
  systemNotificationInboxEmail: 'support@example.com',
  timezone: 'Asia/Kolkata',
  sessionTimeoutValue: 24,
  sessionTimeoutUnit: 'hours',
  rememberDeviceValue: 14,
  rememberDeviceUnit: 'days',
  smtpPort: 587,
  maxUploadSizeMb: 5,
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => console.error.mockRestore());

test('only super admins may save', async () => {
  mockSession.mockResolvedValue({ user: { role: 'college_admin', id: 'c1' } });
  expect((await POST(req(VALID))).status).toBe(401);
  expect(mockMerge).not.toHaveBeenCalled();
});

test('a save merges only the form keys; resumeReview sent by a client is ignored', async () => {
  mockSession.mockResolvedValue({ user: { role: 'super_admin', id: 'a1' } });
  const res = await POST(req({ ...VALID, resumeReview: { enabled: true, aiEnabled: true }, futureKey: 'x' }));
  expect(res.status).toBe(200);
  expect(mockMerge).toHaveBeenCalledTimes(1);
  const written = mockMerge.mock.calls[0][0];
  expect(written).not.toHaveProperty('resumeReview');
  expect(written).not.toHaveProperty('futureKey');
  expect(written.platformName).toBe('PlacementHub');
  expect(mockAudit).toHaveBeenCalledWith(expect.objectContaining({ action: 'UPDATE_ADMIN_SETTINGS', entityType: 'platform_settings' }));
});

test('GET does not include the skill dictionary (it has its own tab; not in "Export JSON")', async () => {
  mockSession.mockResolvedValue({ user: { role: 'super_admin', id: 'a1' } });
  mockQuery.mockResolvedValueOnce({
    rows: [{ settings: { platformName: 'Old', skillDictionary: { schema: 1, version: 3, entries: [{ name: 'Python', aliases: [] }] }, certificationCatalogue: { schema: 1, version: 2, entries: [] } } }],
  });
  const { GET } = require('../route');
  const res = await GET();
  const body = await res.json();
  expect(body.platformName).toBe('Old');
  expect(body).not.toHaveProperty('skillDictionary');
  expect(body).not.toHaveProperty('certificationCatalogue');
});

test('a General save can never write or erase the skill dictionary', async () => {
  mockSession.mockResolvedValue({ user: { role: 'super_admin', id: 'a1' } });
  await POST(req({ ...VALID, skillDictionary: { schema: 1, version: 99, entries: [] } }));
  expect(mockMerge.mock.calls[0][0]).not.toHaveProperty('skillDictionary');
});
