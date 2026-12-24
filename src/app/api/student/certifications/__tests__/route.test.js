/** @jest-environment node */
const mockGetServerSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));

const mockArchived = jest.fn(async () => false);
const mockProfileId = jest.fn(async () => '11111111-1111-4111-8111-111111111111');
jest.mock('@/lib/studentServer', () => ({
  isStudentProfileArchived: (...a) => mockArchived(...a),
  getOrCreateStudentProfileId: (...a) => mockProfileId(...a),
}));

const mockClear = jest.fn(async () => ({ cleared: true }));
jest.mock('@/lib/studentCollegeProfileVerification', () => ({
  clearStudentCollegeProfileVerification: (...a) => mockClear(...a),
}));

const STUDENT = '11111111-1111-4111-8111-111111111111';
const ROW_ID = '22222222-2222-4222-8222-222222222222';

const world = { rows: [], missing: false, locked: [] };

function listedRows() {
  return world.rows.map((row) => ({ ...row }));
}

const mockQuery = jest.fn(async (sql, params = []) => {
  if (world.missing && /student_certifications/.test(sql)) {
    const err = new Error('relation "student_certifications" does not exist');
    err.code = '42P01';
    throw err;
  }
  if (/FROM student_certifications/.test(sql)) return { rows: listedRows() };
  throw new Error(`unexpected query: ${sql.slice(0, 80)}`);
});

const mockTransaction = jest.fn(async (cb) => {
  const client = {
    query: async (sql, params = []) => {
      world.locked.push(sql);
      if (/FOR UPDATE/.test(sql) && /student_profiles/.test(sql)) return { rows: [{ id: STUDENT }] };
      if (world.missing && /student_certifications/.test(sql)) {
        const err = new Error('relation "student_certifications" does not exist');
        err.code = '42P01';
        throw err;
      }
      if (/FROM student_certifications/.test(sql)) return { rows: listedRows() };
      if (/^DELETE FROM student_certifications/.test(sql.trim())) {
        const keep = new Set(world.rows.filter((r) => !(params[1] || []).includes(r.id)).map((r) => r.id));
        world.rows = world.rows.filter((r) => keep.has(r.id) || !(params[1] || []).includes(r.id));
        world.rows = world.rows.filter((r) => !(params[1] || []).includes(r.id));
        return { rows: [] };
      }
      if (/UPDATE student_certifications/.test(sql)) {
        world.rows = world.rows.map((r) =>
          r.id === params[0]
            ? { ...r, name: params[2], issuer: params[3], issue_month: params[4] ? String(params[4]).slice(0, 7) : '', expiry_month: params[5] ? String(params[5]).slice(0, 7) : '', credential_id: params[6], credential_url: params[7], description: params[8], catalogue_entry_id: params[9], sort_order: params[10], updated_at: '2026-12-24T12:00:00.000Z' }
            : r,
        );
        return { rows: [] };
      }
      if (/INSERT INTO student_certifications/.test(sql)) {
        world.rows.push({
          id: ROW_ID,
          name: params[1],
          issuer: params[2],
          issue_month: params[3] ? String(params[3]).slice(0, 7) : '',
          expiry_month: params[4] ? String(params[4]).slice(0, 7) : '',
          credential_id: params[5],
          credential_url: params[6],
          description: params[7],
          catalogue_entry_id: params[8],
          sort_order: params[9],
          updated_at: '2026-12-24T12:00:00.000Z',
        });
        return { rows: [] };
      }
      throw new Error(`unexpected tx query: ${sql.slice(0, 80)}`);
    },
  };
  return cb(client);
});

jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a), transaction: (...a) => mockTransaction(...a) }));

const { GET, PUT } = require('../route');

beforeEach(() => {
  world.rows = [];
  world.missing = false;
  world.locked = [];
  mockGetServerSession.mockResolvedValue({ user: { id: 'u1', role: 'student' } });
  mockArchived.mockResolvedValue(false);
  mockProfileId.mockResolvedValue(STUDENT);
  mockClear.mockClear();
});

test('non-student is refused', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'e1', role: 'employer' } });
  expect((await GET()).status).toBe(401);
  expect((await PUT({ json: async () => ({ revision: 'empty', certifications: [] }) })).status).toBe(401);
});

test('GET missing table is available false', async () => {
  world.missing = true;
  const res = await GET();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ available: false, revision: 'empty', certifications: [] });
});

test('PUT missing table is 503', async () => {
  world.missing = true;
  const res = await PUT({ json: async () => ({ revision: 'empty', certifications: [{ name: 'AWS Certified Cloud Practitioner' }] }) });
  expect(res.status).toBe(503);
});

test('PUT stale revision is 409 and does not clear verification', async () => {
  world.rows = [{ id: ROW_ID, name: 'Old', issuer: '', issue_month: '', expiry_month: '', credential_id: '', credential_url: '', description: '', catalogue_entry_id: '', updated_at: '2026-12-23T10:00:00.000Z' }];
  const res = await PUT({ json: async () => ({ revision: 'empty', certifications: [{ id: ROW_ID, name: 'New' }] }) });
  expect(res.status).toBe(409);
  expect(mockClear).not.toHaveBeenCalled();
});

test('PUT saves a new row, locks the profile, and clears verification', async () => {
  const res = await PUT({
    json: async () => ({
      revision: 'empty',
      certifications: [{ name: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', issueMonth: '2025-04' }],
    }),
  });
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.certifications[0].name).toBe('AWS Certified Cloud Practitioner');
  expect(world.locked.some((sql) => /student_profiles/.test(sql) && /FOR UPDATE/.test(sql))).toBe(true);
  expect(mockClear).toHaveBeenCalled();
});

test('no-op save does not clear verification', async () => {
  world.rows = [{
    id: ROW_ID, name: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', issue_month: '2025-04', expiry_month: '',
    credential_id: '', credential_url: '', description: '', catalogue_entry_id: '', updated_at: '2026-12-23T10:00:00.000Z',
  }];
  const res = await PUT({
    json: async () => ({
      revision: '1:2026-12-23T10:00:00.000Z',
      certifications: [{ id: ROW_ID, name: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', issueMonth: '2025-04' }],
    }),
  });
  expect(res.status).toBe(200);
  expect((await res.json()).unchanged).toBe(true);
  expect(mockClear).not.toHaveBeenCalled();
});
