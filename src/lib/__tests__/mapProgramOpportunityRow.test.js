import { mapProgramOpportunityRow } from '@/lib/internshipPlacementRules';

/** The exact key set the mapper returned before Phase 4. Campus payloads must stay byte-for-byte compatible. */
const PRE_PHASE4_KEYS = [
  'id', 'title', 'description', 'jobType', 'isAlumniJob', 'salaryMin', 'salaryMax', 'minCgpa', 'maxBacklogs',
  'eligibleBranches', 'batchYear', 'vacancies', 'skillsRequired', 'applicationDeadline', 'startDate', 'endDate',
  'createdAt', 'employerId', 'companyName', 'website', 'status', 'hasApplied', 'applicationStatus',
].sort();
const ALUMNI_KEYS = ['locations', 'workMode', 'seniorityLevel', 'minExperienceYears', 'maxExperienceYears'];

const base = {
  id: 'job-1', title: 'Role', description: 'd', salary_min: '100000', salary_max: 200000, min_cgpa: 7, max_backlogs: 0,
  eligible_branches: ['CSE'], batch_year: 2027, vacancies: 3, skills_required: ['React'], application_deadline: '2027-01-01',
  created_at: '2026-12-01', employer_id: 'e1', company_name: 'Acme', website: 'https://acme.test', status: 'published',
  application_id: null, application_status: null,
  // present on every row once the query selects them, even for campus rows
  locations: ['India'], work_mode: null, seniority_level: null, min_experience_years: null, max_experience_years: null,
};

describe('mapProgramOpportunityRow: campus kinds are unchanged', () => {
  it.each(['internship', 'short_project', 'hackathon'])('%s keeps exactly the pre-Phase-4 keys, even when alumni columns are on the row', (jobType) => {
    const m = mapProgramOpportunityRow({ ...base, job_type: jobType, internship_start_date: '2027-02-01', internship_end_date: '2027-05-01' });
    expect(Object.keys(m).sort()).toEqual(PRE_PHASE4_KEYS);
    for (const k of ALUMNI_KEYS) expect(m).not.toHaveProperty(k);
    expect(m.isAlumniJob).toBe(false);
  });

  it('keeps the same values it produced before (spot check)', () => {
    const m = mapProgramOpportunityRow({ ...base, job_type: 'internship', application_id: 'a1', application_status: 'applied' });
    expect(m).toMatchObject({
      id: 'job-1', jobType: 'internship', salaryMin: 100000, salaryMax: 200000, minCgpa: 7, maxBacklogs: 0,
      eligibleBranches: ['CSE'], batchYear: 2027, companyName: 'Acme', hasApplied: true, applicationStatus: 'applied',
    });
  });
});

describe('mapProgramOpportunityRow: alumni jobs gain the five attributes', () => {
  const alumni = {
    ...base, job_type: 'full_time', locations: ['Bangalore', 'Pune'], work_mode: 'hybrid', seniority_level: 'senior',
    min_experience_years: '5', max_experience_years: 8,
  };

  it.each(['full_time', 'contract'])('%s rows carry locations, workMode, seniorityLevel and the experience range', (jobType) => {
    const m = mapProgramOpportunityRow({ ...alumni, job_type: jobType });
    expect(m).toMatchObject({
      isAlumniJob: true,
      locations: ['Bangalore', 'Pune'],
      workMode: 'hybrid',
      seniorityLevel: 'senior',
      minExperienceYears: 5,
      maxExperienceYears: 8,
    });
  });

  it('is the pre-Phase-4 shape plus exactly those five keys, and campus criteria stay nulled for alumni', () => {
    const m = mapProgramOpportunityRow(alumni);
    expect(Object.keys(m).sort()).toEqual([...PRE_PHASE4_KEYS, ...ALUMNI_KEYS].sort());
    expect(m).toMatchObject({ minCgpa: null, maxBacklogs: null, eligibleBranches: null, batchYear: null });
  });

  it('is null-safe: missing columns (fallback query), nulls and junk', () => {
    const noCols = mapProgramOpportunityRow({ ...base, job_type: 'full_time', locations: undefined, work_mode: undefined, seniority_level: undefined, min_experience_years: undefined, max_experience_years: undefined });
    expect(noCols).toMatchObject({ locations: null, workMode: null, seniorityLevel: null, minExperienceYears: null, maxExperienceYears: null });
    const junk = mapProgramOpportunityRow({ ...base, job_type: 'contract', locations: 'Pune', work_mode: '', seniority_level: null, min_experience_years: 0 });
    expect(junk.locations).toBeNull();
    expect(junk.workMode).toBeNull();
    expect(junk.minExperienceYears).toBe(0); // zero is a real value, not "missing"
  });
});
describe('mapped alumni rows feed the AI search filters (field names line up end to end)', () => {
  const { searchOpportunities } = require('@/lib/aiSearch/scorer');
  const { validateIntent } = require('@/lib/aiSearch/intentSchema');
  const rows = [
    { ...base, id: 'a', title: 'React Engineer', job_type: 'full_time', locations: ['Bangalore'], work_mode: 'remote', seniority_level: 'mid', min_experience_years: 2, max_experience_years: 5 },
    { ...base, id: 'b', title: 'React Engineer', job_type: 'full_time', locations: ['Pune'], work_mode: 'onsite', seniority_level: 'senior', min_experience_years: 6, max_experience_years: 9 },
    { ...base, id: 'c', title: 'React Engineer', job_type: 'contract', locations: undefined, work_mode: undefined, seniority_level: undefined, min_experience_years: undefined, max_experience_years: undefined },
  ].map(mapProgramOpportunityRow);

  const run = (raw) => {
    const { intent } = validateIntent(raw, { page: 'job' });
    return searchOpportunities({ page: 'job', items: rows, rawQuery: 'react engineer', intent, now: new Date(2026, 11, 16) });
  };

  it('work mode, location, seniority and experience filter on the mapped fields; rows without data are counted, not matched', () => {
    const r = run({ mustGroups: [['react']], workModes: ['remote'], locations: ['bangalore'] });
    expect(r.results.map((x) => x.item.id)).toEqual(['a']);
    expect(r.excludedForMissingData.map((e) => e.constraint).sort()).toEqual(['locations', 'workModes']);
    expect(run({ mustGroups: [['react']], seniority: ['senior'] }).results.map((x) => x.item.id)).toEqual(['b']);
    expect(run({ mustGroups: [['react']], experienceYears: { min: 3, max: 3 } }).results.map((x) => x.item.id)).toEqual(['a']);
  });
});