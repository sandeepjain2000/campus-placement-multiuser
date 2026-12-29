/**
 * Keeps qa/fixtures/skill-insights in step with what the real handlers return for synthetic data.
 * Regenerate with PH_WRITE_SKILL_FIXTURES=1.
 */
const mockSession = jest.fn();
const mockGate = jest.fn();
let mockDb;
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: (...a) => mockDb.query(...a) }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/studentBrowseGate', () => ({ getStudentBrowseGate: (...a) => mockGate(...a) }));

const fs = require('fs');
const path = require('path');
const F = require('./fixtures');
const H = require('./routeHarness');
const { createFakeDb } = require('./fakeDb');
const student = require('@/app/api/student/skill-insights/route').GET;
const college = require('@/app/api/college/reports/skills/route').GET;

const DIR = path.resolve(__dirname, '../../../../qa/fixtures/skill-insights');

/** A broader synthetic campus so screenshots show a realistic spread. */
function campus(w) {
  const c = w.college(9, 9400);
  const plan = [
    [['Python', 22], ['SQL', 19], ['Communication', 16], ['Power BI', 13], ['JavaScript', 11], ['React', 8], ['Microsoft Excel', 8], ['Git', 9], ['System design', 4]],
    40,
  ];
  const skills = Array.from({ length: plan[1] }, () => []);
  plan[0].forEach(([s, k], j) => { for (let i = 0; i < k; i += 1) skills[(i * 7 + j * 3) % 40].push(s); });
  skills.forEach((list, i) => {
    if (!list.length) list.push('Microsoft Excel');
    const o = { age: 10 + i * 7 };
    const e = c.employers[i % 9];
    if (i % 4 === 0) w.drive(c.tenantId, e, list, o);
    else w.post(c.tenantId, e, list, { ...o, type: i % 10 === 3 ? 'short_project' : 'internship' });
  });
  for (let i = 0; i < 5; i += 1) w.post(c.tenantId, c.employers[i], ['General']);
  const held = [['Python', 70], ['SQL', 48], ['Communication', 55], ['Power BI', 9], ['JavaScript', 40], ['React', 25], ['Microsoft Excel', 60], ['Git', 15], ['System design', 3]];
  const people = Array.from({ length: 150 }, (_, i) => (i < 110 ? ['Teamwork'] : []));
  held.forEach(([s, k]) => { for (let i = 0; i < k; i += 1) people[i].push(s); });
  const students = people.map((p, i) => w.student(c.tenantId, p, { batch: i % 3 ? 2027 : 2028 }));
  for (let i = 0; i < 14; i += 1) w.student(c.tenantId, i < 6 ? ['AutoCAD'] : [], { department: 'Mechanical', group: null, batch: 2027 });
  for (let i = 0; i < 3; i += 1) w.student(c.tenantId, [], { department: '', group: null, batch: null });
  w.post(c.tenantId, c.employers[0], ['AutoCAD'], { branches: ['Mechanical'], batch: 2028 });
  return { ...c, students };
}

async function generate() {
  const w = F.createWorld();
  mockDb = createFakeDb(w);
  const main = campus(w);
  const f1 = F.addF1(w);
  const sparse = F.addF1(w, { tagged: 80 });
  const alum = F.addF5(w, f1);
  const plain = w.student(f1.tenantId, [], { group: null });
  const out = {};
  const take = async (name, handler, session, qs = '', gate = H.GATE_OPEN) => {
    mockSession.mockResolvedValue(session);
    mockGate.mockResolvedValue(gate);
    const r = await H.call(handler, qs);
    expect(r.status).toBe(200);
    out[name] = r.body;
  };
  const s = H.studentSession(main.students[30]);
  const col = H.collegeSession(main.tenantId);
  await take('student-ready', student, s);
  await take('student-90-days', student, s, 'days=90');
  await take('student-insufficient', student, s, 'types=short_project');
  await take('student-no-profile-skills', student, H.studentSession(plain));
  await take('student-alumni', student, H.studentSession(alum));
  await take('student-gated', student, s, '', H.GATE_CLOSED);
  await take('college-ready', college, col);
  await take('college-withheld', college, col, 'department=mechanical');
  await take('college-insufficient', college, col, 'types=short_project');
  await take('college-sparse', college, H.collegeSession(sparse.tenantId));
  return out;
}

test('browser fixtures equal live handler output', async () => {
  const spy = jest.spyOn(Date, 'now').mockReturnValue(F.NOW);
  const out = await generate();
  spy.mockRestore();
  expect(out['college-ready'].priorities.items.length).toBeGreaterThan(0);
  expect(out['college-withheld']).toMatchObject({ state: 'ready', coverageShown: false });
  expect(out['college-sparse'].priorities.status).toBe('sparse_coverage');
  expect(out['student-insufficient'].state).toBe('insufficient_data');
  expect(out['student-90-days'].state).toBe('ready');
  for (const [name, body] of Object.entries(out)) {
    const file = path.join(DIR, `${name}.json`);
    if (process.env.PH_WRITE_SKILL_FIXTURES === '1') {
      fs.mkdirSync(DIR, { recursive: true });
      fs.writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
    }
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(JSON.parse(JSON.stringify(body)));
  }
});
