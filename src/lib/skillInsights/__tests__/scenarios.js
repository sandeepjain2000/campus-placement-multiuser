/** Data-level checks shared by the fake database and the real SQL run. */
import { loadCollegeStudentRows, loadOpportunityRows, loadStudentProfileRow } from '@/lib/skillInsights/data';
import * as A from '@/lib/skillInsights/analytics';
import { createSkillResolver } from '@/lib/skillInsights/skills';
import { BUILT_IN_SKILL_DICTIONARY } from '@/lib/suggestSkillsFromResume';
import * as F from './fixtures';

const DEFAULTS = ['drive', 'internship', 'short_project'];
const resolve = createSkillResolver(BUILT_IN_SKILL_DICTIONARY);

function load(q, tenantId, { types = DEFAULTS, days = 365, postings = [tenantId] } = {}) {
  return loadOpportunityRows({ postingTenantIds: postings, driveTenantId: tenantId, types, range: A.windowFor(days, F.NOW) }, q);
}
const count = (r) => r.postingRows.length + r.driveRows.length;

async function college(q, tenantId, extra = {}) {
  const filters = { days: 365, types: DEFAULTS, department: null, batch: null, ...extra };
  const rows = await load(q, tenantId, filters);
  const students = (await loadCollegeStudentRows(tenantId, q)).rows.map(A.toStudent);
  return A.buildCollegeAnalysis({
    opportunities: A.toOpportunities(rows, 'campus', filters.types), students, filters,
    range: A.windowFor(filters.days, F.NOW), resolve,
  });
}

