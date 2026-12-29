jest.mock('@/lib/db', () => ({ query: jest.fn() }));

const A = require('@/lib/skillInsights/analytics');
const C = require('@/lib/skillInsights/config');
const { parseSkillInsightsFilters } = require('@/lib/skillInsights/filters');
const { createSkillResolver, skillKeySet } = require('@/lib/skillInsights/skills');
const { BUILT_IN_SKILL_DICTIONARY: DICT, BUILT_IN_SKILL_ENTRIES, compileSkillDictionary } = require('@/lib/suggestSkillsFromResume');
const { ALUMNI_JOB_TYPES, CAMPUS_PROGRAM_JOB_TYPES } = require('@/lib/studentAlumni');
const { getApplyBlockReason } = require('@/lib/getApplyBlockReason');
const F = require('./fixtures');
const { createFakeDb } = require('./fakeDb');
const { defineDataScenarios } = require('./scenarios');

const resolve = createSkillResolver(DICT);
const range = A.windowFor(365, F.NOW);
const TYPES = ['drive', 'internship', 'short_project'];
let n = 0;
const unit = (skills, e = 0) => ({ employerId: `e${e}`, datedAt: F.NOW, skills });
const units = (count, employers = 2, skills = ['SQL']) => Array.from({ length: count }, (_, i) => unit(skills, i % employers));
const opp = (o = {}) => ({ id: `o${(n += 1)}`, type: 'internship', employerId: 'e1', linkedJobId: null, skills: ['SQL'], branches: null, batchYear: null, datedAt: F.NOW, ...o });
const opps = (count, employers = 2, o = {}) => Array.from({ length: count }, (_, i) => opp({ employerId: `e${i % employers}`, ...(typeof o === 'function' ? o(i) : o) }));
const stu = (skills = [], o = {}) => A.toStudent({ department: 'CS', graduation_year: 2027, eligibility_aux: { eligibilityGroupName: 'Computer Science' }, skills, ...o });
const people = (total, tagged, skills = ['Python'], o) => Array.from({ length: total }, (_, i) => stu(i < tagged ? skills : [], o));
const college = (opportunities, students, f = {}) =>
  A.buildCollegeAnalysis({ opportunities, students, filters: { days: 365, types: TYPES, department: null, batch: null, ...f }, range, resolve });

describe('data scenarios on the fake database', () => {
  defineDataScenarios(async (w) => createFakeDb(w).query);
});

describe('config and filters', () => {
  const parse = (qs, scope = 'campus') => parseSkillInsightsFilters(new URLSearchParams(qs), scope);

  test('type lists match studentAlumni', () => {
    expect(C.AUDIENCE_TYPES.alumni.available).toEqual(ALUMNI_JOB_TYPES);
    expect(C.AUDIENCE_TYPES.campus.available).toEqual(['drive', ...CAMPUS_PROGRAM_JOB_TYPES]);
  });
  test('defaults', () => {
    expect(parse('').filters).toEqual({ days: 365, types: TYPES, relevant: true });
    expect(parse('relevant=1', 'alumni').filters).toEqual({ days: 365, types: ['full_time', 'contract'] });
    expect(parse('', 'college').filters).toEqual({ days: 365, types: TYPES, department: null, batch: null });
  });
  test('accepted values', () => {
    expect(parse('days=90&types=hackathon,drive,drive&relevant=0&tenantId=x').filters).toEqual({ days: 90, types: ['drive', 'hackathon'], relevant: false });
    expect(parse('department=%20Civil%20%20Eng&batch=2027', 'college').filters).toMatchObject({ department: 'civil eng', batch: 2027 });
  });
  test.each([['days=30'], ['days='], ['days=090'], ['types='], ['types=ppo'], ['types=drive,'], ['relevant=yes']])('%s is invalid', (qs) => {
    expect(parse(qs).status).toBe(400);
  });
  test.each(['department=', `department=${'x'.repeat(151)}`, 'batch=27', 'batch=abcd'])('college %s is invalid', (qs) => {
    expect(parse(qs, 'college').status).toBe(400);
  });
  test('cross-audience types are forbidden', () => {
    expect(parse('types=drive,full_time')).toEqual({ ok: false, status: 403, forbidden: 'alumni' });
    expect(parse('types=drive', 'alumni')).toEqual({ ok: false, status: 403, forbidden: 'campus' });
    expect(parse('types=contract', 'college').status).toBe(403);
  });
});

