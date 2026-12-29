/** Shared setup for the Skill Insights route tests. */
const F = require('./fixtures');

exports.GATE_OPEN = { canBrowseListings: true, profileComplete: true, hasResume: true, profileMissingLabels: [], browseGateTitle: null, browseGateMessage: null, placementLocked: false, canApply: true, applyBlockedReason: null };
exports.GATE_CLOSED = { canBrowseListings: false, profileComplete: false, hasResume: true, profileMissingLabels: ['Branch'], browseGateTitle: 'Complete your profile to browse opportunities', browseGateMessage: 'Please add your branch in Profile before you can browse projects, hackathons, and other campus listings.' };

exports.studentSession = (s, extra = {}) => ({ user: { id: s.user_id, role: 'student', tenantId: s.tenant_id, ...extra } });
exports.collegeSession = (tenantId, role = 'college_admin') => ({ user: { id: F.uuid(777777), role, tenantId } });

// Handlers under test behave like a local deployment, so the test-data notice is on.
process.env.NEXTAUTH_URL = 'http://localhost:3000';

exports.call = async (handler, qs = '') => {
  const res = await handler(new Request(`http://localhost:3000/api/test${qs ? `?${qs}` : ''}`));
  return { status: res.status, headers: res.headers, body: await res.json() };
};

exports.expectNoIdentifiers = (body) => {
  const text = JSON.stringify(body);
  expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/);
  expect(text).not.toMatch(/Fixture Employer|Fixture posting title|Fixture drive title/);
};
