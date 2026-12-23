/**
 * Stored latest review (Stage C5, design §15.1–15.2, §15.5). Fake query function only.
 * Retention (approved 2026-12-16): kept while the CV is active, no expiry, no scheduled clean-up; deleted on
 * CV archive (studentCvPatchHandler) and by FK cascades. The SQL semantics are re-verified on PostgreSQL
 * temp tables in a rolled-back transaction (tasks C5.2c).
 */
jest.mock('@/lib/db', () => ({ query: jest.fn() }));

const storedReview = require('../storedReview');

const {
  LOCAL_ENGINE_VERSION,
  READ_SQL,
  UPSERT_SQL,
  __resetStoredReviewStateForTests,
  readStoredReviewRow,
  reviewFromStoredRow,
  saveStoredReview,
  summariseReview,
} = storedReview;
const { readResumeReviewConfig, resolveResumeReviewConfig } = require('../config');
const { CV_REVIEW_NOTICE_VERSION } = require('../notice');

const CV = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', label: 'Product CV', uploadedAt: '2026-12-01T10:00:00.000Z' };
const STUDENT = '11111111-1111-4111-8111-111111111111';
const KEY = 'sk-test-0123456789abcdef';

const tableQ = (present, rest = async () => ({ rows: [], rowCount: 0 })) =>
  jest.fn(async (sql, params) => (/to_regclass/.test(sql) ? { rows: [{ present }] } : rest(sql, params)));

const effective = ({ enabled = true, aiEnabled = false, approved = [CV_REVIEW_NOTICE_VERSION] } = {}) =>
  resolveResumeReviewConfig(
    readResumeReviewConfig({ DEEPSEEK_API_KEY: KEY, RESUME_REVIEW_AI_APPROVED_NOTICE: approved.join(',') }),
    { enabled, aiEnabled },
  );

const LOCAL_FINDING = { id: 'local:missing_phone', category: 'missing_details', type: 'missing_phone', severity: 'fix', section: 'Top of CV', quote: null, issue: 'No phone number was found.', suggestion: 'Add a mobile number.', source: 'local' };
const AI_FINDING = { id: 'ai:0', category: 'spelling_grammar', type: 'spelling', severity: 'fix', section: 'Projects', quote: 'Devloped', issue: '"Devloped" is misspelled.', suggestion: 'Correct the spelling.', replacement: 'Developed', source: 'ai' };
const ROW = {
  extraction: { ok: true, kind: 'pdf', pagesTotal: 1, pagesRead: 1, truncated: false, lowDensity: false, partialReason: null },
  local_findings: { findings: [LOCAL_FINDING], ran: ['missing_phone', 'missing_email'], skipped: [] },
  local_reviewed_at: '2026-12-15T10:00:00Z',
  ai_findings: { status: 'done', findings: [AI_FINDING] },
  ai_reviewed_at: '2026-12-14T09:00:00Z',
  ai_notice_version: CV_REVIEW_NOTICE_VERSION,
};

beforeEach(() => __resetStoredReviewStateForTests());

describe('no expiry and no clean-up (approved retention: while the CV is active)', () => {
  test('no SQL reads or writes an expiry; no purge or clean-up code is exported', () => {
    expect(UPSERT_SQL).not.toMatch(/expires_at|INTERVAL/i);
    expect(READ_SQL).not.toMatch(/expires_at|NOW\(\)/i);
    for (const gone of ['STORED_REVIEW_RETENTION_DAYS', 'PURGE_EXPIRED_SQL', 'PURGE_ARCHIVED_SQL', 'maybePurgeExpired', 'runStoredReviewCleanup', 'countExpiredAwaitingDeletion']) {
      expect(storedReview).not.toHaveProperty(gone);
    }
  });

  test('the module never issues a DELETE (deletion is the CV archive transaction and FK cascades)', async () => {
    const q = tableQ(true, async () => ({ rows: [{}], rowCount: 1 }));
    await saveStoredReview({ studentId: STUDENT, cvId: CV.id, reviewedAt: '2026-12-15T10:00:00Z', extraction: {}, local: { findings: [] }, ai: null, review: {} }, q);
    await readStoredReviewRow({ studentId: STUDENT, cvId: CV.id }, q);
    expect(q.mock.calls.some(([sql]) => /DELETE/i.test(sql))).toBe(false);
  });

  test('a stored review has no expiry field', () => {
    expect(reviewFromStoredRow(ROW, CV, effective())).not.toHaveProperty('expiresAt');
  });
});

