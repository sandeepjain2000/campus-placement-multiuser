/**
 * Save draft / discard draft API. Uses the in-memory world in fakeWorld.js.
 * A draft is not an application: these tests also check that nothing outside the draft table is
 * written and that no notification is sent.
 */

const mockGetServerSession = jest.fn();
const mockQuery = jest.fn();
const mockNotify = jest.fn(async () => {});
let mockWorld;

jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/studentAlumniServer', () => ({ resolveAlumniStudentFlag: async () => mockWorld.isAlumni }));
jest.mock('@/lib/studentServer', () => ({
  getOrCreateStudentProfileId: async () => (mockWorld.archived ? null : mockWorld.studentId),
  isStudentProfileArchived: async () => mockWorld.archived,
}));
jest.mock('@/lib/sessionTenant', () => ({ resolveStudentPlacementTenantIds: async () => mockWorld.tenantIds }));
jest.mock('@/lib/employerTieUp', () => ({
  assertActiveEmployerTieUp: async (tenantId, employerId) =>
    mockWorld.tieUps.has(`${tenantId}:${employerId}`) ? { ok: true } : { ok: false, error: 'No active tie-up.' },
}));
jest.mock('@/lib/studentCv', () => ({
  resolveCvForApplication: async (_studentId, cvId) => {
    if (cvId && !mockWorld.cvs.has(cvId)) return { ok: false, error: 'Selected CV is not available.' };
    return { ok: true, studentCvId: cvId || null };
  },
}));
jest.mock('@/lib/migrationReady', () => ({
  hasColumn: async () => true,
  jobVisibilityCollegeApprovedSql: async () => "AND jpv.college_status = 'approved'",
  jobPostingNotDeletedSql: async () => 'AND COALESCE(jp.is_deleted, false) = false',
}));
jest.mock('@/lib/studentApplicationSubmittedNotify', () => ({
  notifyStudentApplicationSubmitted: (...a) => mockNotify(...a),
}));

const fake = require('./fakeWorld');
const { POST } = require('../route');
const { DELETE } = require('../[id]/route');
const drafts = require('@/lib/studentApplicationDrafts');
const { campusProgramsForbiddenForAlumniResponse, alumniJobsForbiddenResponse } = require('@/lib/studentAlumni');

const post = (body) => POST({ json: async () => body });
const del = (id) => DELETE({}, { params: Promise.resolve({ id }) });

let world;
beforeEach(() => {
  jest.clearAllMocks();
  world = fake.createWorld();
  mockWorld = world;
  mockQuery.mockImplementation(fake.makeQuery(world));
  mockGetServerSession.mockImplementation(async () => fake.makeSession(world));
});

describe('Save draft', () => {
  it('requires a signed-in student', async () => {
    mockGetServerSession.mockResolvedValueOnce(null);
    expect((await post({ driveId: fake.DRIVE_ID })).status).toBe(401);
    mockGetServerSession.mockResolvedValueOnce(fake.makeSession(world, 'employer'));
    expect((await post({ driveId: fake.DRIVE_ID })).status).toBe(401);
    expect(world.drafts).toHaveLength(0);
  });

  it('creates one drive draft, then a second save updates the same record', async () => {
    const first = await post({ driveId: fake.DRIVE_ID, cvId: fake.CV_ID, locationPreference: 'Pune' });
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson.success).toBe(true);
    expect(world.drafts).toHaveLength(1);
    expect(world.drafts[0]).toMatchObject({ drive_id: fake.DRIVE_ID, student_cv_id: fake.CV_ID, location_preference: 'Pune' });

    const second = await post({ driveId: fake.DRIVE_ID, cvId: fake.CV_ID_2, locationPreference: 'Goa' });
    expect(second.status).toBe(200);
    expect((await second.json()).id).toBe(firstJson.id);
    expect(world.drafts).toHaveLength(1);
    expect(world.drafts[0]).toMatchObject({ student_cv_id: fake.CV_ID_2, location_preference: 'Goa' });
  });

  it('creates a program draft with no location', async () => {
    const res = await post({ jobId: fake.JOB_ID, cvId: fake.CV_ID });
    expect(res.status).toBe(200);
    expect(world.drafts[0]).toMatchObject({ job_id: fake.JOB_ID, drive_id: null, location_preference: null });
  });

  it('writes nothing outside the draft table and sends no notification', async () => {
    await post({ driveId: fake.DRIVE_ID });
    await post({ jobId: fake.JOB_ID });
    expect(world.applications).toHaveLength(0);
    expect(world.programApplications).toHaveLength(0);
    expect(mockNotify).not.toHaveBeenCalled();
    const writes = world.log.filter((l) => /^(INSERT|UPDATE|DELETE)/i.test(l));
    expect(writes.every((l) => l.includes('student_application_drafts'))).toBe(true);
  });

  it.each([
    ['neither id', {}],
    ['both ids', { driveId: fake.DRIVE_ID, jobId: fake.JOB_ID }],
    ['bad drive id', { driveId: 'not-a-uuid' }],
    ['bad job id', { jobId: 'nope' }],
    ['bad cv id', { jobId: fake.JOB_ID, cvId: 'x' }],
    ['location on a job', { jobId: fake.JOB_ID, locationPreference: 'Pune' }],
    ['location too long', { driveId: fake.DRIVE_ID, locationPreference: 'x'.repeat(256) }],
  ])('rejects %s with 400 and writes nothing', async (_name, body) => {
    expect((await post(body)).status).toBe(400);
    expect(world.drafts).toHaveLength(0);
  });

  it('an alumnus cannot draft a placement drive', async () => {
    world.isAlumni = true;
    const res = await post({ driveId: fake.DRIVE_ID });
    expect(res.status).toBe(403);
    expect(world.drafts).toHaveLength(0);
  });

  it('audience rules for programs match the submit route', async () => {
    world.jobs[fake.JOB_ID].job_type = 'full_time';
    expect((await post({ jobId: fake.JOB_ID })).status).toBe(403); // campus student, alumni job
    world.isAlumni = true;
    expect((await post({ jobId: fake.JOB_ID })).status).toBe(200); // alumnus, alumni job
    world.jobs[fake.JOB_ID].job_type = 'internship';
    expect((await post({ jobId: fake.JOB_ID })).status).toBe(403); // alumnus, campus program
    expect(world.drafts).toHaveLength(1);
  });

  it('refuses an opening that is not visible to the student campus', async () => {
    world.jobs[fake.JOB_ID].visibility = { [fake.T2]: { college_status: 'approved' } };
    expect((await post({ jobId: fake.JOB_ID })).status).toBe(404);
    world.drives[fake.DRIVE_ID].tenant_id = fake.T2;
    expect((await post({ driveId: fake.DRIVE_ID })).status).toBe(404);
    expect(world.drafts).toHaveLength(0);
  });

  it('refuses when an application already exists, including a withdrawn one', async () => {
    world.applications.push({ id: 'a1', student_id: world.studentId, drive_id: fake.DRIVE_ID, status: 'shortlisted', is_deleted: false });
    const exists = await post({ driveId: fake.DRIVE_ID });
    expect(exists.status).toBe(409);

    world.programApplications.push({ id: 'p1', student_id: world.studentId, job_id: fake.JOB_ID, status: 'withdrawn', is_deleted: false });
    const withdrawn = await post({ jobId: fake.JOB_ID });
    expect(withdrawn.status).toBe(409);
    expect((await withdrawn.json()).error).toMatch(/Withdrawal is final/i);

    world.programApplications[0].is_deleted = true; // hidden but still withdrawn
    expect((await post({ jobId: fake.JOB_ID })).status).toBe(409);
    expect(world.drafts).toHaveLength(0);
  });

  it('allows a draft when the only application is soft-deleted and not withdrawn (it can be restored on submit)', async () => {
    world.applications.push({ id: 'a1', student_id: world.studentId, drive_id: fake.DRIVE_ID, status: 'shortlisted', is_deleted: true });
    expect((await post({ driveId: fake.DRIVE_ID })).status).toBe(200);
  });

  it('refuses an archived student', async () => {
    world.archived = true;
    const res = await post({ driveId: fake.DRIVE_ID });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/archived/i);
  });

  it('rejects a CV that is not available', async () => {
    const res = await post({ jobId: fake.JOB_ID, cvId: '99999999-9999-4999-8999-999999999999' });
    expect(res.status).toBe(400);
    expect(world.drafts).toHaveLength(0);
  });

  it('answers 503 with a clear message when the draft table is missing', async () => {
    world.draftTableError = '42P01';
    const res = await post({ driveId: fake.DRIVE_ID });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/not available/i);
  });
});

