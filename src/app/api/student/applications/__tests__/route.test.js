/**
 * POST /api/student/applications: a repeat submission must not overwrite a status
 * that the employer already set (shortlisted, in_progress, selected, rejected, on_hold).
 *
 * The database is simulated by a small in-memory fake that mimics
 * INSERT ... ON CONFLICT DO UPDATE using the SQL the route actually sends,
 * so the test fails if the route's DO UPDATE clause assigns `status`.
 */

const mockGetServerSession = jest.fn();
const mockQuery = jest.fn();

jest.mock('next-auth/next', () => ({
  getServerSession: (...args) => mockGetServerSession(...args),
}));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: (...args) => mockQuery(...args) }));
jest.mock('@/lib/platformErrorRoute', () => ({
  withApiHandlers: (handlers) => handlers,
}));
jest.mock('@/lib/getApplyBlockReason', () => ({ getApplyBlockReason: () => null }));
jest.mock('@/lib/placementDriveJobFields', () => ({ driveEligibilityOpportunity: () => ({}) }));
jest.mock('@/lib/studentApplyEligibility', () => ({
  assertStudentMayApplyToPlacement: async () => ({ ok: true }),
}));
jest.mock('@/lib/studentApplyProfile', () => ({ loadStudentApplyProfile: async () => ({}) }));
jest.mock('@/lib/studentServer', () => ({
  getOrCreateStudentProfileId: async () => 'student-profile-1',
  isStudentProfileArchived: async () => false,
}));
jest.mock('@/lib/employerTieUp', () => ({ assertActiveEmployerTieUp: async () => ({ ok: true }) }));
jest.mock('@/lib/employerApplicationCounts', () => ({
  syncPlacementDriveRegisteredCount: jest.fn(async () => {}),
  syncPlacementDriveSelectedCount: jest.fn(async () => {}),
}));
jest.mock('@/lib/studentApplicationSubmittedNotify', () => ({
  notifyStudentApplicationSubmitted: jest.fn(async () => {}),
}));
jest.mock('@/lib/migrationReady', () => ({ hasColumn: jest.fn(async () => true) }));
jest.mock('@/lib/studentCv', () => ({
  resolveCvForApplication: async (_studentId, cvId) => ({ ok: true, studentCvId: cvId || null }),
  assertStudentCvVerifiedForCampusApply: async () => ({ ok: true }),
}));

const { POST } = require('../route');

const DRIVE_ID = 'drive-1';

/** In-memory `applications` table keyed by (student, drive). */
let appRow = null;

function fakeQuery(sql, params = []) {
  const text = String(sql);

  if (text.includes('SELECT tenant_id FROM student_profiles')) {
    return Promise.resolve({ rows: [{ tenant_id: 'tenant-1' }], rowCount: 1 });
  }
  if (text.includes('FROM placement_drives d') && text.includes('CROSS JOIN student_profiles')) {
    return Promise.resolve({
      rows: [{
        id: DRIVE_ID,
        drive_date: '2099-01-01',
        employer_id: 'employer-1',
        drive_status: 'approved',
        tenant_id: 'tenant-1',
      }],
      rowCount: 1,
    });
  }
  if (text.includes('SELECT status FROM applications')) {
    // Honour the WHERE clause the route sends: soft-deleted rows are visible only if it does not filter them.
    const filtersDeleted = /COALESCE\(is_deleted,\s*false\)\s*=\s*false/.test(text);
    const visible = appRow && (!filtersDeleted || !appRow.is_deleted);
    return Promise.resolve({ rows: visible ? [{ status: appRow.status }] : [], rowCount: visible ? 1 : 0 });
  }
  if (text.includes('FROM employer_assessment_rows')) {
    return Promise.resolve({ rows: [], rowCount: 0 });
  }
  if (text.includes('INSERT INTO applications')) {
    // params: [studentId, driveId, jobId, initialStatus, notes, cvId]
    const [, , , initialStatus, notes, cvId] = params;
    if (!appRow) {
      appRow = {
        id: 'app-1',
        status: initialStatus,
        notes,
        student_cv_id: cvId ?? null,
        applied_at: 'first-submit',
        is_deleted: false,
      };
      return Promise.resolve({ rows: [{ id: appRow.id }], rowCount: 1 });
    }
    if (appRow.status === 'withdrawn') {
      return Promise.resolve({ rows: [], rowCount: 0 });
    }
    // ON CONFLICT ... DO UPDATE SET <assignments> WHERE ...
    // Only the assignment shapes the route can send are understood; anything else is ignored.
    const match = text.match(/DO UPDATE SET([\s\S]*?)WHERE applications\.status/i);
    const assignments = match ? match[1] : '';
    const wasDeleted = Boolean(appRow.is_deleted);
    const statusCase =
      /status\s*=\s*CASE WHEN COALESCE\(applications\.is_deleted, false\) THEN \$4 ELSE applications\.status END/i;
    const roundCase =
      /current_round\s*=\s*CASE WHEN COALESCE\(applications\.is_deleted, false\) THEN 0 ELSE applications\.current_round END/i;
    if (statusCase.test(assignments)) {
      if (wasDeleted) appRow.status = initialStatus;
    } else if (/(^|[\s,])status\s*=\s*\$4/i.test(assignments)) {
      appRow.status = initialStatus; // unconditional overwrite
    }
    if (roundCase.test(assignments) && wasDeleted) appRow.current_round = 0;
    if (/notes\s*=/i.test(assignments) && notes != null) appRow.notes = notes;
    if (/student_cv_id\s*=/i.test(assignments) && cvId) appRow.student_cv_id = cvId;
    if (/(^|[\s,])is_deleted\s*=\s*false/i.test(assignments)) appRow.is_deleted = false;
    return Promise.resolve({ rows: [{ id: appRow.id }], rowCount: 1 });
  }
  if (text.includes('SELECT 1 FROM applications')) {
    return Promise.resolve({ rows: [], rowCount: 0 });
  }
  return Promise.resolve({ rows: [{ title: 'Drive', company_name: 'Acme' }], rowCount: 1 });
}

