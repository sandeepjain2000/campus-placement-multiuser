/** Own-switch API: session user only, students only, never another user's row (AC-18). */
const mockSession = jest.fn();
const mockGet = jest.fn();
const mockSet = jest.fn();

jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/jobAlerts/preferences', () => ({
  getUserPreferenceState: (...a) => mockGet(...a),
  setUserEmailPreference: (...a) => mockSet(...a),
}));

const { GET, PATCH } = require('../route');
const req = (body) => ({ json: async () => body });

describe('/api/student/alert-preferences', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue({ pilotEligible: true, emailEnabled: false, maskedAddress: 'q***@gmail.com', communicationDiffers: false });
  });

  test.each(['employer', 'college_admin', 'placement_committee', 'super_admin', undefined])('%s gets 401', async (role) => {
    mockSession.mockResolvedValue(role ? { user: { id: 'u1', role } } : null);
    expect((await GET()).status).toBe(401);
    expect((await PATCH(req({ emailEnabled: true }))).status).toBe(401);
    expect(mockSet).not.toHaveBeenCalled();
  });

  test('a student reads their own state', async () => {
    mockSession.mockResolvedValue({ user: { id: 'stud1', role: 'student' } });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(mockGet).toHaveBeenCalledWith('stud1');
  });

  test('the user id comes from the session, never from the request body', async () => {
    mockSession.mockResolvedValue({ user: { id: 'stud1', role: 'student' } });
    mockSet.mockResolvedValue({ ok: true, emailEnabled: true });
    await PATCH(req({ emailEnabled: true, userId: 'someone-else', user_id: 'someone-else' }));
    expect(mockSet).toHaveBeenCalledWith('stud1', true);
  });

  test('a user outside the pilot is refused with the logic status', async () => {
    mockSession.mockResolvedValue({ user: { id: 'stud2', role: 'student' } });
    mockSet.mockResolvedValue({ ok: false, status: 403, error: 'Email alerts are not available for this account.' });
    const res = await PATCH(req({ emailEnabled: true }));
    expect(res.status).toBe(403);
  });

  test('a malformed body is a 400', async () => {
    mockSession.mockResolvedValue({ user: { id: 'stud1', role: 'student' } });
    expect((await PATCH({ json: async () => { throw new Error('x'); } })).status).toBe(400);
    expect(mockSet).not.toHaveBeenCalled();
  });
});
