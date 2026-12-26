const {
  ASSESSMENT_ALUMNI_CAMPUS_REJECT,
  ASSESSMENT_CAMPUS_ALUMNI_JOB_REJECT,
  getAssessmentAccountTypeBlock,
} = require('../assessmentUploadEligibility');
const { getAssessmentExportBlockReason } = require('../assessmentExportEligibility');

describe('getAssessmentAccountTypeBlock', () => {
  it('blocks alumni on internships, projects and drives', () => {
    expect(getAssessmentAccountTypeBlock({ isAlumni: true, jobType: 'internship' })).toBe(
      ASSESSMENT_ALUMNI_CAMPUS_REJECT,
    );
    expect(getAssessmentAccountTypeBlock({ isAlumni: true, jobType: 'short_project' })).toBe(
      ASSESSMENT_ALUMNI_CAMPUS_REJECT,
    );
    expect(getAssessmentAccountTypeBlock({ isAlumni: true, isDrive: true })).toBe(
      ASSESSMENT_ALUMNI_CAMPUS_REJECT,
    );
  });

  it('blocks campus students on alumni jobs', () => {
    expect(getAssessmentAccountTypeBlock({ isAlumni: false, jobType: 'full_time' })).toBe(
      ASSESSMENT_CAMPUS_ALUMNI_JOB_REJECT,
    );
    expect(getAssessmentAccountTypeBlock({ isAlumni: false, jobType: 'contract' })).toBe(
      ASSESSMENT_CAMPUS_ALUMNI_JOB_REJECT,
    );
  });

  it('allows matching account types', () => {
    expect(getAssessmentAccountTypeBlock({ isAlumni: false, jobType: 'internship' })).toBeNull();
    expect(getAssessmentAccountTypeBlock({ isAlumni: false, isDrive: true })).toBeNull();
    expect(getAssessmentAccountTypeBlock({ isAlumni: true, jobType: 'full_time' })).toBeNull();
  });
});

describe('getAssessmentExportBlockReason account type and batch', () => {
  const campusStudent = {
    cgpa: 8,
    branch: 'CSE',
    department: 'Computer Science',
    graduationYear: 2026,
    backlogsActive: 0,
    hasResume: true,
    isPlacementLocked: false,
    isAlumni: false,
  };

  it('blocks alumni on a campus internship list', () => {
    expect(
      getAssessmentExportBlockReason(
        { batchYear: 2026, jobType: 'internship', isDrive: false },
        { ...campusStudent, isAlumni: true, graduationYear: 2022 },
      ),
    ).toBe(ASSESSMENT_ALUMNI_CAMPUS_REJECT);
  });

  it('blocks a campus student on an alumni job list', () => {
    expect(
      getAssessmentExportBlockReason(
        { batchYear: 2022, jobType: 'full_time', isDrive: false },
        campusStudent,
      ),
    ).toBe(ASSESSMENT_CAMPUS_ALUMNI_JOB_REJECT);
  });

  it('blocks a graduation-year mismatch', () => {
    expect(
      getAssessmentExportBlockReason(
        { minCgpa: 7, batchYear: 2026, jobType: 'internship', isDrive: false },
        { ...campusStudent, graduationYear: 2025 },
      ),
    ).toMatch(/graduating in 2026/);
  });
});
