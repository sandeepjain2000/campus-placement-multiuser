/**
 * "On platform" status for colleges and employers (Super Admin screens).
 *
 * `registration_approved_at` (migration 119) records that an account was approved once, so a
 * deactivated account is told apart from a new registration that was never approved.
 *
 * Statuses:
 *   active                — can sign in
 *   pending_approval      — email verified, waiting for Super Admin  → "Approve & activate"
 *   awaiting_verification — registered, email not verified yet        → no activate button
 *   rejected              — registration rejected                     → no activate button
 *   inactive              — approved before, now deactivated           → "Reactivate"
 *   no_admin              — college with no college admin account      → no activate button
 */

/**
 * @param {{
 *   tenantActive: boolean,
 *   hasCollegeAdmin?: boolean,
 *   hasActiveCollegeAdmin: boolean,
 *   hasApprovedCollegeAdmin?: boolean,
 *   hasPendingCollegeAdmin?: boolean,
 *   hasUnverifiedCollegeAdmin?: boolean,
 *   hasRejectedCollegeAdmin?: boolean,
 * }} p
 */
export function resolveCollegePlatformStatus({
  tenantActive,
  hasCollegeAdmin = true,
  hasActiveCollegeAdmin,
  hasApprovedCollegeAdmin = false,
  hasPendingCollegeAdmin = false,
  hasUnverifiedCollegeAdmin = false,
  hasRejectedCollegeAdmin = false,
}) {
  const tenantOn = Boolean(tenantActive);
  const activeAdmin = Boolean(hasActiveCollegeAdmin);

  let platformStatus;
  if (tenantOn && activeAdmin) platformStatus = 'active';
  // Approved before (or an admin is still on while the college is off) → Super Admin deactivated it.
  else if (hasApprovedCollegeAdmin || activeAdmin) platformStatus = 'inactive';
  else if (hasPendingCollegeAdmin) platformStatus = 'pending_approval';
  else if (hasUnverifiedCollegeAdmin) platformStatus = 'awaiting_verification';
  else if (hasRejectedCollegeAdmin) platformStatus = 'rejected';
  else if (!hasCollegeAdmin) platformStatus = 'no_admin';
  else platformStatus = 'inactive';

  return withActions(platformStatus);
}

/**
 * @param {{
 *   accountActive: boolean,
 *   approved?: boolean,
 *   emailVerified?: boolean,
 *   rejected?: boolean,
 *   blacklisted?: boolean,
 * }} p
 */
export function resolveEmployerPlatformStatus({
  accountActive,
  approved = false,
  emailVerified = false,
  rejected = false,
  blacklisted = false,
}) {
  let platformStatus;
  if (accountActive) platformStatus = 'active';
  else if (rejected) platformStatus = 'rejected';
  else if (approved) platformStatus = 'inactive';
  else if (!emailVerified) platformStatus = 'awaiting_verification';
  // Blocked and never approved: keep the old behaviour (Inactive, not a pending approval).
  else if (blacklisted) platformStatus = 'inactive';
  else platformStatus = 'pending_approval';

  return withActions(platformStatus);
}

function withActions(platformStatus) {
  return {
    active: platformStatus === 'active',
    platformStatus,
    pendingAdminApproval: platformStatus === 'pending_approval',
    /** Which activate button (if any) the Super Admin screens may show. */
    activateAction:
      platformStatus === 'pending_approval'
        ? 'approve'
        : platformStatus === 'inactive'
          ? 'reactivate'
          : null,
  };
}

/**
 * SELECT-list fragment with the college-admin flags `resolveCollegePlatformStatus` needs.
 * Use where the tenants table is aliased `t`. Needs migration 119 (`registration_approved_at`).
 */