describe('SQL shape', () => {
  test('upsert: insert only from an ACTIVE CV of this student, with a row lock; conditional newer-wins update', () => {
    expect(UPSERT_SQL).toMatch(/FROM student_cvs sc\s+WHERE sc\.id = \$1::uuid AND sc\.student_id = \$2::uuid AND sc\.archived_at IS NULL\s+FOR SHARE/);
    expect(UPSERT_SQL).toMatch(/ON CONFLICT \(student_cv_id\) DO UPDATE/);
    expect(UPSERT_SQL).toMatch(/EXCLUDED\.local_reviewed_at >= r\.local_reviewed_at/);
    expect(UPSERT_SQL).toMatch(/EXCLUDED\.ai_reviewed_at IS NOT NULL AND EXCLUDED\.ai_reviewed_at >= COALESCE\(r\.ai_reviewed_at/);
    expect(UPSERT_SQL).toMatch(/WHERE \(EXCLUDED\.local_reviewed_at >= r\.local_reviewed_at\) OR/);
  });

  test('read: owner and active CV only; read never updates anything', () => {
    expect(READ_SQL).toMatch(/r\.student_id = \$2::uuid/);
    expect(READ_SQL).toMatch(/sc\.archived_at IS NULL/);
    expect(READ_SQL).not.toMatch(/UPDATE|INSERT|DELETE/i);
  });
});

describe('without the table (migration 121 not applied)', () => {
  test('save and read do nothing and never query the table', async () => {
    const q = tableQ(false);
    expect(await saveStoredReview({ studentId: STUDENT, cvId: CV.id }, q)).toBeNull();
    expect(await readStoredReviewRow({ studentId: STUDENT, cvId: CV.id }, q)).toBeNull();
    expect(q.mock.calls.every(([sql]) => /to_regclass/.test(sql))).toBe(true);
    expect(q).toHaveBeenCalledTimes(1); // the missing table is remembered (re-checked after 5 minutes)
  });

  test('a failing existence check counts as "no table"', async () => {
    const q = jest.fn(async () => {
      throw new Error('boom');
    });
    expect(await readStoredReviewRow({ studentId: STUDENT, cvId: CV.id }, q)).toBeNull();
  });
});

describe('saveStoredReview', () => {
  test('local stage: AI parameters are null (AI columns untouched); 10 parameters; no CV text is stored', async () => {
    const q = tableQ(true, async () => ({ rows: [{ student_cv_id: CV.id }], rowCount: 1 }));
    const review = { categories: { best_practices: { status: 'none', count: 0, findings: [] } } };
    await saveStoredReview(
      { studentId: STUDENT, cvId: CV.id, reviewedAt: '2026-12-15T10:00:00Z', extraction: ROW.extraction, local: ROW.local_findings, ai: null, aiNoticeVersion: null, review },
      q,
    );
    const [sql, params] = q.mock.calls[1];
    expect(sql).toBe(UPSERT_SQL);
    expect(params).toHaveLength(10);
    expect(params[0]).toBe(CV.id);
    expect(params[1]).toBe(STUDENT);
    expect(params[2]).toBe(LOCAL_ENGINE_VERSION);
    expect(params.slice(6, 9)).toEqual([null, null, null]);
    expect(JSON.parse(params[9])).toEqual({
      best_practices: { status: 'none', count: 0 },
      spelling_grammar: { status: 'not_checked', count: 0 },
      missing_details: { status: 'not_checked', count: 0 },
    });
    expect(JSON.stringify(params)).not.toMatch(/"text"/);
  });

  test('AI stage: completed AI part stored with its date and notice version', async () => {
    const q = tableQ(true, async () => ({ rows: [{}], rowCount: 1 }));
    await saveStoredReview(
      { studentId: STUDENT, cvId: CV.id, reviewedAt: '2026-12-15T10:00:00Z', extraction: ROW.extraction, local: ROW.local_findings, ai: ROW.ai_findings, aiNoticeVersion: CV_REVIEW_NOTICE_VERSION, review: {} },
      q,
    );
    const params = q.mock.calls[1][1];
    expect(JSON.parse(params[6])).toEqual({ status: 'done', findings: [AI_FINDING] });
    expect(params[7]).toBe('2026-12-15T10:00:00Z');
    expect(params[8]).toBe(CV_REVIEW_NOTICE_VERSION);
  });

  test('an older stage that lost (0 rows) returns null', async () => {
    const q = tableQ(true, async () => ({ rows: [], rowCount: 0 }));
    expect(await saveStoredReview({ studentId: STUDENT, cvId: CV.id, local: { findings: [] }, review: {} }, q)).toBeNull();
  });

  test('summary holds counts and statuses only', () => {
    expect(JSON.stringify(summariseReview({ categories: { spelling_grammar: { status: 'issues', count: 1, findings: [AI_FINDING] } } }))).not.toMatch(/Devloped/);
  });
});

describe('reviewFromStoredRow (G7, FD3)', () => {
  test('AI part shown while its notice version is approved, even with new AI off; marked previously generated', () => {
    const r = reviewFromStoredRow(ROW, CV, effective({ aiEnabled: false }));
    expect(r.stored).toBe(true);
    expect(r.aiPreviouslyGenerated).toBe(true);
    expect(r.ai.status).toBe('done');
    expect(r.localOnly).toBe(false);
    expect(r.categories.spelling_grammar.findings[0].quote).toBe('Devloped');
    expect(r.localReviewedAt).toBe('2026-12-15T10:00:00.000Z');
    expect(r.aiReviewedAt).toBe('2026-12-14T09:00:00.000Z');
  });

  test('withdrawn privacy approval for that version hides the AI part (local part still shown)', () => {
    const r = reviewFromStoredRow(ROW, CV, effective({ approved: ['cvreview-v9-2027-01-01'] }));
    expect(r.aiPreviouslyGenerated).toBe(false);
    expect(r.aiReviewedAt).toBeNull();
    expect(r.aiNoticeVersion).toBeNull();
    expect(r.localOnly).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/Devloped/);
    expect(r.categories.missing_details.findings).toHaveLength(1);
  });

  test('feature off: the AI part is never visible (the routes also refuse before reading)', () => {
    const r = reviewFromStoredRow(ROW, CV, effective({ enabled: false }));
    expect(r.aiPreviouslyGenerated).toBe(false);
  });

  test('a row without an AI part reports whether AI could be added now', () => {
    const noAi = { ...ROW, ai_findings: null, ai_reviewed_at: null, ai_notice_version: null };
    expect(reviewFromStoredRow(noAi, CV, effective({ aiEnabled: false })).ai.status).toBe('disabled');
    expect(reviewFromStoredRow(noAi, CV, effective({ aiEnabled: true })).ai.status).toBe('not_requested');
  });

  test('JSON stored as text is parsed', () => {
    const r = reviewFromStoredRow({ ...ROW, local_findings: JSON.stringify(ROW.local_findings), ai_findings: JSON.stringify(ROW.ai_findings) }, CV, effective());
    expect(r.categories.missing_details.count).toBe(1);
  });
});
