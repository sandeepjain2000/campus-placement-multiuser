/**
 * platform_settings writes (RA7, AC12.8): one atomic statement each; a form save merges its own keys and keeps
 * keys owned by other tabs; a namespace write changes only that namespace. A small fake applies the same
 * JSONB semantics (`||` = shallow merge, `jsonb_set` = replace one top-level key) to an in-memory row.
 */
jest.mock('@/lib/db', () => ({ query: jest.fn() }));
const mockInvalidate = jest.fn();
jest.mock('@/lib/platformSettings', () => ({ invalidatePlatformSettingsCache: () => mockInvalidate() }));

const { mergePlatformSettings, setPlatformSettingsNamespace } = require('../platformSettingsStore');

function fakeDb(initial) {
  const row = { settings: initial ? JSON.parse(JSON.stringify(initial)) : null };
  const calls = [];
  const q = async (sql, params) => {
    calls.push(sql);
    await new Promise((r) => setTimeout(r, Math.random() * 5)); // interleave concurrent callers
    if (sql.includes('platform_settings.settings || EXCLUDED.settings')) {
      const add = JSON.parse(params[0]);
      row.settings = row.settings ? { ...row.settings, ...add } : add;
    } else if (sql.includes('jsonb_set(')) {
      const [ns, json] = params;
      row.settings = { ...(row.settings || {}), [ns]: JSON.parse(json) };
    } else {
      throw new Error('unexpected SQL');
    }
    return { rows: [] };
  };
  return { q, row, calls };
}

const RR = { enabled: true, aiEnabled: false, localPerHour: 10, localPerDay: 30, aiPerHour: 5, aiPerDay: 15, aiDailyTokenBudget: null };

beforeEach(() => mockInvalidate.mockClear());

test('saving the General form keeps the CV review settings (and any unknown key)', async () => {
  const db = fakeDb({ platformName: 'Old', resumeReview: RR, futureKey: 1 });
  await mergePlatformSettings({ platformName: 'PlacementHub', sessionAdsEnabled: false }, db.q);
  expect(db.row.settings).toEqual({ platformName: 'PlacementHub', sessionAdsEnabled: false, resumeReview: RR, futureKey: 1 });
  expect(db.calls).toHaveLength(1);
  expect(db.calls[0]).toMatch(/ON CONFLICT \(id\) DO UPDATE SET settings = platform_settings\.settings \|\| EXCLUDED\.settings/);
  expect(mockInvalidate).toHaveBeenCalledTimes(1);
});

test('saving the CV review tab changes only its namespace', async () => {
  const db = fakeDb({ platformName: 'PlacementHub', testEnvironment: true, resumeReview: RR });
  await setPlatformSettingsNamespace('resumeReview', { ...RR, aiEnabled: true }, db.q);
  expect(db.row.settings).toEqual({ platformName: 'PlacementHub', testEnvironment: true, resumeReview: { ...RR, aiEnabled: true } });
  expect(db.calls[0]).toMatch(/jsonb_set\(COALESCE\(platform_settings\.settings, '\{\}'::jsonb\), ARRAY\[\$1::text\], \$2::jsonb, true\)/);
});

test('concurrent saves of different tabs keep each other\'s keys', async () => {
  for (let i = 0; i < 20; i += 1) {
    const db = fakeDb({ platformName: 'A', resumeReview: RR });
    await Promise.all([
      mergePlatformSettings({ platformName: 'B', supportEmail: 'x@example.com' }, db.q),
      setPlatformSettingsNamespace('resumeReview', { ...RR, enabled: false }, db.q),
    ]);
    expect(db.row.settings).toEqual({ platformName: 'B', supportEmail: 'x@example.com', resumeReview: { ...RR, enabled: false } });
  }
});

test('a missing row is created by either writer', async () => {
  const a = fakeDb(null);
  await setPlatformSettingsNamespace('resumeReview', RR, a.q);
  expect(a.row.settings).toEqual({ resumeReview: RR });
  const b = fakeDb(null);
  await mergePlatformSettings({ platformName: 'X' }, b.q);
  expect(b.row.settings).toEqual({ platformName: 'X' });
});

test('namespace names are plain identifiers only', async () => {
  const db = fakeDb({});
  await expect(setPlatformSettingsNamespace("x'); DROP TABLE users; --", {}, db.q)).rejects.toThrow('invalid settings namespace');
  expect(db.calls).toHaveLength(0);
});
