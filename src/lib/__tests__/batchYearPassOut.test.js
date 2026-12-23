/**
 * Batch-year fix (2026-12-14): a posting's batch year is the graduating batch (pass-out year), so it is
 * matched to the student's graduation year. Covers the eligibility row, the page context, and the drive
 * form's year range. The rule itself is in postingEligibilityCriteria.test.js and getApplyBlockReason.test.js.
 */
import { buildPostingEligibilityChecks } from '@/lib/buildPostingEligibilityChecks';
import { buildStudentApplyContext } from '@/lib/studentApplyContext';
import { validatePlacementDriveForm } from '@/lib/placementDriveJobFields';
import { getInternshipBatchYearBounds } from '@/lib/internshipPostingMeta';

const batchRow = (opportunity, student, audience = 'student') =>
  buildPostingEligibilityChecks(opportunity, student, { audience }).find((r) => r.id === 'batch');

describe('eligibility row for the posting batch year', () => {
  it('student: pass-out label, met when the graduation year matches, and shows that year', () => {
    const row = batchRow({ batchYear: 2026 }, { batchYear: 2022, graduationYear: 2026 });
    expect(row).toMatchObject({ label: 'Graduating batch (pass-out year)', requirement: '2026', met: true, detail: 'Your pass-out year: 2026' });
  });

  it('student: not met when the graduation year differs (admission year is ignored)', () => {
    const row = batchRow({ batchYear: 2026 }, { batchYear: 2026, graduationYear: 2030 });
    expect(row.met).toBe(false);
    expect(row.detail).toBe('Your pass-out year: 2030');
  });

  it('student with no graduation year: not met and told to ask the placement office', () => {
    const row = batchRow({ batchYear: 2026 }, { batchYear: 2022, graduationYear: null });
    expect(row.met).toBe(false);
    expect(row.detail).toMatch(/Ask your placement office to add it/);
  });

  it('college and employer views show the same label without a met state', () => {
    for (const audience of ['college', 'employer']) {
      expect(batchRow({ batchYear: 2027 }, null, audience)).toEqual({
        id: 'batch',
        label: 'Graduating batch (pass-out year)',
        requirement: '2027',
        met: null,
      });
    }
  });
});

describe('page apply context carries the graduation year from the API', () => {
  it('reads graduationYear (and the snake_case form) as a number', () => {
    expect(buildStudentApplyContext({ currentStudent: { batchYear: 2022, graduationYear: 2026 } })).toMatchObject({
      batchYear: 2022,
      graduationYear: 2026,
    });
    expect(buildStudentApplyContext({ currentStudent: { graduation_year: '2027' } }).graduationYear).toBe(2027);
    expect(buildStudentApplyContext({ currentStudent: {} }).graduationYear).toBeNull();
    expect(buildStudentApplyContext(null).graduationYear).toBeNull();
  });
});

describe('drive form batch year uses the pass-out range (optional)', () => {
  const base = { title: 'Campus Hiring Drive', driveDate: '', maxBacklogs: '0', batchYear: '' };
  const { min, max } = getInternshipBatchYearBounds();
  const batchErr = (batchYear) => validatePlacementDriveForm({ ...base, batchYear }).batchYear;

  it('blank stays allowed', () => {
    expect(batchErr('')).toBeUndefined();
  });
  it('current year through four years ahead is allowed', () => {
    expect(batchErr(String(min))).toBeUndefined();
    expect(batchErr(String(max))).toBeUndefined();
  });
  it('a past year or more than four years ahead is refused', () => {
    expect(batchErr(String(min - 1))).toMatch(/cannot be before/);
    expect(batchErr(String(max + 1))).toMatch(/cannot be after/);
  });
});
