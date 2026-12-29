jest.mock('@/lib/db', () => ({ query: jest.fn() }));
const D = require('@/lib/skillInsights/display');
const R = require('@/lib/skillInsights/response');
const { parseSkillInsightsFilters } = require('@/lib/skillInsights/filters');

const saved = {};
beforeEach(() => {
  for (const k of ['NEXTAUTH_URL', 'NEXT_PUBLIC_APP_URL', 'VERCEL_URL']) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});
afterEach(() => {
  for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
});

test('the sample-data notice stays off until it is turned back on', () => {
  expect(R.SHOW_TEST_DATA_NOTICE).toBe(false);
  const prod = { NODE_ENV: 'production' };
  expect(R.showTestDataNotice({ NODE_ENV: 'development' })).toBe(false);
  expect(R.showTestDataNotice(prod)).toBe(false);
  process.env.NEXTAUTH_URL = 'https://app.example.test';
  expect(R.showTestDataNotice(prod)).toBe(false);
  expect(R.showTestDataNotice({ ...prod, VERCEL: '1' })).toBe(false);
  expect(R.showTestDataNotice({ ...prod, NEXT_PUBLIC_VERCEL: '1' })).toBe(false);
  for (const origin of ['http://localhost:3000', 'http://127.0.0.1:3000']) {
    process.env.NEXTAUTH_URL = origin;
    expect(R.showTestDataNotice(prod)).toBe(false);
  }
});

test('share formatting', () => {
  expect(D.formatShare(1, 8)).toBe('13%');
  expect(D.formatShare(1, 500)).toBe('<1%');
  expect(D.formatShare(499, 500)).toBe('>99%');
  expect(D.formatShare(0, 10)).toBe('0%');
  expect(D.formatShare(10, 10)).toBe('100%');
  expect(D.plural(1, 'employer')).toBe('1 employer');
});

test.each(['campus', 'alumni', 'college'])('%s defaults round-trip through the server parser', (scope) => {
  expect(D.filtersToQuery(D.defaultFilters(scope), scope)).toBe('');
  expect(parseSkillInsightsFilters(new URLSearchParams(''), scope).filters).toEqual(D.defaultFilters(scope));
  const f = { ...D.defaultFilters(scope), days: 90, types: [D.defaultFilters(scope).types[1]] };
  if (scope === 'campus') f.relevant = false;
  if (scope === 'college') Object.assign(f, { department: 'r&d', batch: 2027 });
  expect(parseSkillInsightsFilters(new URLSearchParams(D.filtersToQuery(f, scope)), scope).filters).toEqual(f);
});

test.each(['=SUM(A1)', '+1', '-2', '@x', '  =1', '\tx', '\rx'])('neutralises %j', (v) => {
  expect(D.safeCsvCell(v)).toBe(`'${v}`);
});

const body = (o = {}) => ({
  state: 'ready', testDataNotice: false, coverageShown: true,
  filters: { days: 180, types: ['drive', 'internship'], department: '=cs', batch: 2027 },
  filterOptions: { departments: [{ value: '=cs', label: '=CS' }] },
  sample: { counted: 20 }, students: { withSkills: 120 },
  priorities: { status: 'shown', items: [] },
  skills: [{ name: 'C++', postings: 6, employers: 3, students: 12, priority: true }],
  ...o,
});

test('CSV rows', () => {
  expect(D.collegeCsv(null).rows).toEqual([]);
  const { headers, rows } = D.collegeCsv(body());
  expect(headers).toHaveLength(13);
  expect(rows).toEqual([['C++', '6', '20', '30', '3', '12', '120', '10', 'Yes', '180', 'Placement drives, Internships', "'=CS", '2027']]);
  const t = D.collegeCsv(body({ testDataNotice: true }));
  expect(t.headers[13]).toBe('Data_note');
  expect(t.rows[0][13]).toMatch(/Test environment/);
  expect(D.collegeCsv(body({ coverageShown: false })).rows[0].slice(5, 9)).toEqual(['', '', '', '']);
});
