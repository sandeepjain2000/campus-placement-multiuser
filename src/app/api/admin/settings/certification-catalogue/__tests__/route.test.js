/** @jest-environment node */
const mockAuth = jest.fn();
jest.mock('@/lib/adminAuth', () => ({ requireSuperAdmin: (...a) => mockAuth(...a) }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const mockAudit = jest.fn();
jest.mock('@/lib/auditLog', () => ({
  writeAuditLog: (...a) => mockAudit(...a),
  getRequestClientIp: () => '127.0.0.1',
  auditNewValues: jest.requireActual('@/lib/auditLog').auditNewValues,
}));
jest.mock('@/lib/platformSettings', () => ({ getPlatformSettings: async () => ({}), invalidatePlatformSettingsCache: () => {} }));

const world = { settings: { platformName: 'PlacementHub', skillDictionary: { schema: 1, version: 1 } } };
const mockQuery = jest.fn(async (sql, params = []) => {
  if (/certificationCatalogue/.test(sql) && /^SELECT/.test(sql.trim())) {
    return { rows: [{ cc: world.settings.certificationCatalogue ?? null }] };
  }
  if (/INSERT INTO platform_settings/.test(sql) && /certificationCatalogue,version/.test(sql)) {
    const stored = Number.isInteger(world.settings.certificationCatalogue?.version) ? world.settings.certificationCatalogue.version : 0;
    if (stored !== params[0]) return { rows: [] };
    world.settings = { ...world.settings, certificationCatalogue: JSON.parse(params[1]) };
    return { rows: [{ id: 1 }] };
  }
  throw new Error(`unexpected query: ${sql.slice(0, 80)}`);
});
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));

const { GET, POST } = require('../route');
const ADMIN = { session: { user: { id: '00000000-0000-4000-8000-000000000001', role: 'super_admin' } } };
const req = (body) => ({ json: async () => body, headers: { get: () => null } });

beforeEach(() => {
  world.settings = { platformName: 'PlacementHub', skillDictionary: { schema: 1, version: 1 } };
  mockAuth.mockResolvedValue(ADMIN);
  mockAudit.mockClear();
});

test('non SuperAdmin is refused', async () => {
  mockAuth.mockResolvedValue({ error: 'Forbidden', status: 403 });
  expect((await GET()).status).toBe(403);
  expect((await POST(req({ op: 'reset', baseVersion: 0 }))).status).toBe(403);
});

test('impersonating SuperAdmin is refused', async () => {
  mockAuth.mockResolvedValue({ session: { user: { id: 'a1', role: 'super_admin', impersonatorId: '00000000-0000-4000-8000-000000000009' } } });
  expect((await GET()).status).toBe(403);
});

test('GET returns the built-in catalogue', async () => {
  const body = await (await GET()).json();
  expect(body.source).toBe('built-in');
  expect(body.version).toBe(0);
  expect(body.counts.entries).toBe(61);
});

test('add succeeds and a stale version is 409; other namespaces stay', async () => {
  const added = await POST(req({
    op: 'add',
    baseVersion: 0,
    entry: { name: 'Campus Safety Briefing', issuer: 'College', category: 'operations', aliases: [], description: 'Internal briefing.' },
  }));
  expect(added.status).toBe(200);
  const body = await added.json();
  expect(body.counts.entries).toBe(62);
  expect(world.settings.skillDictionary.version).toBe(1);
  expect(mockAudit).toHaveBeenCalled();
  const stale = await POST(req({ op: 'reset', baseVersion: 0 }));
  expect(stale.status).toBe(409);
});
