/**
 * Stage C5 hooks into existing CV code (design §15.2, §15.5):
 *  - CV list: review date via a join inside the existing query, only when migration 121 exists; no findings.
 *  - CV archive: one DELETE of the stored review inside the existing archive transaction, only when the
 *    table exists (so a missing table can never abort the archive).
 * Database, session and CV helpers are mocked.
 */
const mockSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
const mockQuery = jest.fn();
const mockClientQuery = jest.fn();
jest.mock('@/lib/db', () => ({
  query: (...a) => mockQuery(...a),
  transaction: async (fn) => fn({ query: (...a) => mockClientQuery(...a) }),
}));
jest.mock('@/lib/studentServer', () => ({ getOrCreateStudentProfileId: async () => '11111111-1111-4111-8111-111111111111' }));
jest.mock('@/lib/platformErrorLog', () => ({ formatErrorReference: () => null, getRequestIp: () => null, writePlatformErrorLog: async () => null }));
jest.mock('@/lib/studentCv', () => ({
  isStudentCvsTableReady: async () => true,
  isStudentCvVerificationReady: async () => false,
  mapStudentCvRow: (row) => ({ id: row.id, label: row.label, archivedAt: row.archived_at ?? null }),
  getStudentCampusCvVerificationGate: async () => ({ required: false, hasVerifiedCv: true }),
  ensureLegacyCvRowFromProfile: async () => {},
  getStudentCvApplyState: async () => ({ hasResume: true }),
  buildStudentCvUsageCountSelect: async () => '0::int AS used_on_applications',
  syncDefaultCvOnProfile: async () => {},
  validateCvLabel: (l) => ({ label: l }),
}));

const { getStudentCvsListResponse } = require('../studentCvsListGet');
const { handleStudentCvPatch } = require('../studentCvPatchHandler');
const { __resetStoredReviewTableForTests } = require('../resumeReview/storedReviewTable');

const CV = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
let tablePresent = false;

beforeEach(() => {
  jest.clearAllMocks();
  __resetStoredReviewTableForTests();
  mockSession.mockResolvedValue({ user: { role: 'student', id: 'u1' } });
  mockQuery.mockImplementation(async (sql) => {
    if (/to_regclass/.test(sql)) return { rows: [{ present: tablePresent }] };
    if (/FROM student_cvs sc/.test(sql)) {
      return { rows: [{ id: CV, label: 'Product CV', archived_at: null, ...(tablePresent ? { review_local_at: '2026-12-15T10:00:00Z' } : {}) }] };
    }
    if (/COUNT\(\*\)::int AS n FROM student_cvs/.test(sql)) return { rows: [{ n: 2 }] };
    if (/FROM student_cvs WHERE id = \$1::uuid AND student_id/.test(sql)) return { rows: [{ id: CV, archived_at: null, is_default: false, file_url: 'x' }] };
    return { rows: [] };
  });
  mockClientQuery.mockResolvedValue({ rows: [{ id: CV, label: 'Product CV', archived_at: '2026-12-15T10:00:00Z' }], rowCount: 1 });
});

describe('CV list', () => {
  const listReq = { url: 'http://localhost:3000/api/student/cv-list?includeArchived=1' };
  const listSql = () => mockQuery.mock.calls.map(([s]) => s).find((s) => /FROM student_cvs sc/.test(s));

  test('without the table: the existing query is unchanged and no review field is added', async () => {
    tablePresent = false;
    const body = await (await getStudentCvsListResponse(listReq)).json();
    expect(listSql()).not.toMatch(/student_cv_reviews/);
    expect(body.items[0]).not.toHaveProperty('lastReviewedAt');
  });

  test('with the table: one LEFT JOIN in the same query (no extra round trip), dates only, live and active only', async () => {
    tablePresent = true;
    const body = await (await getStudentCvsListResponse(listReq)).json();
    const sql = listSql();
    expect(sql).toMatch(/LEFT JOIN student_cv_reviews rv\s+ON rv\.student_cv_id = sc\.id AND sc\.archived_at IS NULL/);
    // No expiry (approved 2026-12-16): the list never filters on it.
    expect(sql).not.toMatch(/expires_at/);
    expect(sql).toMatch(/rv\.local_reviewed_at AS review_local_at/);
    expect(sql).not.toMatch(/local_findings|ai_findings|extraction|summary/);
    expect(mockQuery.mock.calls.filter(([s]) => /student_cv_reviews/.test(s) && !/to_regclass/.test(s))).toHaveLength(1);
    expect(body.items[0].lastReviewedAt).toBe('2026-12-15T10:00:00.000Z');
  });
});

describe('CV archive', () => {
  const patchReq = { json: async () => ({ action: 'archive' }) };
  const clientSql = () => mockClientQuery.mock.calls.map(([s]) => s);

  test('with the table: the stored review is deleted inside the archive transaction, right after the archive', async () => {
    tablePresent = true;
    const res = await handleStudentCvPatch(patchReq, CV);
    expect(res.status).toBe(200);
    const sqls = clientSql();
    expect(sqls[0]).toMatch(/UPDATE student_cvs SET archived_at = NOW\(\)/);
    expect(sqls[1]).toMatch(/DELETE FROM student_cv_reviews WHERE student_cv_id = \$1::uuid/);
    expect(mockClientQuery.mock.calls[1][1]).toEqual([CV]);
  });

  test('without the table: no DELETE is issued (the transaction cannot be aborted by it)', async () => {
    tablePresent = false;
    const res = await handleStudentCvPatch(patchReq, CV);
    expect(res.status).toBe(200);
    expect(clientSql().some((s) => /student_cv_reviews/.test(s))).toBe(false);
  });

  test('label edits and set-default never touch stored reviews', async () => {
    tablePresent = true;
    await handleStudentCvPatch({ json: async () => ({ action: 'set_default' }) }, CV);
    expect(clientSql().some((s) => /student_cv_reviews/.test(s))).toBe(false);
  });
});
