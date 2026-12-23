const {
  evaluateBacklogEligibility,
  evaluateBatchYearEligibility,
  evaluateBranchEligibility,
  evaluateApplicationDeadlineEligibility,
} = require('../postingEligibilityCriteria');

describe('postingEligibilityCriteria', () => {
  it('blocks when backlogs exceed max', () => {
    expect(evaluateBacklogEligibility(2, 3).eligible).toBe(false);
  });

  it('allows when backlogs within max', () => {
    expect(evaluateBacklogEligibility(2, 1).eligible).toBe(true);
  });

  it('blocks when batch year mismatches', () => {
    expect(evaluateBatchYearEligibility(2025, 2024).eligible).toBe(false);
  });

  describe('posting batch year = graduating batch (pass-out year)', () => {
    it('matches the student graduation year and names it in the message', () => {
      expect(evaluateBatchYearEligibility(2026, 2026)).toEqual({ eligible: true });
      expect(evaluateBatchYearEligibility(2027, 2026)).toEqual({
        eligible: false,
        reason: 'This opening is for students graduating in 2027; your profile shows graduation year 2026.',
      });
    });

    it('asks the student to get the graduation year added when it is missing', () => {
      for (const missing of [null, undefined, '']) {
        const r = evaluateBatchYearEligibility(2026, missing);
        expect(r.eligible).toBe(false);
        expect(r.reason).toBe(
          'This opening is for students graduating in 2026. Your profile has no graduation year yet; ask your placement office to add it.',
        );
      }
    });

    it('a posting with no batch year is open to every year, including a student with no graduation year', () => {
      expect(evaluateBatchYearEligibility(null, null).eligible).toBe(true);
      expect(evaluateBatchYearEligibility('', 2026).eligible).toBe(true);
    });
  });

  it('does not block on branch text while matching is disabled', () => {
    expect(evaluateBranchEligibility(['CSE'], 'ECE', '').eligible).toBe(true);
    expect(evaluateBranchEligibility(['Computer Science & Engineering'], 'CSE', '').eligible).toBe(true);
  });

  it('matches eligibility groups when enabled', () => {
    expect(
      evaluateBranchEligibility(['Computer Science'], 'ECE', 'Electronics', {
        eligibilityGroupCode: 'computer_science',
        eligibilityGroupName: 'Computer Science',
      }).eligible,
    ).toBe(true);
    expect(
      evaluateBranchEligibility(['Electronics'], 'CSE', 'Computer Science', {
        eligibilityGroupCode: 'computer_science',
        eligibilityGroupName: 'Computer Science',
      }).eligible,
    ).toBe(false);
  });

  it('blocks when student eligibility group does not match posting groups', () => {
    const result = evaluateBranchEligibility(['Mechanical'], 'CSE', 'Computer Science', {
      eligibilityGroupCode: 'computer_science',
      eligibilityGroupName: 'Computer Science',
    });
    expect(result.eligible).toBe(false);
    expect(result.reason).toMatch(/Mechanical/);
  });

  it('blocks after application deadline', () => {
    const past = new Date();
    past.setDate(past.getDate() - 2);
    expect(evaluateApplicationDeadlineEligibility(past.toISOString()).eligible).toBe(false);
  });
});