export const COLLEGE_ADMIN_STATUS_FLAGS_SQL = `
        EXISTS (
          SELECT 1 FROM users u
          WHERE u.tenant_id = t.id AND u.role = 'college_admin'
        ) AS has_college_admin,
        EXISTS (
          SELECT 1 FROM users u
          WHERE u.tenant_id = t.id AND u.role = 'college_admin' AND u.is_active = true
        ) AS has_active_college_admin,
        EXISTS (
          SELECT 1 FROM users u
          WHERE u.tenant_id = t.id AND u.role = 'college_admin'
            AND u.registration_approved_at IS NOT NULL
            AND u.registration_rejected_at IS NULL
        ) AS has_approved_college_admin,
        EXISTS (
          SELECT 1 FROM users u
          WHERE u.tenant_id = t.id AND u.role = 'college_admin'
            AND u.is_active = false
            AND u.registration_approved_at IS NULL
            AND u.email_verified_at IS NOT NULL
            AND u.registration_rejected_at IS NULL
        ) AS has_pending_college_admin,
        EXISTS (
          SELECT 1 FROM users u
          WHERE u.tenant_id = t.id AND u.role = 'college_admin'
            AND u.is_active = false
            AND u.registration_approved_at IS NULL
            AND u.email_verified_at IS NULL
            AND u.registration_rejected_at IS NULL
        ) AS has_unverified_college_admin,
        EXISTS (
          SELECT 1 FROM users u
          WHERE u.tenant_id = t.id AND u.role = 'college_admin'
            AND u.registration_rejected_at IS NOT NULL
        ) AS has_rejected_college_admin,
        EXISTS (
          SELECT 1 FROM users u
          WHERE u.tenant_id = t.id AND u.role = 'college_admin'
            AND u.email_verified_at IS NOT NULL
            AND u.registration_rejected_at IS NULL
        ) AS has_signin_capable_college_admin`;

/**
 * WHERE fragment equal to `resolveCollegePlatformStatus(...).active`, for filtering in SQL.
 * Use where the tenants table is aliased `t`. Never NULL, so `NOT (...)` is safe.
 */
export const COLLEGE_ACTIVE_SQL = `(COALESCE(t.is_active, false) AND EXISTS (
          SELECT 1 FROM users u
          WHERE u.tenant_id = t.id AND u.role = 'college_admin' AND u.is_active = true
        ))`;

/** Map a row that selected COLLEGE_ADMIN_STATUS_FLAGS_SQL. */
export function collegeStatusFromRow(row) {
  return resolveCollegePlatformStatus({
    tenantActive: Boolean(row.is_active),
    hasCollegeAdmin: Boolean(row.has_college_admin),
    hasActiveCollegeAdmin: Boolean(row.has_active_college_admin),
    hasApprovedCollegeAdmin: Boolean(row.has_approved_college_admin),
    hasPendingCollegeAdmin: Boolean(row.has_pending_college_admin),
    hasUnverifiedCollegeAdmin: Boolean(row.has_unverified_college_admin),
    hasRejectedCollegeAdmin: Boolean(row.has_rejected_college_admin),
  });
}

/** Map an employer row with account_active, registration_approved_at, email_verified_at, registration_rejected_at, is_blacklisted. */
export function employerStatusFromRow(row) {
  return resolveEmployerPlatformStatus({
    accountActive: Boolean(row.account_active),
    approved: Boolean(row.registration_approved_at),
    emailVerified: Boolean(row.email_verified_at),
    rejected: Boolean(row.registration_rejected_at),
    blacklisted: Boolean(row.is_blacklisted),
  });
}

const LABELS = {
  active: 'Active',
  pending_approval: 'Pending approval',
  awaiting_verification: 'Awaiting email verification',
  rejected: 'Rejected',
  inactive: 'Inactive',
  no_admin: 'No college admin',
};

const TONES = {
  active: 'green',
  pending_approval: 'amber',
  awaiting_verification: 'blue',
  rejected: 'red',
  inactive: 'gray',
  no_admin: 'gray',
};

export function collegePlatformStatusLabel(status) {
  return LABELS[status] || 'Inactive';
}

export function collegePlatformStatusTone(status) {
  return TONES[status] || 'gray';
}

/** Activate button for a status, or null when Super Admin must use "Onboard colleges & employers". */
export function platformActivateAction(status) {
  return withActions(status).activateAction;
}

/** Short reason shown instead of an activate button. */
export function platformNoActivateReason(status) {
  if (status === 'awaiting_verification') {
    return 'The registrant has not verified their email yet. Resend the link or approve from Onboard colleges & employers.';
  }
  if (status === 'rejected') {
    return 'This registration was rejected.';
  }
  if (status === 'no_admin') {
    return 'This college has no college admin account, so nobody could sign in.';
  }
  return '';
}
