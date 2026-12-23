/**
 * "Replace CV" (owner approved 2026-12-16): a replacement is a NEW row with the old label and default status;
 * the old row is archived in the same transaction so submitted applications keep the original file. Database,
 * storage and session are mocked; the real file validators run.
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
const mockStudent = '11111111-1111-4111-8111-111111111111';
jest.mock('@/lib/studentServer', () => ({ getOrCreateStudentProfileId: async () => mockStudent }));
const mockUpload = jest.fn();
const mockGetObject = jest.fn();
jest.mock('@/lib/s3', () => ({
  isS3Configured: () => true,
  uploadStudentDocumentBuffer: (...a) => mockUpload(...a),
  getObjectBufferFromKey: (...a) => mockGetObject(...a),
}));
const mockSyncDefault = jest.fn();
jest.mock('@/lib/studentCv', () => ({
  ...jest.requireActual('@/lib/studentCv'),
  isStudentCvsTableReady: async () => true,
  syncDefaultCvOnProfile: (...a) => mockSyncDefault(...a),
}));
const mockClearVerification = jest.fn();
jest.mock('@/lib/studentCollegeProfileVerification', () => ({
  clearStudentCollegeProfileVerification: (...a) => mockClearVerification(...a),
}));
let mockReviewsTable = true;
jest.mock('@/lib/resumeReview/storedReviewTable', () => ({ hasStoredReviewTable: async () => mockReviewsTable }));

const { handleStudentCvReplacePost } = require('../studentCvReplaceHandler');

const OLD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NEW = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OLD_URL = 'https://bucket.s3.ap-south-1.amazonaws.com/students/u1/old-cv.pdf';
const NEW_URL = 'https://bucket.s3.ap-south-1.amazonaws.com/students/u1/new-cv.pdf';
const pdf = (text) => Buffer.from(`%PDF-1.4\n${text}\n%%EOF\n`, 'latin1');
const OLD_BYTES = pdf('old content');
const NEW_BYTES = pdf('revised content!');

let existing;
let draftsTable;
let lockRow;

const req = (bytes, name = 'cv.pdf', type = 'application/pdf') => ({
  formData: async () => ({ get: (k) => (k === 'file' ? new File([bytes], name, { type }) : null) }),
});
const clientSql = () => mockClientQuery.mock.calls.map(([s]) => s.replace(/\s+/g, ' '));

beforeEach(() => {
  jest.clearAllMocks();
  mockReviewsTable = true;
  draftsTable = true;
  existing = { id: OLD, label: 'Product CV', file_size: OLD_BYTES.length, is_default: true, archived_at: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', file_url: OLD_URL };
  lockRow = { id: OLD, label: 'Product CV', is_default: true, archived_at: null };
  mockSession.mockResolvedValue({ user: { role: 'student', id: 'u1' } });
  mockQuery.mockImplementation(async (sql, params) => {
    if (/to_regclass/.test(sql)) return { rows: [{ present: params[0] === 'public.student_application_drafts' ? draftsTable : true }] };
    if (/FROM student_cvs WHERE id = \$1::uuid AND student_id = \$2::uuid/.test(sql)) return { rows: existing ? [existing] : [] };
    return { rows: [] };
  });
  mockClientQuery.mockImplementation(async (sql) => {
    if (/FOR UPDATE/.test(sql)) return { rows: lockRow ? [lockRow] : [] };
    if (/INSERT INTO student_cvs/.test(sql)) {
      return { rows: [{ id: NEW, label: 'Product CV', file_size: NEW_BYTES.length, is_default: true, archived_at: null, created_at: '2026-12-16T00:00:00Z', updated_at: '2026-12-16T00:00:00Z' }] };
    }
    return { rows: [], rowCount: 1 };
  });
  mockGetObject.mockResolvedValue({ buffer: OLD_BYTES });
  mockUpload.mockResolvedValue({ fileUrl: NEW_URL });
});

describe('Replace CV — refusals', () => {
  test('non-student: 401', async () => {
    mockSession.mockResolvedValue({ user: { role: 'employer', id: 'e1' } });
    expect((await handleStudentCvReplacePost(req(NEW_BYTES), OLD)).status).toBe(401);
  });

  test("someone else's or unknown CV: 404, nothing uploaded", async () => {
    existing = null;
    expect((await handleStudentCvReplacePost(req(NEW_BYTES), OLD)).status).toBe(404);
    expect(mockUpload).not.toHaveBeenCalled();
  });

  test('archived CV: 400', async () => {
    existing.archived_at = '2026-12-10T00:00:00Z';
    const res = await handleStudentCvReplacePost(req(NEW_BYTES), OLD);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Archived CVs cannot be replaced/);
  });

  test('same file validation as upload: wrong type and fake PDF are refused before storage', async () => {
    expect((await handleStudentCvReplacePost(req(Buffer.from('hello'), 'cv.txt', 'text/plain'), OLD)).status).toBe(400);
    expect((await handleStudentCvReplacePost(req(Buffer.from('not a pdf at all'), 'cv.pdf'), OLD)).status).toBe(400);
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockClientQuery).not.toHaveBeenCalled();
  });

  test('CV archived meanwhile (row lock): 409', async () => {
    lockRow = { ...lockRow, archived_at: '2026-12-16T00:00:00Z' };
    const res = await handleStudentCvReplacePost(req(NEW_BYTES), OLD);
    expect(res.status).toBe(409);
    expect(clientSql().some((s) => /INSERT INTO student_cvs/.test(s))).toBe(false);
  });
});

describe('Replace CV — unchanged content', () => {
  test('byte-identical file: nothing uploaded or written; review and AI status untouched', async () => {
    const res = await handleStudentCvReplacePost(req(OLD_BYTES), OLD);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.unchanged).toBe(true);
    expect(body.item.id).toBe(OLD);
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockClientQuery).not.toHaveBeenCalled();
    expect(mockGetObject).toHaveBeenCalledWith('students/u1/old-cv.pdf');
  });

  test('different size: treated as new content without downloading the old file', async () => {
    const res = await handleStudentCvReplacePost(req(NEW_BYTES), OLD);
    expect(res.status).toBe(201);
    expect(mockGetObject).not.toHaveBeenCalled();
  });

  test('old file missing from storage: treated as new content (a placeholder CV can be replaced)', async () => {
    existing.file_size = NEW_BYTES.length;
    mockGetObject.mockRejectedValue(Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey' }));
    expect((await handleStudentCvReplacePost(req(NEW_BYTES), OLD)).status).toBe(201);
  });
});

describe('Replace CV — replacement', () => {
  test('new row keeps label and default; old row archived; review deleted; drafts moved; profile synced; applications untouched', async () => {
    const res = await handleStudentCvReplacePost(req(NEW_BYTES), OLD);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.item.id).toBe(NEW);
    expect(body.replacedId).toBe(OLD);

    const calls = mockClientQuery.mock.calls;
    const ins = calls.find(([s]) => /INSERT INTO student_cvs/.test(s));
    expect(ins[1]).toEqual([mockStudent, 'Product CV', NEW_URL, NEW_BYTES.length, 'cv.pdf', '.pdf', true]);
    // The new row is not marked verified and gets no review.
    expect(ins[0]).not.toMatch(/cv_verified/);
    const sqls = clientSql();
    const archiveAt = sqls.findIndex((s) => /UPDATE student_cvs SET archived_at = NOW\(\), is_default = false/.test(s));
    expect(archiveAt).toBeGreaterThan(sqls.findIndex((s) => /INSERT INTO student_cvs/.test(s)));
    expect(calls[archiveAt][1]).toEqual([OLD]);
    const del = calls.find(([s]) => /DELETE FROM student_cv_reviews/.test(s));
    expect(del[1]).toEqual([OLD]);
    const drafts = calls.find(([s]) => /UPDATE student_application_drafts SET student_cv_id/.test(s));
    expect(drafts[1]).toEqual([NEW, OLD, mockStudent]);
    expect(mockSyncDefault).toHaveBeenCalledWith(expect.anything(), mockStudent, NEW_URL);
    expect(mockClearVerification).toHaveBeenCalledWith(mockStudent, expect.anything());
    // Submitted applications keep pointing at the original (now archived) CV and its file.
    const all = [...sqls, ...mockQuery.mock.calls.map(([s]) => s)];
    expect(all.some((s) => /\b(program_)?applications\b/.test(s) && !/student_application_drafts/.test(s))).toBe(false);
    expect(all.some((s) => /DELETE FROM student_cvs|deleteS3|file_url = /.test(s))).toBe(false);
  });

  test('a non-default CV stays non-default and the profile résumé is not changed', async () => {
    existing.is_default = false;
    lockRow.is_default = false;
    await handleStudentCvReplacePost(req(NEW_BYTES), OLD);
    const ins = mockClientQuery.mock.calls.find(([s]) => /INSERT INTO student_cvs/.test(s));
    expect(ins[1][6]).toBe(false);
    expect(mockSyncDefault).not.toHaveBeenCalled();
  });

  test('without the drafts or reviews tables (migrations 120/121 not applied): no statement touches them', async () => {
    draftsTable = false;
    mockReviewsTable = false;
    expect((await handleStudentCvReplacePost(req(NEW_BYTES), OLD)).status).toBe(201);
    expect(clientSql().some((s) => /student_application_drafts|student_cv_reviews/.test(s))).toBe(false);
  });
});
