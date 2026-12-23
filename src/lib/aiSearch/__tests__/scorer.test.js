import { searchOpportunities } from '@/lib/aiSearch/scorer';
import { validateIntent } from '@/lib/aiSearch/intentSchema';

const NOW = new Date(2026, 11, 16, 15, 30, 0, 0);

const prog = (over) => ({
  id: 'x',
  title: '',
  description: '',
  jobType: 'internship',
  skillsRequired: ['General'],
  companyName: 'Co',
  salaryMin: null,
  salaryMax: null,
  applicationDeadline: null,
  startDate: null,
  endDate: null,
  minCgpa: null,
  hasApplied: false,
  applicationStatus: null,
  status: 'published',
  ...over,
});

// A realistic internship list. i1 is a THIN posting: empty description, skills General.
const I1 = prog({ id: 'i1', title: 'React Developer Intern', companyName: 'Acme' });
const I2 = prog({
  id: 'i2',
  title: 'Backend Engineer Intern',
  companyName: 'Beta Systems',
  skillsRequired: ['Java', 'Spring'],
  description: 'Build internal APIs. Some React dashboards.',
  salaryMin: 20000,
  salaryMax: 20000,
});
const I3 = prog({
  id: 'i3',
  title: 'Data Analyst Intern',
  companyName: 'Gamma',
  skillsRequired: ['SQL'],
  salaryMin: 10000,
  salaryMax: 12000,
  applicationDeadline: new Date(2026, 11, 1, 12),
});
const I4 = prog({ id: 'i4', title: 'UI Designer Intern', companyName: 'Delta', skillsRequired: ['Figma', 'React'] });
const I5 = prog({
  id: 'i5',
  title: 'Frontend Developer Intern',
  companyName: 'Acme Labs',
  skillsRequired: ['React', 'TypeScript'],
  salaryMin: 15000,
  salaryMax: 18000,
  applicationDeadline: new Date(2026, 11, 28, 12),
  startDate: '2027-01-10',
  endDate: '2027-06-30',
});
const INTERNSHIPS = [I1, I2, I3, I4, I5];

const run = (args) => searchOpportunities({ page: 'internship', items: INTERNSHIPS, now: NOW, ...args });
const ids = (r) => r.results.map((x) => x.item.id);

