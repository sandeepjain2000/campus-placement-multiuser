const {
  validateAdminUserForm,
  ADMIN_USER_ERRORS,
  ADMIN_USER_ROLES,
  friendlyAdminUserError,
  mapAdminUserRow,
} = require('../adminUserForm');

describe('adminUserForm', () => {
  it('requires first name and valid role', () => {
    expect(validateAdminUserForm({ firstName: '', role: 'student' }).ok).toBe(false);
    expect(validateAdminUserForm({ firstName: 'Ada', role: 'nope' }).error).toBe(
      ADMIN_USER_ERRORS.INVALID_ROLE,
    );
    expect(validateAdminUserForm({ firstName: 'Ada', role: 'student', phone: '' }).ok).toBe(true);
  });

  it('rejects invalid phone characters', () => {
    expect(validateAdminUserForm({ firstName: 'Ada', role: 'student', phone: 'abc' }).error).toBe(
      ADMIN_USER_ERRORS.INVALID_PHONE,
    );
  });

  it('maps DB rows for the admin UI', () => {
    const mapped = mapAdminUserRow({
      id: 'u1',
      first_name: 'Ada',
      last_name: 'Lovelace',
      email: 'ada@example.com',
      phone: null,
      role: 'student',
      is_active: true,
      is_verified: false,
    });
    expect(mapped.name).toBe('Ada Lovelace');
    expect(mapped.active).toBe(true);
    expect(ADMIN_USER_ROLES).toContain('placement_committee');
  });

  it('keeps the setup-pending activation refusal wording for the Users form', () => {
    expect(ADMIN_USER_ERRORS.SETUP_PENDING).toBe(
      'This college has not set its password yet, so it cannot be activated. Use Resend in Pending registrations.',
    );
    expect(Object.values(ADMIN_USER_ERRORS)).toContain(ADMIN_USER_ERRORS.SETUP_PENDING);
  });

  it('shows the setup-pending refusal even when the API appends a support reference', () => {
    expect(friendlyAdminUserError(ADMIN_USER_ERRORS.SETUP_PENDING, ADMIN_USER_ERRORS.SAVE_FAILED)).toBe(
      ADMIN_USER_ERRORS.SETUP_PENDING,
    );
    const withRef = `${ADMIN_USER_ERRORS.SETUP_PENDING} [Ref: AB12CD34]`;
    expect(friendlyAdminUserError(withRef, ADMIN_USER_ERRORS.SAVE_FAILED)).toBe(withRef);
    expect(friendlyAdminUserError('column users.foo does not exist', ADMIN_USER_ERRORS.SAVE_FAILED)).toBe(
      ADMIN_USER_ERRORS.SAVE_FAILED,
    );
  });
});
