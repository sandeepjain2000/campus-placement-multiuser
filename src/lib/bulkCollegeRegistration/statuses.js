/** Shared by the server and the page. No server imports here. */

export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_ROWS = 1000;
export const MAX_ELIGIBLE = 200;
export const GROUP_SIZE = 10;
export const PAGE_SIZE = 25;
export const TEMPLATE_HEADERS = ['College Name', 'Contact Person / TPO', 'Email ID', 'Phone Number', 'Status', 'Password'];

export const CATEGORY_LABELS = {
  eligible: 'Eligible',
  excluded: 'Not Interested',
  missing: 'Missing info',
  invalid_email: 'Invalid email',
  invalid: 'Invalid details',
  conflict: 'Conflict',
  duplicate: 'Duplicate',
  already_registered: 'Already registered',
  repeated_password: 'Repeated password',
};

export const CATEGORY_TONES = {
  eligible: 'green', excluded: 'gray', missing: 'red', invalid_email: 'red', invalid: 'red',
  conflict: 'amber', duplicate: 'gray', already_registered: 'blue', repeated_password: 'red',
};

export const PASSWORD_LABELS = { valid: 'Valid', missing: 'Missing', invalid: 'Invalid', repeated: 'Repeated' };

export const REGISTRATION_LABELS = {
  pending: 'Pending',
  processing: 'Processing',
  initiated: 'Registration Initiated',
  failed: 'Failed',
  already_registered: 'Already Registered',
  excluded: 'Excluded',
};

export const REGISTRATION_TONES = {
  pending: 'gray', processing: 'blue', initiated: 'green', failed: 'red', already_registered: 'indigo', excluded: 'gray',
};

export const EMAIL_LABELS = {
  not_sent: 'Not Sent', sending: 'Sending', sent: 'Sent', skipped: 'Failed', failed: 'Failed', unknown: 'Unconfirmed',
};

export const EMAIL_TONES = { not_sent: 'gray', sending: 'blue', sent: 'green', skipped: 'red', failed: 'red', unknown: 'amber' };

export const VERIFICATION_LABELS = {
  pending: 'Verification Pending', verified: 'Verified', rejected: 'Rejected', deleted: 'Account no longer exists',
};

export const VERIFICATION_TONES = { pending: 'amber', verified: 'green', rejected: 'red', deleted: 'red' };

export const ATTEMPT_LABELS = { register: 'Register', retry: 'Retry', resend: 'Resend', reregister: 'Register again' };
