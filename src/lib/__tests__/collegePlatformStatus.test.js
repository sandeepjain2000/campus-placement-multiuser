import {
  collegeStatusFromRow,
  employerStatusFromRow,
  platformActivateAction,
  resolveCollegePlatformStatus,
  resolveEmployerPlatformStatus,
} from '@/lib/collegePlatformStatus';

const college = (over = {}) => ({
  tenantActive: false,
  hasCollegeAdmin: true,
  hasActiveCollegeAdmin: false,
  hasApprovedCollegeAdmin: false,
  hasPendingCollegeAdmin: false,
  hasUnverifiedCollegeAdmin: false,
  hasRejectedCollegeAdmin: false,
  ...over,
});

describe('resolveCollegePlatformStatus', () => {
  it('active when the college is on and an admin can sign in', () => {
    const s = resolveCollegePlatformStatus(college({ tenantActive: true, hasActiveCollegeAdmin: true, hasApprovedCollegeAdmin: true }));
    expect(s).toMatchObject({ active: true, platformStatus: 'active', activateAction: null });
  });

  it('new registration, email not verified: no Reactivate', () => {
    const s = resolveCollegePlatformStatus(college({ hasUnverifiedCollegeAdmin: true }));
    expect(s.platformStatus).toBe('awaiting_verification');
    expect(s.activateAction).toBeNull();
    expect(s.pendingAdminApproval).toBe(false);
  });

  it('email verified, never approved: Approve & activate', () => {
    const s = resolveCollegePlatformStatus(college({ hasPendingCollegeAdmin: true }));
    expect(s).toMatchObject({ platformStatus: 'pending_approval', pendingAdminApproval: true, activateAction: 'approve' });
  });

  it('approved before, now deactivated: Reactivate (not Pending approval)', () => {
    const s = resolveCollegePlatformStatus(college({ hasApprovedCollegeAdmin: true }));
    expect(s).toMatchObject({ platformStatus: 'inactive', pendingAdminApproval: false, activateAction: 'reactivate' });
  });

  it('college off while an admin is still on counts as deactivated', () => {
    const s = resolveCollegePlatformStatus(college({ hasActiveCollegeAdmin: true }));
    expect(s.platformStatus).toBe('inactive');
    expect(s.activateAction).toBe('reactivate');
  });

  it('rejected registration: no activate button', () => {
    const s = resolveCollegePlatformStatus(college({ hasRejectedCollegeAdmin: true }));
    expect(s).toMatchObject({ platformStatus: 'rejected', activateAction: null });
  });

  it('no college admin: no activate button', () => {
    const s = resolveCollegePlatformStatus(college({ hasCollegeAdmin: false }));
    expect(s).toMatchObject({ platformStatus: 'no_admin', activateAction: null });
  });

  it('college still flagged on but its only admin waits for approval: pending', () => {
    const s = resolveCollegePlatformStatus(college({ tenantActive: true, hasPendingCollegeAdmin: true }));
    expect(s.platformStatus).toBe('pending_approval');
  });

  it('an approved admin wins over a second, pending admin (college was deactivated)', () => {
    const s = resolveCollegePlatformStatus(college({ hasApprovedCollegeAdmin: true, hasPendingCollegeAdmin: true }));
    expect(s.platformStatus).toBe('inactive');
  });

  it('collegeStatusFromRow maps SQL flag columns', () => {
    const s = collegeStatusFromRow({
      is_active: false,
      has_college_admin: true,
      has_active_college_admin: false,
      has_approved_college_admin: false,
      has_pending_college_admin: false,
      has_unverified_college_admin: true,
      has_rejected_college_admin: false,
    });
    expect(s.platformStatus).toBe('awaiting_verification');
  });
});

describe('resolveEmployerPlatformStatus', () => {
  it('active', () => {
    expect(resolveEmployerPlatformStatus({ accountActive: true, approved: true, emailVerified: true }).platformStatus).toBe('active');
  });

  it('new registration, email not verified: no Reactivate', () => {
    const s = resolveEmployerPlatformStatus({ accountActive: false });
    expect(s).toMatchObject({ platformStatus: 'awaiting_verification', activateAction: null });
  });

  it('email verified, never approved: Approve & activate', () => {
    const s = resolveEmployerPlatformStatus({ accountActive: false, emailVerified: true });
    expect(s).toMatchObject({ platformStatus: 'pending_approval', pendingAdminApproval: true, activateAction: 'approve' });
  });

  it('approved before, now deactivated: Reactivate', () => {
    const s = resolveEmployerPlatformStatus({ accountActive: false, approved: true, emailVerified: true });
    expect(s).toMatchObject({ platformStatus: 'inactive', activateAction: 'reactivate' });
  });

  it('rejected: no activate button, even if it had been approved once', () => {
    expect(resolveEmployerPlatformStatus({ accountActive: false, rejected: true, emailVerified: true }).platformStatus).toBe('rejected');
    expect(resolveEmployerPlatformStatus({ accountActive: false, rejected: true, approved: true }).activateAction).toBeNull();
  });

  it('blocked and never approved keeps the old behaviour: Inactive, not pending', () => {
    const s = resolveEmployerPlatformStatus({ accountActive: false, emailVerified: true, blacklisted: true });
    expect(s.platformStatus).toBe('inactive');
    expect(s.pendingAdminApproval).toBe(false);
  });

  it('employerStatusFromRow maps DB columns', () => {
    const s = employerStatusFromRow({
      account_active: false,
      registration_approved_at: '2026-11-13T10:12:00Z',
      email_verified_at: '2026-11-13T10:11:00Z',
      registration_rejected_at: null,
      is_blacklisted: false,
    });
    expect(s.platformStatus).toBe('inactive');
  });
});

describe('platformActivateAction', () => {
  it.each([
    ['pending_approval', 'approve'],
    ['inactive', 'reactivate'],
    ['awaiting_verification', null],
    ['rejected', null],
    ['no_admin', null],
    ['active', null],
  ])('%s -> %s', (status, expected) => {
    expect(platformActivateAction(status)).toBe(expected);
  });
});
