/**
 * Route-level checks: who may call the Super Admin job-alert API, and that every change is audited (AC-25).
 * The logic itself is covered against a real database in src/lib/jobAlerts/__tests__/adminControl.pg.test.js.
 */
const mockSession = jest.fn();
const mockApply = jest.fn();
const mockOverview = jest.fn();
const mockAudit = jest.fn();

jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/jobAlerts/adminControl', () => ({
  applyAction: (...a) => mockApply(...a),
  getOverview: (...a) => mockOverview(...a),
}));
jest.mock('@/lib/auditLog', () => ({
  auditNewValues: (summary, extra) => ({ ...(extra || {}), summary }),
  getRequestClientIp: () => '203.0.113.9',
  writeAuditLog: (...a) => mockAudit(...a),
}));

const { GET, PATCH } = require('../route');

const req = (body) => ({ json: async () => body });

describe('/api/admin/job-alerts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOverview.mockResolvedValue({ campuses: [], pilot: [] });
  });

  test.each(['student', 'college_admin', 'placement_committee', 'employer', undefined])('AC-25: %s cannot read or change anything', async (role) => {
    mockSession.mockResolvedValue(role ? { user: { id: 'u1', role } } : null);
    expect((await GET()).status).toBe(401);
    expect((await PATCH(req({ action: 'set_mode', tenantId: 't', mode: 'in_app' }))).status).toBe(401);
    expect(mockApply).not.toHaveBeenCalled();
    expect(mockAudit).not.toHaveBeenCalled();
  });

  test('a Super Admin can read the overview', async () => {
    mockSession.mockResolvedValue({ user: { id: 'sa1', role: 'super_admin' } });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(mockOverview).toHaveBeenCalled();
  });

  test('a successful change is audited with the actor, the action and the campus, and returns the new overview', async () => {
    mockSession.mockResolvedValue({ user: { id: 'sa1', role: 'super_admin' } });
    mockApply.mockResolvedValue({ ok: true, audit: { action: 'JOB_ALERT_MODE', entityId: 'ten1', tenantId: 'ten1', summary: 'Job alerts for this campus: off to in_app', extra: { mode: 'in_app' } } });
    const res = await PATCH(req({ action: 'set_mode', tenantId: 'ten1', mode: 'in_app' }));
    expect(res.status).toBe(200);
    expect(mockApply).toHaveBeenCalledWith({ action: 'set_mode', tenantId: 'ten1', mode: 'in_app' }, expect.objectContaining({ id: 'sa1' }));
    expect(mockAudit).toHaveBeenCalledTimes(1);
    expect(mockAudit.mock.calls[0][0]).toMatchObject({
      userId: 'sa1', tenantId: 'ten1', action: 'JOB_ALERT_MODE', entityType: 'job_alerts', entityId: 'ten1', ipAddress: '203.0.113.9',
    });
  });

  test('the audit entry never contains an email address', async () => {
    mockSession.mockResolvedValue({ user: { id: 'sa1', role: 'super_admin' } });
    mockApply.mockResolvedValue({ ok: true, audit: { action: 'JOB_ALERT_PILOT_ADD', entityId: 'user1', summary: 'Confirmed a pilot recipient for job alert email' } });
    await PATCH(req({ action: 'confirm_pilot', email: 'qa.alias@gmail.com' }));
    expect(JSON.stringify(mockAudit.mock.calls[0][0])).not.toContain('qa.alias@gmail.com');
  });

  test('a refused change is returned with its status and is not audited', async () => {
    mockSession.mockResolvedValue({ user: { id: 'sa1', role: 'super_admin' } });
    mockApply.mockResolvedValue({ ok: false, status: 409, error: 'The email capacity tables (migration 133) must be installed first.' });
    const res = await PATCH(req({ action: 'set_email_switch', enabled: true }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/migration 133/);
    expect(mockAudit).not.toHaveBeenCalled();
  });

  test('malformed bodies are rejected without calling the logic', async () => {
    mockSession.mockResolvedValue({ user: { id: 'sa1', role: 'super_admin' } });
    const bad = { json: async () => { throw new Error('bad json'); } };
    expect((await PATCH(bad)).status).toBe(400);
    expect(mockApply).not.toHaveBeenCalled();
  });

  test('an unexpected error is a 500 with a generic message', async () => {
    mockSession.mockResolvedValue({ user: { id: 'sa1', role: 'super_admin' } });
    mockApply.mockRejectedValue(new Error('db exploded: secret detail'));
    const res = await PATCH(req({ action: 'set_mode' }));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('secret detail');
  });
});
