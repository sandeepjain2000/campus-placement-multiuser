/** @jest-environment node */
const mockGetServerSession = jest.fn();
jest.mock('next-auth', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
const mockEmployerId = jest.fn(async () => 'emp-1');
const mockAccess = jest.fn(async () => true);
jest.mock('@/lib/employerApplicationAccess', () => ({
  getEmployerProfileId: (...a) => mockEmployerId(...a),
  canEmployerAccessStudent: (...a) => mockAccess(...a),
}));
jest.mock('@/lib/employerApplicationResume', () => ({
  resolveEmployerApplicationResume: async () => null,
  buildEmployerResumeApiUrl: () => '',
  buildEmployerResumeDownloadUrl: () => '',
}));

const STUDENT = '11111111-1111-4111-8111-111111111111';
const mockQuery = jest.fn(async (sql) => {
  const s = String(sql);
  if (/FROM student_profiles sp/.test(s)) {
    return {
      rows: [{
        id: STUDENT,
        user_id: '22222222-2222-4222-8222-222222222222',
        first_name: 'Meera',
        last_name: 'Iyer',
        account_email: 'meera@example.edu',
        communication_email: 'meera@example.edu',
        user_phone: null,
        avatar_url: null,
        college_name: 'Westbridge',
        short_code: 'WB',
        roll_number: '21',
        enrollment_number: '',
        is_verified: true,
        verified_at: null,
        date_of_birth: null,
        category: '',
        placement_status: 'unplaced',
        affiliated_institution_name: '',
        resume_url: null,
        aux_profile: {},
        willing_to_relocate: true,
        willing_to_travel: true,
        preferred_locations: ['Pune'],
        preferred_job_titles: ['Software Engineer'],
        preferred_work_modes: ['hybrid'],
        preferred_job_types: ['internship', 'full_time'],
        expected_salary_min: 600000,
        expected_salary_max: 900000,
      }],
    };
  }
  return { rows: [] };
});
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));

const { GET } = require('../route');

test('employer student-profile JSON omits travel and keeps relocation', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'e1', role: 'employer' } });
  mockAccess.mockResolvedValue(true);
  const res = await GET({ url: `http://localhost/api/employer/applications/student-profile?studentId=${STUDENT}` });
  expect(res.status).toBe(200);
  const json = await res.json();
  expect(json.student.profile).not.toHaveProperty('willingToTravel');
  expect(json.student.profile.willingToRelocate).toBe(true);
  expect(json.student.profile.preferredJobTypes).toEqual(['full_time', 'internship']);
  expect(JSON.stringify(json)).not.toMatch(/willingToTravel|willing_to_travel/);
});

test('employer without access is refused', async () => {
  mockGetServerSession.mockResolvedValue({ user: { id: 'e1', role: 'employer' } });
  mockAccess.mockResolvedValue(false);
  const res = await GET({ url: `http://localhost/api/employer/applications/student-profile?studentId=${STUDENT}` });
  expect(res.status).toBe(403);
});