function buildRequest(body) {
  return { json: async () => body };
}

describe('POST /api/student/applications repeat submissions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    appRow = null;
    mockQuery.mockImplementation(fakeQuery);
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-1', role: 'student', name: 'Asha K', email: 'asha@example.test' },
    });
  });

  it('creates the application as applied on first submission', async () => {
    const res = await POST(buildRequest({ drive_id: DRIVE_ID }));
    expect(res.status).toBe(200);
    expect(appRow.status).toBe('applied');
    expect(appRow.applied_at).toBe('first-submit');
  });

  it.each(['shortlisted', 'in_progress', 'selected', 'rejected', 'on_hold'])(
    'keeps an employer-set %s status when the student submits again',
    async (employerStatus) => {
      await POST(buildRequest({ drive_id: DRIVE_ID }));
      appRow.status = employerStatus; // employer moved the application

      const res = await POST(buildRequest({ drive_id: DRIVE_ID }));

      expect(res.status).toBe(200);
      expect(appRow.status).toBe(employerStatus);
      expect(appRow.applied_at).toBe('first-submit');
    },
  );

  it('still lets a resubmission update the CV and notes', async () => {
    await POST(buildRequest({ drive_id: DRIVE_ID, location_preference: 'Pune' }));
    appRow.status = 'shortlisted';

    const res = await POST(
      buildRequest({ drive_id: DRIVE_ID, location_preference: 'Chennai', cvId: 'cv-2' }),
    );

    expect(res.status).toBe(200);
    expect(appRow.notes).toBe('Preferred Location: Chennai');
    expect(appRow.student_cv_id).toBe('cv-2');
    expect(appRow.status).toBe('shortlisted');
  });

  it('still blocks re-applying after a withdrawal', async () => {
    await POST(buildRequest({ drive_id: DRIVE_ID }));
    appRow.status = 'withdrawn';

    const res = await POST(buildRequest({ drive_id: DRIVE_ID }));

    expect(res.status).toBe(409);
    expect(appRow.status).toBe('withdrawn');
  });
});

describe('POST /api/student/applications soft-deleted applications', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    appRow = null;
    mockQuery.mockImplementation(fakeQuery);
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-1', role: 'student', name: 'Asha K', email: 'asha@example.test' },
    });
  });

  it('restores the same record when the student re-applies to a soft-deleted application', async () => {
    await POST(buildRequest({ drive_id: DRIVE_ID }));
    const originalRecord = appRow;
    Object.assign(appRow, { status: 'shortlisted', current_round: 3, is_deleted: true });

    const res = await POST(buildRequest({ drive_id: DRIVE_ID, location_preference: 'Goa', cvId: 'cv-2' }));

    expect(res.status).toBe(200);
    expect(appRow).toBe(originalRecord); // same record, no duplicate
    expect(appRow.is_deleted).toBe(false); // visible again
    expect(appRow.status).toBe('applied'); // starts again at the initial status
    expect(appRow.current_round).toBe(0);
    expect(appRow.applied_at).toBe('first-submit'); // original submission date kept
    expect(appRow.notes).toBe('Preferred Location: Goa');
    expect(appRow.student_cv_id).toBe('cv-2');
  });

  it('keeps a soft-deleted withdrawn application blocked and hidden', async () => {
    await POST(buildRequest({ drive_id: DRIVE_ID }));
    Object.assign(appRow, { status: 'withdrawn', is_deleted: true });

    const res = await POST(buildRequest({ drive_id: DRIVE_ID }));

    expect(res.status).toBe(409);
    expect(appRow.status).toBe('withdrawn');
    expect(appRow.is_deleted).toBe(true);
  });
});
