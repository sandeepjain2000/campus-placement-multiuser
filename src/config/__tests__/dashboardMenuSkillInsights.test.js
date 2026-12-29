const { getDashboardMenu } = require('../dashboardMenu');
const { DEV_SCREEN_BY_PATH } = require('../devScreenIds');

const PATH = '/dashboard/student/skill-insights';
const hrefs = (menu) => menu.sections.flatMap((s) => s.items.map((i) => i.href));

test.each([false, true])('Skill Insights leads Career Services once (alumni=%s)', (isAlumni) => {
  const menu = getDashboardMenu('student', { role: 'student', isAlumni });
  expect(menu.sections.find((s) => s.id === 'student-career-services').items[0]).toMatchObject({ label: 'Skill Insights', href: PATH });
  expect(hrefs(menu).filter((h) => h === PATH)).toHaveLength(1);
});

test.each(['employer', 'college_admin', 'placement_committee', 'super_admin'])('absent for %s', (role) => {
  expect(hrefs(getDashboardMenu(role, { role }))).not.toContain(PATH);
});

test('the screen id was appended', () => {
  const paths = Object.keys(DEV_SCREEN_BY_PATH);
  expect(paths.indexOf(PATH)).toBe(paths.indexOf('/dashboard/student/tracker') + 1);
});

const DEMAND = '/dashboard/college/skill-demand';

test('Skill Demand sits between Reports and Audit Reports under Insights', () => {
  const menu = getDashboardMenu('college_admin', { role: 'college_admin' });
  const items = menu.sections.find((s) => s.id === 'college-insights').items;
  expect(items.map((i) => [i.label, i.href])).toEqual([
    ['Reports', '/dashboard/college/reports'],
    ['Skill Demand', DEMAND],
    ['Audit Reports', '/dashboard/college/audit-reports'],
  ]);
  expect(hrefs(menu).filter((h) => h === DEMAND)).toHaveLength(1);
});

test.each(['student', 'employer', 'placement_committee', 'super_admin'])('Skill Demand absent for %s', (role) => {
  expect(hrefs(getDashboardMenu(role, { role }))).not.toContain(DEMAND);
});

test('the Skill Demand screen id was appended', () => {
  const paths = Object.keys(DEV_SCREEN_BY_PATH);
  expect(paths.indexOf(DEMAND)).toBe(paths.indexOf(PATH) + 1);
});