describe('skills', () => {
  test.each(['', '  ', 'General', 'GENERAL ', 'NA', 'n/a', 'None', 'nil', 'any', '--', '...', '??', null, 42, 'x'.repeat(61)])('%p is ignored', (t) => {
    expect(resolve(t)).toBeNull();
  });
  test('aliases, distinct languages and unknown tags', () => {
    expect([...skillKeySet(['Excel', 'MS-Excel', 'microsoft excel'], resolve)]).toEqual(['skill:microsoft excel']);
    expect(skillKeySet(['C', 'C++', 'C#', '.NET'], resolve).size).toBe(4);
    expect(resolve('  System   design ')).toEqual({ key: 'text:system design', label: 'System design', known: false });
    expect(resolve('x'.repeat(60))).not.toBeNull();
    expect(resolve('General Ledger')).not.toBeNull();
    expect(skillKeySet(null, resolve).size).toBe(0);
  });
  test('admin dictionary aliases are honoured', () => {
    const r = createSkillResolver(compileSkillDictionary([...BUILT_IN_SKILL_ENTRIES, { name: 'Systems Design', aliases: ['System design'] }]));
    expect(r('system design').label).toBe('Systems Design');
  });
  test('unknown labels use the modal spelling from postings', () => {
    const list = units(10, 2).map((x, i) => ({ ...x, skills: [i < 3 ? 'widgetry' : i < 5 ? 'Widgetry' : 'SQL', ...(i === 9 ? ['beta tool'] : i === 8 ? ['Beta Tool', 'Beta Tool'] : [])] }));
    const { ranked } = A.computeDemand(list, resolve, range);
    expect(ranked.find((r) => r.key === 'text:widgetry')).toMatchObject({ name: 'widgetry', count: 5 });
    expect(ranked.find((r) => r.key === 'text:beta tool').name).toBe('Beta Tool');
  });
});

describe('demand thresholds (F6)', () => {
  const run = (u) => A.computeDemand(u, resolve, range);
  test.each([
    [9, 2, 'few_postings', false],
    [9, 1, 'few_postings', false],
    [10, 1, 'few_employers', false],
    [10, 2, null, true],
    [29, 2, null, true],
    [30, 2, null, false],
  ])('N=%i E=%i', (count, e, reason, limited) => {
    const r = run(units(count, e));
    expect(r.sample).toMatchObject({ counted: count, employers: e, insufficientReason: reason, limited });
    expect(r.ranked.length > 0).toBe(!reason);
  });
  test('an employer with only unusable postings does not count', () => {
    const r = run([...units(10, 1), unit(['General'], 7), unit([], 8)]);
    expect(r.sample).toMatchObject({ employers: 1, withoutSkills: 2, insufficientReason: 'few_employers' });
  });
  test('ordering and top 20', () => {
    const u = [...units(4, 1, ['Alpha tool']), ...units(4, 2, ['Zulu tool']), ...units(4, 2, ['Bravo tool'])];
    expect(run(u).ranked.map((r) => r.name)).toEqual(['Bravo tool', 'Zulu tool', 'Alpha tool']);
    const many = opps(10, 2, { skills: Array.from({ length: 25 }, (_, i) => `Tool ${i}`) });
    expect(college(many, []).skills).toHaveLength(20);
  });
});

describe('merging and scoping', () => {
  test('two drives join one posting; other employers do not', () => {
    const p = opp({ id: 'p', datedAt: 50 });
    const merged = A.mergeLinked([opp({ type: 'drive', linkedJobId: 'p', datedAt: 10, skills: ['Git'] }), p, opp({ type: 'drive', linkedJobId: 'p', datedAt: 60 }), opp({ type: 'drive', employerId: 'e9', linkedJobId: 'p' })]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ datedAt: 10, skills: ['SQL', 'Git', 'SQL'] });
  });
  test('rows outside the audience or duplicated are dropped', () => {
    const row = (id, job_type) => ({ id, job_type, employer_id: 'e', dated_at: new Date(F.NOW), eligible_branches: [], batch_year: '2027' });
    const out = A.toOpportunities({ postingRows: [row(1, 'internship'), row(1, 'internship'), row(2, 'full_time'), row(3, 'drive')], driveRows: [row(4)] }, 'campus', [...TYPES, 'full_time']);
    expect(out.map((o) => o.type)).toEqual(['internship', 'drive']);
    expect(out[0]).toMatchObject({ branches: null, batchYear: 2027, skills: [] });
    expect(A.toOpportunities({ postingRows: [row(2, 'full_time')], driveRows: [row(4)] }, 'alumni', ['full_time', 'drive'])).toHaveLength(1);
  });
});

