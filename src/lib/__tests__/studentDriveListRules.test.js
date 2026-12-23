import { driveMatchesLegacySearch, driveOpportunityFromRow, getDriveApplyState } from '@/lib/studentDriveListRules';
import { mapStudentDriveListRow, driveEligibilityOpportunity } from '@/lib/placementDriveJobFields';
import { getApplyBlockReason } from '@/lib/getApplyBlockReason';
import { buildPostingEligibilityChecks } from '@/lib/buildPostingEligibilityChecks';

describe('driveMatchesLegacySearch (extracted from the Drives page, behaviour unchanged)', () => {
  const drive = { company: 'Acme Corp', role: 'Software Engineer' };

  it('empty search matches everything', () => {
    expect(driveMatchesLegacySearch(drive, '')).toBe(true);
  });
  it('company or role substring, case-insensitive', () => {
    expect(driveMatchesLegacySearch(drive, 'acme')).toBe(true);
    expect(driveMatchesLegacySearch(drive, 'ENGINEER')).toBe(true);
    expect(driveMatchesLegacySearch(drive, 'xyz')).toBe(false);
  });
  it('the whole query is one substring: it does not span company and role, and is not trimmed', () => {
    expect(driveMatchesLegacySearch(drive, 'acme software')).toBe(false);
    expect(driveMatchesLegacySearch(drive, 'acme ')).toBe(true);
    expect(driveMatchesLegacySearch(drive, 'acme  ')).toBe(false);
  });
  it('tolerates a missing company or role instead of throwing', () => {
    expect(driveMatchesLegacySearch({ role: 'Analyst' }, 'ana')).toBe(true);
    expect(driveMatchesLegacySearch({}, 'x')).toBe(false);
  });
});

describe('getDriveApplyState (extracted from the Drives page)', () => {
  const ctx = {
    currentStudent: { cgpa: 8, hasResume: true, isPlacementLocked: false, backlogsActive: 0, branch: 'CSE', department: 'B.Tech', batchYear: 2026 },
    driveApplyOptions: { openStatuses: ['approved', 'scheduled'] },
    globalBlockedReason: null,
    now: new Date(2026, 11, 16, 12, 0, 0),
  };
  const open = { status: 'approved', jobType: 'full_time', deadline: null, applied: false, applicationStatus: null };

  it('an open, unapplied drive can be applied to', () => {
    const s = getDriveApplyState(open, ctx);
    expect(s).toMatchObject({ isExpired: false, activeApplication: false, hasPriorApplication: false, blockReason: null, canApplyNow: true });
  });

  it('expired deadlines use the raw timestamp comparison the page uses', () => {
    expect(getDriveApplyState({ ...open, deadline: new Date(2026, 11, 16, 9, 0).toISOString() }, ctx).isExpired).toBe(true);
    expect(getDriveApplyState({ ...open, deadline: new Date(2026, 11, 16, 18, 0).toISOString() }, ctx).isExpired).toBe(false);
  });

  it('applied, withdrawn and rejected are not applyable and skip the block-reason lookup', () => {
    const applied = getDriveApplyState({ ...open, applied: true, applicationStatus: 'applied' }, ctx);
    expect(applied.activeApplication).toBe(true);
    expect(applied.blockReason).toBeNull();
    expect(applied.canApplyNow).toBe(false);
    const w = getDriveApplyState({ ...open, applicationStatus: 'Withdrawn' }, ctx);
    expect(w).toMatchObject({ isWithdrawnFinal: true, hasPriorApplication: true, canApplyNow: false });
    const r = getDriveApplyState({ ...open, applicationStatus: 'rejected' }, ctx);
    expect(r).toMatchObject({ isRejected: true, hasPriorApplication: true, canApplyNow: false });
  });

  it('a global block or a non-open status gives a reason', () => {
    expect(getDriveApplyState(open, { ...ctx, globalBlockedReason: 'Upload your CV' }).blockReason).toBe('Upload your CV');
    expect(getDriveApplyState({ ...open, status: 'completed' }, ctx).blockReason).toMatch(/not accepting/i);
  });
});

describe('D.1: drive eligibility display matches the server for every drive job type', () => {
  const OPEN = ['approved', 'scheduled'];
  const student = { cgpa: 6, backlogsActive: 2, branch: 'CSE', department: 'B.Tech', batchYear: 2022, graduationYear: 2026, hasResume: true, isPlacementLocked: false, hasVerifiedCv: true };
  const rawDrive = (jobType, over = {}) => ({
    id: 'drive-1', company: 'Acme', role: 'Engineer', date: '2099-01-01', type: 'on_campus', status: 'approved',
    description: 'x', vacancies: 10, min_cgpa: 9, max_backlogs: 0, batch_year: 2027, eligible_branches: ['ECE'],
    application_deadline: null, skills_required: [], applied: false, application_status: null, job_type: jobType, ...over,
  });
  const ctx = (s = student) => ({ currentStudent: s, driveApplyOptions: { openStatuses: OPEN }, globalBlockedReason: null, now: new Date(2026, 11, 16, 12) });

  it.each(['full_time', 'contract', 'internship', 'ppo'])('%s drive: an ineligible student is blocked in the browser, with the same reason as the server', (jobType) => {
    const raw = rawDrive(jobType);
    const mapped = mapStudentDriveListRow(raw);
    const state = getDriveApplyState(mapped, ctx());
    const server = getApplyBlockReason(driveEligibilityOpportunity({ ...raw, drive_status: 'approved' }), student, { openStatuses: OPEN });
    expect(server).toMatch(/CGPA/);
    expect(state.blockReason).toBe(server);
    expect(state.canApplyNow).toBe(false);
  });

  it.each(['full_time', 'contract', 'internship', 'ppo'])('%s drive: the eligibility panel lists the criteria', (jobType) => {
    const mapped = mapStudentDriveListRow(rawDrive(jobType));
    const ids = buildPostingEligibilityChecks(driveOpportunityFromRow(mapped), student, { audience: 'student', openStatuses: OPEN }).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['cgpa', 'backlogs', 'batch']));
  });

  it.each(['full_time', 'contract', 'internship', 'ppo'])('%s drive: an eligible student can apply', (jobType) => {
    const eligible = { ...student, cgpa: 9.5, backlogsActive: 0, batchYear: 2023, graduationYear: 2027 };
    const state = getDriveApplyState(mapStudentDriveListRow(rawDrive(jobType)), ctx(eligible));
    expect(state.blockReason).toBeNull();
    expect(state.canApplyNow).toBe(true);
  });

  it('a drive with no criteria stays open to everyone', () => {
    const raw = rawDrive('full_time', { min_cgpa: null, max_backlogs: null, batch_year: null, eligible_branches: null });
    expect(getDriveApplyState(mapStudentDriveListRow(raw), ctx()).canApplyNow).toBe(true);
  });

  it('expired deadline and non-open status still block, for any job type', () => {
    expect(getDriveApplyState(mapStudentDriveListRow(rawDrive('full_time', { min_cgpa: null, max_backlogs: null, batch_year: null, application_deadline: new Date(2020, 0, 1).toISOString() })), ctx()).canApplyNow).toBe(false);
    const closed = getDriveApplyState(mapStudentDriveListRow(rawDrive('contract', { status: 'completed', min_cgpa: null, max_backlogs: null, batch_year: null })), ctx());
    expect(closed.blockReason).toMatch(/not accepting/i);
  });
});