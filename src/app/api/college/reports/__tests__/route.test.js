/** Pins the existing Reports contract, which Skill demand sits beside. */
const mockSession = jest.fn();
const mockQuery = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const { GET } = require('../route');

beforeEach(() => mockQuery.mockReset().mockResolvedValue({ rows: [] }));

test.each([null, 'student', 'placement_committee', 'employer', 'super_admin'])('%s is refused', async (role) => {
  mockSession.mockResolvedValue(role ? { user: { role, tenantId: 't1' } } : null);
  expect((await GET()).status).toBe(401);
});

test('missing tenant is 400', async () => {
  mockSession.mockResolvedValue({ user: { role: 'college_admin' } });
  expect((await GET()).status).toBe(400);
});

test('response shape and tenant scoping', async () => {
  mockSession.mockResolvedValue({ user: { role: 'college_admin', tenantId: 't1' } });
  mockQuery.mockResolvedValueOnce({ rows: [{ total_students: 4, placed_students: 1 }] });
  const body = await (await GET()).json();
  expect(Object.keys(body).sort()).toEqual(['avgCTC', 'deptPlacement', 'highestCTC', 'placementPercentage', 'salaryDist', 'studentCompanyEvents', 'summary', 'topRecruiters', 'totalPlaced', 'totalStudents', 'yoy']);
  expect(body).toMatchObject({ totalStudents: 4, placementPercentage: 25, yoy: [] });
  expect(mockQuery).toHaveBeenCalledTimes(6);
  for (const [sql, values] of mockQuery.mock.calls) {
    expect(values).toEqual(['t1']);
    expect(sql).not.toMatch(/student_skills/);
  }
});