describe('relevance', () => {
  test('agrees with getApplyBlockReason for branch and batch', () => {
    const students = [stu(), stu([], { eligibility_aux: {}, graduation_year: null }), stu([], { eligibility_aux: { eligibility_group_code: 'civil' }, graduation_year: 2028 })];
    for (const branches of [null, ['All'], ['Computer Science'], ['Civil'], ['Mechanical']]) {
      for (const batchYear of [null, 2027, 2028]) {
        for (const s of students) {
          const blocked = getApplyBlockReason({ eligibleBranches: branches, batchYear, status: 'published' }, { ...s, hasResume: true });
          expect(A.isRelevantTo(opp({ branches, batchYear }), s)).toBe(!blocked);
        }
      }
    }
  });
  const build = (opportunities, student, o = {}) =>
    A.buildStudentAnalysis({ opportunities, student, audience: 'campus', filters: { days: 365, types: TYPES, relevant: true }, range, resolve, ...o });
  const list = [...opps(10), ...opps(5, 2, { branches: ['Mechanical'] }), ...opps(4, 2, { batchYear: 2030 })];
  test('campus filter on and off', () => {
    expect(build(list, stu())).toMatchObject({ branchMatchingApplied: true, sample: { counted: 10, limited: true } });
    expect(build(list.slice(1), stu()).sample.insufficientReason).toBe('few_postings');
    expect(build(list, stu(), { filters: { relevant: false } }).sample.counted).toBe(19);
  });
  test('no group is reported and alumni are never filtered', () => {
    expect(build(list, stu([], { eligibility_aux: null }))).toMatchObject({ branchMatchingApplied: false, sample: { counted: 15 } });
    expect(build(list, stu(), { audience: 'alumni' })).toMatchObject({ branchMatchingApplied: null, sample: { counted: 19 } });
  });
  test('recorded status', () => {
    expect(build(list, stu(['sql'])).skills[0]).toEqual({ name: 'SQL', postings: 10, percent: 100, recorded: true });
    expect(build(list, stu(['Git'])).skills[0].recorded).toBe(false);
    expect(build(list, stu(['n/a']))).toMatchObject({ hasProfileSkills: false, skills: [{ recorded: null }] });
  });
});

describe('coverage and priorities (F6)', () => {
  test('S=9 withholds, S=10 shows', () => {
    const nine = college(opps(10), people(12, 9));
    expect(nine).toMatchObject({ coverageShown: false, priorities: { status: 'sparse_coverage', items: [] } });
    expect(nine.skills[0]).toMatchObject({ students: null, coveragePercent: null, priority: false });
    expect(college(opps(10), people(12, 10))).toMatchObject({ coverageShown: true, priorities: { status: 'shown' } });
  });
  test('priorities need S >= P/2', () => {
    expect(college(opps(10), people(200, 99))).toMatchObject({ coverageShown: true, priorities: { status: 'sparse_coverage' } });
    expect(college(opps(10), people(200, 100)).priorities.status).toBe('shown');
    expect(college(opps(10), people(20, 20, ['SQL'])).priorities).toEqual({ status: 'none_found', items: [] });
  });
  test('priority boundaries use exact values', () => {
    const p = (count, counted, holders = 0, s = 50, employers = 2) => A.isPriority({ count, employers, holders }, counted, s);
    expect(p(8, 40)).toBe(true);
    expect(p(10, 51)).toBe(false);
    expect(p(4, 10)).toBe(false);
    expect(p(5, 10)).toBe(true);
    expect(p(8, 40, 10)).toBe(false);
    expect(p(8, 40, 9)).toBe(true);
    expect(p(8, 40, 0, 50, 1)).toBe(false);
  });
  test('at most five priorities', () => {
    const r = college(opps(10, 2, { skills: ['SQL', 'Git', 'Java', 'Docker', 'C', 'C++'] }), people(10, 10));
    expect(r.priorities.items).toHaveLength(5);
    expect(r.skills.filter((s) => s.priority)).toHaveLength(5);
  });
  test('a filter with fewer than the minimum withholds coverage', () => {
    const s = [...people(20, 20), ...people(9, 9, ['SQL'], { department: 'Civil' })];
    expect(college(opps(10), s).coverageShown).toBe(true);
    const r = college(opps(10), s, { department: 'civil' });
    expect(r.coverageShown).toBe(false);
    expect(r.skills[0].students).toBeNull();
  });
  test('no matching students means no postings', () => {
    const r = college(opps(10), people(10, 10), { batch: 2031 });
    expect(r).toMatchObject({ state: 'insufficient_data', priorities: null, skills: [], students: { total: 0 } });
  });
  test('labels never come from student text', () => {
    const r = college(opps(10, 2, { skills: ['Widgetry'] }), people(10, 10, ['WIDGETRY', 'Private hobby']));
    expect(r.skills.map((s) => s.name)).toEqual(['Widgetry']);
  });
});

describe('scale (F7)', () => {
  test('5,000 units and 10,000 students compute promptly', () => {
    const rows = F.f7Rows();
    const timings = [];
    for (let i = 0; i < 3; i += 1) {
      const t = performance.now();
      const r = A.buildCollegeAnalysis({
        opportunities: A.toOpportunities(rows, 'campus', TYPES),
        students: rows.studentRows.map(A.toStudent),
        filters: { days: 365, types: TYPES, department: 'computer science', batch: null },
        range,
        resolve: createSkillResolver(DICT),
      });
      timings.push(performance.now() - t);
      expect(r.sample.counted).toBe(5000);
    }
    // Design target 300 ms; the assertion leaves room for a busy parallel Jest run.
    if (process.env.PH_TEST_VERBOSE) process.stdout.write(`F7 ms: ${timings.map(Math.round).join(', ')}\n`);
    expect(Math.min(...timings)).toBeLessThan(2000);
  });
});