describe('empty box', () => {
  it('returns the page list unchanged, in the page order', () => {
    const r = run({ rawQuery: '' });
    expect(ids(r)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5']);
    const r2 = run({ rawQuery: '   ' });
    expect(ids(r2)).toEqual(['i1', 'i2', 'i3', 'i4', 'i5']);
  });

  it('a query made only of filter words keeps the list (no text requirement)', () => {
    expect(ids(run({ rawQuery: 'show me internships' }))).toEqual(['i1', 'i2', 'i3', 'i4', 'i5']);
  });
});

describe('keyword mode', () => {
  it('finds a thin posting by title: "React Developer Intern" with no description and General skills', () => {
    const r = run({ rawQuery: 'react developer' });
    expect(ids(r)).toContain('i1');
    expect(ids(r)[0]).toBe('i1');
    expect(ids(r)).toEqual(['i1', 'i5']);
  });

  it('single word matches title, then skills, then description; unrelated items are not shown', () => {
    expect(ids(run({ rawQuery: 'react' }))).toEqual(['i1', 'i4', 'i5', 'i2']);
  });

  it('does not pad with unrelated results', () => {
    expect(ids(run({ rawQuery: 'kubernetes' }))).toEqual([]);
  });

  it('never treats the General placeholder as a skill signal', () => {
    expect(ids(run({ rawQuery: 'general' }))).toEqual([]);
  });

  it('prefix and one-typo matching', () => {
    expect(ids(run({ rawQuery: 'dev' }))).toEqual(['i1', 'i5']);
    expect(ids(run({ rawQuery: 'devloper' }))).toEqual(['i1', 'i5']);
  });

  it('is deterministic and keeps page order for equal scores', () => {
    const a = ids(run({ rawQuery: 'intern' }));
    const b = ids(run({ rawQuery: 'intern' }));
    expect(a).toEqual(b);
    expect(a).toEqual(['i1', 'i2', 'i3', 'i4', 'i5']);
  });
});

describe('numbers in a keyword query', () => {
  it('a bare number never makes the query stricter, but still scores when it matches', () => {
    const items = [
      prog({ id: 'n1', title: 'Python Developer', companyName: 'A', description: '' }),
      prog({ id: 'n2', title: 'Game Jam 48', companyName: 'B', description: '' }),
    ];
    const r = searchOpportunities({ page: 'internship', items, rawQuery: 'python developer with 3 years experience', now: NOW });
    expect(ids(r)).toEqual(['n1']);
    expect(ids(searchOpportunities({ page: 'internship', items, rawQuery: 'game jam 48', now: NOW }))).toEqual(['n2']);
    expect(ids(searchOpportunities({ page: 'internship', items, rawQuery: '48', now: NOW }))).toEqual(['n2']);
  });
});

describe('baseline protection (the page\'s real existing search)', () => {
  it('keeps application-status matches on Internships (legacy searches status)', () => {
    const items = [prog({ id: 'a', title: 'Zeta Role', companyName: 'Zed', hasApplied: true, applicationStatus: 'shortlisted' }), I1];
    const r = searchOpportunities({ page: 'internship', items, rawQuery: 'shortlisted', now: NOW });
    expect(ids(r)).toEqual(['a']);
    expect(r.results[0].legacy).toBe(true);
  });

  it('keeps cross-field phrase matches the legacy substring search returns', () => {
    const r = run({ rawQuery: 'acme react' });
    expect(ids(r)).toContain('i1');
    expect(r.results.find((x) => x.item.id === 'i1').legacy).toBe(true);
  });

  it('keeps a legacy match even when AI groups would exclude it, ranked no lower than description-only matches', () => {
    const { intent } = validateIntent({ mustGroups: [['react']] }, { page: 'internship' });
    const items = [
      prog({ id: 'k1', title: 'Acme Data Analyst', companyName: 'Acme' }),
      prog({ id: 'k2', title: 'Other', companyName: 'Other', description: 'we use react daily' }),
    ];
    const r = searchOpportunities({ page: 'internship', items, rawQuery: 'acme', intent, now: NOW });
    // k1 fails the react group but is a legacy match, so it stays (and outranks the description-only match).
    expect(ids(r)).toEqual(['k1', 'k2']);
    // Same outcome regardless of list order.
    const items2 = [
      prog({ id: 'k2', title: 'Other', companyName: 'Other', description: 'we use react daily' }),
      prog({ id: 'k1', title: 'Acme React Role', companyName: 'Acme', description: '' }),
    ];
    const r2 = searchOpportunities({ page: 'internship', items: items2, rawQuery: 'acme', intent, now: NOW });
    expect(ids(r2)[0]).toBe('k1');
  });

  it('superset: every legacy match is present for a spread of keyword queries', () => {
    const { rowMatchesSearch } = require('@/lib/dataTableQuery');
    const { opportunitySearchText } = require('@/lib/tableQueryPresets');
    for (const q of ['acme', 'intern', 'act dev', 'ta ', 'Labs', 'zzz', 'delta ui']) {
      const legacy = INTERNSHIPS.filter((row) => rowMatchesSearch(row, opportunitySearchText, q)).map((r) => r.id);
      const got = ids(run({ rawQuery: q }));
      for (const id of legacy) expect(got).toContain(id);
    }
  });
});

describe('hard constraints and missing data', () => {
  it('stipend minimum: missing stipend does not satisfy it and is counted, not silently shown', () => {
    const r = run({ rawQuery: 'internships paying over 15k' });
    expect(r.spec.stipendMonthlyMin).toBe(15000);
    expect(ids(r)).toEqual(['i2', 'i5']);
    expect(r.excludedForMissingData).toEqual([{ constraint: 'stipend', label: 'stipend', count: 2 }]);
  });

  it('can include the missing-data items on request', () => {
    const r = run({ rawQuery: 'internships paying over 15k', includeMissing: ['stipend'] });
    expect(ids(r).sort()).toEqual(['i1', 'i2', 'i4', 'i5']);
  });

  it('closing this month: open deadlines inside the month only; passed and missing are excluded', () => {
    const r = run({ rawQuery: 'internships closing this month' });
    expect(ids(r)).toEqual(['i5']);
    // i3 closed earlier in the month: fails (not missing). i1, i2, i4 have no deadline: missing.
    expect(r.excludedForMissingData).toEqual([{ constraint: 'deadline', label: 'application deadline', count: 3 }]);
  });

  it('deadline day counts through its own evening (same rule as Apply)', () => {
    const items = [prog({ id: 'late', title: 'Late', applicationDeadline: new Date(2026, 11, 16, 9, 0) })];
    const r = searchOpportunities({ page: 'internship', items, rawQuery: 'closing today', now: NOW });
    expect(ids(r)).toEqual(['late']);
  });

  it('start and end windows come from the AI intent', () => {
    const { intent } = validateIntent({ startWindow: { preset: 'next_month' } }, { page: 'internship' });
    const r = searchOpportunities({ page: 'internship', items: INTERNSHIPS, rawQuery: 'starting next month', intent, now: NOW });
    expect(ids(r)).toEqual(['i5']);
  });

  it('a plain keyword is never turned into a hard filter', () => {
    const items = [prog({ id: 'h', title: 'Remote Support Intern' }), prog({ id: 'o', title: 'Other Intern' })];
    const r = searchOpportunities({ page: 'job', items: items.map((i) => ({ ...i, jobType: 'full_time' })), rawQuery: 'remote', now: NOW });
    expect(ids(r)).toEqual(['h']);
    expect(r.spec.workModes).toEqual([]);
  });
});

describe('capabilities: criteria the page cannot honour are reported, not applied', () => {
  it('city location on internships', () => {
    const { intent } = validateIntent({ mustGroups: [['react']], locations: ['bangalore'] }, { page: 'internship' });
    const r = run({ rawQuery: 'react in bangalore', intent });
    expect(ids(r)).toEqual(['i1', 'i4', 'i5', 'i2']);
    expect(r.spec.notApplied).toEqual([{ phrase: 'location', reason: 'no_location_data' }]);
  });

  it('pay on hackathons is not filtered (ambiguous prize/stipend) and says so', () => {
    const items = [prog({ id: 'h1', jobType: 'hackathon', title: 'AI Hackathon', salaryMin: 50000 })];
    const r = searchOpportunities({ page: 'hackathon', items, rawQuery: 'hackathons paying over 10k', now: NOW });
    expect(ids(r)).toEqual(['h1']);
    expect(r.spec.notApplied.map((n) => n.reason)).toContain('pay_unit_ambiguous');
  });

});

describe('alumni job annual salary filter (overlap rule; strict vs inclusive bounds)', () => {
  const L = 100_000;
  const J = (id, min, max) => prog({ id, jobType: 'full_time', title: `Software Engineer ${id}`, salaryMin: min, salaryMax: max });
  const JOBS = [
    J('a4to6', 4 * L, 6 * L),
    J('b8to12', 8 * L, 12 * L),
    J('c10', 10 * L, 10 * L),
    J('d9plus', 9 * L, null),
    J('e7max', null, 7 * L),
    J('f-nopay', null, null),
    J('g6to8', 6 * L, 8 * L),
    J('h12to15', 12 * L, 15 * L),
    J('k8', 8 * L, 8 * L),
  ];
  const search = (q, extra = {}) => searchOpportunities({ page: 'job', items: JOBS, rawQuery: q, now: NOW, ...extra });
  const sorted = (r) => ids(r).sort();

  it.each([
    'jobs paying more than 8 lakh per year',
    'more than 8 lakh',
    'over 8 LPA',
    'jobs over 8 lpa per annum',
    'salary above 8L',
  ])('"%s": strictly above 8 lakh; a band whose top is exactly 8 lakh is excluded', (q) => {
    const r = search(q);
    expect(r.spec.annualPayMin).toBe(8 * L);
    expect(r.spec.payMinExclusive).toBe(true);
    expect(r.spec.notApplied).toEqual([]);
    expect(sorted(r)).toEqual(['b8to12', 'c10', 'd9plus', 'h12to15']);
    expect(r.excludedForMissingData).toEqual([{ constraint: 'annualPay', label: 'pay', count: 1 }]);
  });

  it('"at least 8 lakh" includes exactly 8 lakh (bands reaching 8 lakh)', () => {
    const r = search('jobs paying at least 8 lakh');
    expect(r.spec.payMinExclusive).toBe(false);
    expect(sorted(r)).toEqual(['b8to12', 'c10', 'd9plus', 'g6to8', 'h12to15', 'k8']);
  });

  it.each(['jobs paying between 6 and 10 LPA', '6-10 LPA', '6 to 10 lakh', 'between 6 lakh and 10 lakh'])(
    '"%s": inclusive range, any overlap with 6–10 lakh',
    (q) => {
      const r = search(q);
      expect([r.spec.annualPayMin, r.spec.annualPayMax]).toEqual([6 * L, 10 * L]);
      expect([r.spec.payMinExclusive, r.spec.payMaxExclusive]).toEqual([false, false]);
      expect(sorted(r)).toEqual(['a4to6', 'b8to12', 'c10', 'd9plus', 'e7max', 'g6to8', 'k8']);
    },
  );

  it('"under 10 lakh" is strict; "up to 10 lakh" includes 10 lakh', () => {
    expect(sorted(search('jobs under 10 lakh'))).toEqual(['a4to6', 'b8to12', 'd9plus', 'e7max', 'g6to8', 'k8']);
    expect(sorted(search('jobs up to 10 lakh'))).toEqual(['a4to6', 'b8to12', 'c10', 'd9plus', 'e7max', 'g6to8', 'k8']);
  });

  it.each(['jobs paying at least ₹50,000 per month', 'at least 50k per month', 'minimum 50k monthly', 'at least ₹50,000/month'])(
    '"%s": monthly figure converted to ₹6,00,000 a year (inclusive)',
    (q) => {
      const r = search(q);
      expect(r.spec.annualPayMin).toBe(6 * L);
      expect(r.spec.payMinExclusive).toBe(false);
      expect(r.spec.notApplied).toEqual([]);
      expect(sorted(r)).toEqual(['a4to6', 'b8to12', 'c10', 'd9plus', 'e7max', 'g6to8', 'h12to15', 'k8']);
    },
  );

  it('a bare amount with no unit or period stays ambiguous and is not applied', () => {
    const r = search('jobs paying over 50k');
    expect(r.spec.annualPayMin).toBeNull();
    expect(r.spec.notApplied).toEqual([{ phrase: 'pay', reason: 'pay_unit_ambiguous' }]);
  });

  it('jobs without pay can be included on request', () => {
    const r = search('over 8 LPA', { includeMissing: ['annualPay'] });
    expect(sorted(r)).toContain('f-nopay');
  });

  it('unit and period words never become required search words (Internships and Drives too)', () => {
    const interns = [prog({ id: 'i20', title: 'Backend Intern', salaryMin: 20000, salaryMax: 25000 }), prog({ id: 'i10', title: 'QA Intern', salaryMin: 10000, salaryMax: 10000 })];
    const ri = searchOpportunities({ page: 'internship', items: interns, rawQuery: 'internships paying at least ₹20,000 per month', now: NOW });
    expect(ri.spec.literalTokens).toEqual([]);
    expect(ids(ri)).toEqual(['i20']);
    const yearly = searchOpportunities({ page: 'internship', items: interns, rawQuery: 'internships over 1.5 lakh per year', now: NOW });
    expect(yearly.spec.stipendMonthlyMin).toBe(12500);
    expect(ids(yearly)).toEqual(['i20']);
    const drives = [{ id: 'd1', role: 'SDE', company: 'Acme', jobType: 'full_time', salaryMin: 900000, salaryMax: 1200000 }];
    const rd = searchOpportunities({ page: 'drives', items: drives, rawQuery: 'drives paying more than 8 lakh per year', now: NOW });
    expect(rd.spec.literalTokens).toEqual([]);
    expect(ids(rd)).toEqual(['d1']);
  });

  it('a typed range wins over a different model range; the model range alone is used as given', () => {
    const { intent } = validateIntent({ annualPayMinInr: 5 * L, annualPayMaxInr: 7 * L }, { page: 'job' });
    expect([search('jobs paying between 6 and 10 LPA', { intent }).spec.annualPayMin, search('jobs paying between 6 and 10 LPA', { intent }).spec.annualPayMax]).toEqual([6 * L, 10 * L]);
    const only = search('well paid engineering roles', { intent });
    expect([only.spec.annualPayMin, only.spec.annualPayMax]).toEqual([5 * L, 7 * L]);
  });
});

describe('alumni job fields (after the API extension)', () => {
  const J1 = prog({ id: 'j1', jobType: 'full_time', title: 'React Engineer', workMode: 'remote', locations: ['Bangalore'], seniorityLevel: 'mid', minExperienceYears: 2, maxExperienceYears: 5 });
  const J2 = prog({ id: 'j2', jobType: 'contract', title: 'React Contractor', workMode: 'onsite', locations: ['Pune'], seniorityLevel: 'senior', minExperienceYears: 5, maxExperienceYears: 9 });
  const J3 = prog({ id: 'j3', jobType: 'full_time', title: 'React Lead' }); // no work mode, location, seniority, experience
  const jobs = [J1, J2, J3];
  const runJobs = (rawQuery, intentRaw) => {
    const intent = intentRaw ? validateIntent(intentRaw, { page: 'job' }).intent : null;
    return searchOpportunities({ page: 'job', items: jobs, rawQuery, intent, now: NOW });
  };

  it('work mode and location; items without the data are counted, not shown', () => {
    const r = runJobs('remote react engineer in bangalore', {
      mustGroups: [['react'], ['engineer']],
      workModes: ['remote'],
      locations: ['bangalore'],
    });
    expect(ids(r)).toEqual(['j1']);
    expect(r.excludedForMissingData.map((e) => e.constraint).sort()).toEqual([]);
  });

  it('missing work mode is reported when the text otherwise matches', () => {
    const r = runJobs('remote react', { mustGroups: [['react']], workModes: ['remote'] });
    expect(ids(r)).toEqual(['j1']);
    expect(r.excludedForMissingData).toEqual([{ constraint: 'workModes', label: 'work mode', count: 1 }]);
  });

  it('seniority, experience overlap and contract type', () => {
    expect(ids(runJobs('senior react', { mustGroups: [['react']], seniority: ['senior'] }))).toEqual(['j2']);
    expect(ids(runJobs('react 3 years', { mustGroups: [['react']], experienceYears: { min: 3, max: 3 } }))).toEqual(['j1']);
    expect(ids(runJobs('contract react', { mustGroups: [['react']], types: ['contract'] }))).toEqual(['j2']);
  });
});

describe('AI intent mode', () => {
  it('synonym groups are any-of, groups are AND', () => {
    const { intent } = validateIntent({ mustGroups: [['react', 'reactjs'], ['developer', 'engineer']] }, { page: 'internship' });
    const r = run({ rawQuery: 'web developer who knows react', intent });
    expect(ids(r)).toEqual(['i1', 'i5', 'i2']);
    expect(r.results.find((x) => x.item.id === 'i1').matched).toEqual(['react', 'developer']);
  });

  it('shouldTerms only rank, never exclude', () => {
    const { intent } = validateIntent({ mustGroups: [['react']], shouldTerms: ['typescript'] }, { page: 'internship' });
    const r = run({ rawQuery: 'react', intent });
    expect(ids(r)).toContain('i1');
    expect(ids(r)[0]).toBe('i1');
    expect(ids(r).indexOf('i5')).toBeLessThan(ids(r).indexOf('i4'));
  });

  it('explicit company criteria must match the company', () => {
    const { intent } = validateIntent({ companies: ['acme'] }, { page: 'internship' });
    expect(ids(run({ rawQuery: 'jobs at acme', intent }))).toEqual(['i1', 'i5']);
  });

  it('when the model returns nothing usable, an empty intent keeps the list', () => {
    const { intent } = validateIntent({}, { page: 'internship' });
    expect(ids(run({ rawQuery: 'something vague', intent }))).toEqual(['i1', 'i2', 'i3', 'i4', 'i5']);
  });
});

describe('eligibility on request', () => {
  const student = { cgpa: 8, hasResume: true, isPlacementLocked: false, backlogsActive: 0, branch: 'CSE', department: 'B.Tech', batchYear: 2026 };
  const items = [
    prog({ id: 'ok', title: 'Open Role', minCgpa: 6 }),
    prog({ id: 'high', title: 'Hard Role', minCgpa: 9.5 }),
    prog({ id: 'done', title: 'Applied Role', hasApplied: true, applicationStatus: 'applied' }),
  ];
  const eligibility = { currentStudent: student, applyOptions: {}, globalBlockedReason: null };

  it('without the request, ineligible items stay listed', () => {
    const r = searchOpportunities({ page: 'internship', items, rawQuery: '', now: NOW, eligibility });
    expect(ids(r)).toEqual(['ok', 'high', 'done']);
  });

  it('with an explicit ask, only items whose Apply control would be enabled remain', () => {
    const r = searchOpportunities({ page: 'internship', items, rawQuery: 'internships that i can apply to', now: NOW, eligibility });
    expect(ids(r)).toEqual(['ok']);
  });

  it('a global block (for example no résumé) gives an empty list and the reason', () => {
    const blocked = { ...eligibility, currentStudent: { ...student, hasResume: false }, globalBlockedReason: 'Upload your CV to apply.' };
    const r = searchOpportunities({ page: 'internship', items, rawQuery: 'opportunities i am eligible for', now: NOW, eligibility: blocked });
    expect(ids(r)).toEqual([]);
    expect(r.globalBlockedReason).toBe('Upload your CV to apply.');
  });
});

describe('drives', () => {
  const D = (over) => ({
    id: 'd',
    company: 'Acme',
    role: 'Software Engineer',
    description: null,
    skillsRequired: ['General'],
    additionalInfo: null,
    type: 'on_campus',
    date: '2027-01-15',
    deadline: null,
    applied: false,
    applicationStatus: null,
    status: 'approved',
    jobType: 'full_time',
    ...over,
  });
  const drives = [
    D({ id: 'd1', company: 'Acme', role: 'Software Engineer' }),
    D({ id: 'd2', company: 'Beta', role: 'Data Analyst', type: 'virtual', date: '2026-12-20' }),
    D({ id: 'd3', company: 'Gamma', role: 'Support Associate', type: 'off_campus', date: '2027-02-01' }),
  ];

  it('company/role keyword search matches the existing drives search', () => {
    const r = searchOpportunities({ page: 'drives', items: drives, rawQuery: 'acme', now: NOW });
    expect(ids(r)).toEqual(['d1']);
    const r2 = searchOpportunities({ page: 'drives', items: drives, rawQuery: 'analyst', now: NOW });
    expect(ids(r2)).toEqual(['d2']);
  });

  it('drive mode and drive-date windows', () => {
    const { intent } = validateIntent({ driveModes: ['virtual'], driveDateWindow: { preset: 'this_month' } }, { page: 'drives' });
    const r = searchOpportunities({ page: 'drives', items: drives, rawQuery: 'virtual drives this month', intent, now: NOW });
    expect(ids(r)).toEqual(['d2']);
  });

  it('"drives this week" resolves to the drive date by default on this page', () => {
    const r = searchOpportunities({ page: 'drives', items: drives, rawQuery: 'drives next month', now: NOW });
    expect(r.spec.windows.drive).toEqual({ preset: 'next_month' });
    expect(ids(r)).toEqual(['d1']);
  });
});

describe('drive annual pay (P.1)', () => {
  const D = (over) => ({
    id: 'd', company: 'Co', role: 'Engineer', description: null, skillsRequired: ['General'], additionalInfo: null,
    type: 'on_campus', date: '2027-01-15', deadline: null, applied: false, applicationStatus: null, status: 'approved',
    jobType: 'full_time', salaryMin: null, salaryMax: null, ...over,
  });
  const drives = [
    D({ id: 'high', company: 'Alpha', salaryMin: 1200000, salaryMax: 1800000 }),
    D({ id: 'mid', company: 'Beta', salaryMin: 600000, salaryMax: 900000, jobType: 'contract' }),
    D({ id: 'low', company: 'Gamma', salaryMin: 300000, salaryMax: 400000, jobType: 'ppo' }),
    D({ id: 'nopay', company: 'Delta' }),
    D({ id: 'intern', company: 'Eps', salaryMin: 20000, salaryMax: 30000, jobType: 'internship' }),
  ];
  const runD = (rawQuery, extra = {}) => searchOpportunities({ page: 'drives', items: drives, rawQuery, now: NOW, ...extra });

  it('minimum annual pay: only drives whose band reaches it', () => {
    const r = runD('drives paying over 8 lpa');
    expect(r.spec.annualPayMin).toBe(800000);
    expect(ids(r)).toEqual(['high', 'mid']);
  });

  it('maximum annual pay', () => {
    const r = runD('drives under 5 lpa');
    expect(r.spec.annualPayMax).toBe(500000);
    expect(ids(r)).toEqual(['low']);
  });

  it('missing pay and unclear-unit internship drives are never matched and are reported separately', () => {
    const r = runD('drives paying over 2 lpa');
    expect(ids(r)).toEqual(['high', 'mid', 'low']);
    const byConstraint = Object.fromEntries(r.excludedForMissingData.map((e) => [e.constraint, e.count]));
    expect(byConstraint).toEqual({ annualPay: 1, annualPayUnit: 1 });
  });

  it('can include the no-pay drives on request, but still never matches the unclear-unit one unless asked', () => {
    const r = runD('drives paying over 2 lpa', { includeMissing: ['annualPay'] });
    expect(ids(r).sort()).toEqual(['high', 'low', 'mid', 'nopay']);
    const r2 = runD('drives paying over 2 lpa', { includeMissing: ['annualPay', 'annualPayUnit'] });
    expect(ids(r2)).toContain('intern');
    expect(ids(r2)).toContain('nopay');
  });

  it('a bare "k" amount is ambiguous and is reported, not applied', () => {
    const r = runD('drives paying over 15k');
    expect(r.spec.annualPayMin).toBeNull();
    expect(r.spec.notApplied.map((n) => n.reason)).toContain('pay_unit_ambiguous');
    expect(ids(r)).toHaveLength(5);
  });

  it('works through the AI intent too', () => {
    const { intent } = validateIntent({ annualPayMinInr: 1000000 }, { page: 'drives' });
    expect(ids(runD('high paying drives', { intent }))).toEqual(['high']);
  });
});