describe('Discard draft', () => {
  it('removes the student own draft', async () => {
    const saved = await (await post({ driveId: fake.DRIVE_ID })).json();
    const res = await del(saved.id);
    expect(res.status).toBe(200);
    expect(world.drafts).toHaveLength(0);
  });

  it('returns 404 for another student draft and leaves it in place', async () => {
    world.drafts.push({ id: 'ffffffff-ffff-4fff-8fff-000000000099', student_id: fake.OTHER_STUDENT_ID, drive_id: fake.DRIVE_ID, job_id: null });
    const res = await del('ffffffff-ffff-4fff-8fff-000000000099');
    expect(res.status).toBe(404);
    expect(world.drafts).toHaveLength(1);
  });

  it('returns 404 for a malformed id and 401 without a session', async () => {
    expect((await del('not-a-uuid')).status).toBe(404);
    mockGetServerSession.mockResolvedValueOnce(null);
    expect((await del('ffffffff-ffff-4fff-8fff-000000000001')).status).toBe(401);
  });
});

describe('deleteDraftAfterSubmit', () => {
  it('removes only that student draft for that opening', async () => {
    world.drafts.push(
      { id: 'd1', student_id: world.studentId, drive_id: fake.DRIVE_ID, job_id: null },
      { id: 'd2', student_id: fake.OTHER_STUDENT_ID, drive_id: fake.DRIVE_ID, job_id: null },
      { id: 'd3', student_id: world.studentId, drive_id: null, job_id: fake.JOB_ID },
    );
    await drafts.deleteDraftAfterSubmit({ studentId: world.studentId, driveId: fake.DRIVE_ID });
    expect(world.drafts.map((d) => d.id).sort()).toEqual(['d2', 'd3']);
  });

  it('never throws, even if the database fails', async () => {
    mockQuery.mockRejectedValueOnce(new Error('connection lost'));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(drafts.deleteDraftAfterSubmit({ studentId: world.studentId, jobId: fake.JOB_ID })).resolves.toBeUndefined();
    spy.mockRestore();
    world.draftTableError = '42P01';
    await expect(drafts.deleteDraftAfterSubmit({ studentId: world.studentId, jobId: fake.JOB_ID })).resolves.toBeUndefined();
  });
});

describe('messages', () => {
  it('audience errors use the same wording as the existing helpers', async () => {
    expect((await campusProgramsForbiddenForAlumniResponse().json()).error).toBe(drafts.DRAFT_ERR_CAMPUS_FOR_ALUMNI);
    expect((await alumniJobsForbiddenResponse().json()).error).toBe(drafts.DRAFT_ERR_ALUMNI_JOBS_ONLY);
  });
});
