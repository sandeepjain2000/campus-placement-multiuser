import { mapStudentDriveListRow } from '@/lib/placementDriveJobFields';

const base = {
  id: 'd1', company: 'Acme', website: null, role: 'Engineer', date: '2027-01-15', type: 'on_campus', venue: 'Hall',
  status: 'approved', description: 'x', min_cgpa: 7, max_backlogs: 0, batch_year: 2027, eligible_branches: ['CSE'],
  application_deadline: null, job_type: 'full_time', skills_required: ['React'], additional_info: null,
  vacancies: 10, registered: 2, applied: false, application_status: null,
};

describe('mapStudentDriveListRow raw pay (P.1, additive)', () => {
  it('adds numeric salaryMin and salaryMax, and keeps the existing display fields', () => {
    const m = mapStudentDriveListRow({ ...base, salary_min: '800000.00', salary_max: 1500000 });
    expect(m.salaryMin).toBe(800000);
    expect(m.salaryMax).toBe(1500000);
    expect(m.salary).toBe('₹8,00,000 - ₹15,00,000');
    expect(typeof m.salaryWords).toBe('string');
    expect(m.salaryWords.length).toBeGreaterThan(0);
  });

  it('is null when pay is not set, including the legacy query that selects no pay columns', () => {
    const none = mapStudentDriveListRow({ ...base, salary_min: null, salary_max: null });
    expect(none.salaryMin).toBeNull();
    expect(none.salaryMax).toBeNull();
    expect(none.salary).toBe('Not disclosed');
    const legacy = mapStudentDriveListRow({ ...base }); // columns absent
    expect(legacy.salaryMin).toBeNull();
    expect(legacy.salaryMax).toBeNull();
  });

  it('handles a single bound and non-numeric junk safely', () => {
    expect(mapStudentDriveListRow({ ...base, salary_min: 600000, salary_max: null })).toMatchObject({ salaryMin: 600000, salaryMax: null });
    expect(mapStudentDriveListRow({ ...base, salary_min: 'abc', salary_max: undefined })).toMatchObject({ salaryMin: null, salaryMax: null });
  });

  it('leaves every other existing key unchanged', () => {
    const m = mapStudentDriveListRow({ ...base, salary_min: 800000, salary_max: 1500000 });
    expect(m).toMatchObject({
      id: 'd1', company: 'Acme', role: 'Engineer', type: 'on_campus', status: 'approved', jobType: 'full_time',
      minCgpa: 7, cgpa: 7, maxBacklogs: 0, batchYear: 2027, applied: false, applicationStatus: null,
    });
    expect(m).not.toHaveProperty('ctcBreakup');
    expect(m).not.toHaveProperty('ctc_breakup');
  });
});