/** connect(world) returns a query function over that world. */
export function defineDataScenarios(connect) {
  let w;
  beforeEach(() => { w = F.createWorld(); });

  test('F1 matches the worked example', async () => {
    const a = F.addF1(w);
    const r = await college(await connect(w), a.tenantId);
    expect(r.sample).toMatchObject({ counted: 20, withoutSkills: 4, employers: 6, limited: true });
    expect(r.students).toMatchObject({ total: 200, withSkills: 120 });
    const by = Object.fromEntries(r.skills.map((s) => [s.name, s]));
    expect(by.SQL).toMatchObject({ postings: 8, percent: 40, employers: 5, students: 60, coveragePercent: 50, priority: false });
    expect(by['Power BI']).toMatchObject({ postings: 6, percent: 30, employers: 3, students: 12, coveragePercent: 10, priority: true });
    expect(by.Tally).toMatchObject({ postings: 5, percent: 25, employers: 1, students: 6, coveragePercent: 5, priority: false });
    expect(by.Docker).toMatchObject({ postings: 3, percent: 15, employers: 3, students: 0, coveragePercent: 0, priority: false });
    expect(by['Microsoft Excel'].postings).toBe(1);
    expect(r.priorities.items.map((p) => p.name)).toEqual(['Power BI']);
  });

  test('F2 applies thresholds after filters', async () => {
    const c = F.addF2(w);
    const q = await connect(w);
    const all = await college(q, c.tenantId);
    expect(all.sample).toMatchObject({ counted: 60, limited: false });
    expect(all.students).toMatchObject({ total: 240, withoutDepartment: 4, withoutBatch: 4, withoutEligibilityGroup: 4 });
    expect(all.filterOptions.departments.map((d) => d.label)).toEqual(['Commerce', 'Computer Science', 'Mechanical']);
    expect(all.filterOptions.batches).toEqual([2028, 2027]);

    const mech = await college(q, c.tenantId, { department: 'mechanical' });
    expect(mech.state).toBe('insufficient_data');
    expect(mech.sample).toMatchObject({ counted: 12, employers: 1, insufficientReason: 'few_employers' });
    expect(mech.students.total).toBe(50);

    const com = await college(q, c.tenantId, { department: 'commerce' });
    expect(com).toMatchObject({ state: 'ready', coverageShown: false });
    expect(com.students).toMatchObject({ total: 26, withSkills: 6 });

    const cs = await college(q, c.tenantId, { department: 'computer science', batch: 2027 });
    expect(cs.sample.counted).toBe(18);
    expect(cs.students.total).toBe(100);

    const recent = await college(q, c.tenantId, { department: 'commerce', days: 90 });
    expect(recent.sample.counted).toBe(0);
    expect((await college(q, c.tenantId, { types: ['drive'] })).sample.counted).toBe(20);
    expect((await college(q, c.tenantId, { types: [...DEFAULTS, 'hackathon'] })).sample.counted).toBe(63);
  });

  test('F3 and F4 add nothing to another college', async () => {
    const a = F.addF1(w);
    const before = await college(await connect(w), a.tenantId);
    const b = F.addF3(w);
    F.addF4(w, a, b.tenantId);
    F.addF5(w, a);
    const q = await connect(w);
    expect(await college(q, a.tenantId)).toEqual(before);
    const elsewhere = await college(q, b.tenantId);
    expect(elsewhere.filterOptions.departments.map((d) => d.label)).toEqual([F.B_ONLY_DEPARTMENT]);
    expect(elsewhere.sample.counted).toBe(14);
  });

  test('multi-tenant visibility counts once and drives use one tenant', async () => {
    const a = w.college(2);
    const b = w.college(2);
    w.post(a.tenantId, a.employers[0], ['SQL']);
    w.job_posting_visibility.push({ job_id: w.job_postings[0].id, tenant_id: b.tenantId, college_status: 'approved' });
    w.drive(b.tenantId, b.employers[0], ['SQL']);
    const s = w.student(a.tenantId, ['SQL', 'Git'], { member: b.tenantId });
    const q = await connect(w);
    const rows = await load(q, a.tenantId, { postings: [a.tenantId, b.tenantId] });
    expect(rows.postingRows).toHaveLength(1);
    expect(rows.driveRows).toHaveLength(0);
    const p = await loadStudentProfileRow(s.user_id, q);
    expect(p).toMatchObject({ id: s.id, is_alumni: false, graduation_year: 2027 });
    expect([...p.skills].sort()).toEqual(['Git', 'SQL']);
    expect(A.toStudent(p)).toMatchObject({ eligibilityGroupCode: 'computer_science', eligibilityGroupName: 'Computer Science' });
  });

  test('counted statuses and date fallbacks', async () => {
    const a = w.college(2);
    const e = a.employers[0];
    w.post(a.tenantId, e, ['SQL'], { status: 'closed' });
    w.post(a.tenantId, e, ['SQL'], { publishedAt: null });
    w.post(a.tenantId, e, ['SQL'], { publishedAt: null, createdAt: F.daysAgo(500) });
    for (const status of ['approved', 'scheduled', 'in_progress', 'completed']) w.drive(a.tenantId, e, null, { status });
    w.drive(a.tenantId, e, ['SQL'], { approvedAt: null });
    w.drive(a.tenantId, e, ['SQL'], { createdAt: F.daysAgo(500) });
    w.drive(a.tenantId, e, ['SQL'], { approvedAt: F.daysAgo(500) });
    expect(count(await load(await connect(w), a.tenantId))).toBe(8);
  });

  test('window boundaries are inclusive', async () => {
    const a = w.college(1);
    const start = A.windowFor(90, F.NOW).from.getTime();
    expect(new Date(start).toISOString()).toBe('2026-09-30T04:30:00.000Z');
    for (const t of [start, start - 1, F.NOW, F.NOW + 1]) {
      const at = new Date(t).toISOString();
      w.post(a.tenantId, a.employers[0], ['SQL'], { at });
      w.drive(a.tenantId, a.employers[0], ['SQL'], { at });
    }
    const rows = await load(await connect(w), a.tenantId, { days: 90 });
    expect(rows.postingRows).toHaveLength(2);
    expect(rows.driveRows).toHaveLength(2);
    expect(Math.min(...rows.driveRows.map((r) => new Date(r.dated_at).getTime()))).toBe(start);
  });

  test('legacy links merge only inside the result', async () => {
    const a = w.college(1);
    const b = w.college(1);
    const e = a.employers[0];
    const j = w.post(a.tenantId, e, ['SQL'], { age: 50 });
    w.drive(a.tenantId, e, ['Git'], { jobId: j.id, age: 10 });
    const outside = w.post(b.tenantId, e, ['Docker']);
    w.drive(a.tenantId, e, ['Java'], { jobId: outside.id });
    const q = await connect(w);
    const units = async (o) => A.mergeLinked(A.toOpportunities(await load(q, a.tenantId, o), 'campus', o?.types || DEFAULTS));
    const both = await units();
    expect(both).toHaveLength(2);
    expect(both[0].skills).toEqual(['SQL', 'Git']);
    expect(both[0].datedAt).toBe(Date.parse(F.daysAgo(50)));
    expect(both[1].skills).toEqual(['Java']);
    expect((await units({ types: ['drive'] })).map((u) => u.skills[0]).sort()).toEqual(['Git', 'Java']);
  });

  test('revoking a tie-up or approval removes demand', async () => {
    const a = F.addF1(w);
    w.employer_approvals.find((x) => x.employer_id === a.employers[0]).status = 'revoked';
    for (const v of w.job_posting_visibility) if (v.job_id === a.postings[9].id) v.college_status = 'rejected';
    expect(count(await load(await connect(w), a.tenantId))).toBe(16);
  });
}
