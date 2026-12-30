import { dispatchTemplatedEmail } from '@/lib/email/emailService';
import { appOrigin } from '@/lib/email/appOrigin';
import { VerificationEmail } from '@/lib/email/templates/VerificationEmail';

export const VERIFY_EMAIL_PATH = '/api/auth/verify-email';

/**
 * Build an absolute email-verification URL, or '' when origin is unknown.
 * @param {string} token
 * @param {string} [originOverride]
 * @param {string} [path] — defaults to the standard verify route
 */
export function buildVerificationLink(token, originOverride, path = VERIFY_EMAIL_PATH) {
  const base = String(originOverride || '').trim().replace(/\/$/, '') || appOrigin();
  if (!base || !token) return '';
  return `${base}${path}?token=${encodeURIComponent(token)}`;
}

/**
 * @param {{ to: string, firstName?: string, token: string, role: string, origin?: string }} opts
 */
export async function sendVerification(opts) {
  const { to, firstName, token, role, origin, queue } = opts;
  const verifyLink = buildVerificationLink(token, origin);
  if (!verifyLink) {
    const err = new Error(
      'Cannot build email verification link (set NEXTAUTH_URL, NEXT_PUBLIC_APP_URL, or VERCEL_URL).',
    );
    err.code = 'VERIFY_LINK_ORIGIN_MISSING';
    throw err;
  }
  const roleLine =
    role === 'student'
      ? 'After verification, you will be able to sign in and set up your placement profile.'
      : 'After verification, our team will review and approve your registration details.';

  return dispatchTemplatedEmail({
    template: VerificationEmail,
    props: {
      firstName: firstName || 'there',
      verifyLink,
      roleLine,
    },
    to,
    subject: 'Confirm your registration on PlacementHub',
    context: 'email_verification',
    ...(queue ? { queue } : {}),
  });
}

export const COLLEGE_SETUP_PATH = '/register/complete';

/**
 * Setup link for a college account PlacementHub created on the college's behalf
 * (password not yet chosen). Same template as the standard verification email.
 * @param {{ to: string, firstName?: string, token: string, context: string, userId?: string, recipientUserId?: string }} opts
 */
export async function sendCollegeSetupEmail(opts) {
  const { to, firstName, token, context, userId, recipientUserId } = opts;
  const verifyLink = buildVerificationLink(token, undefined, COLLEGE_SETUP_PATH);
  if (!verifyLink) {
    const err = new Error(
      'Cannot build college setup link (set NEXTAUTH_URL, NEXT_PUBLIC_APP_URL, or VERCEL_URL).',
    );
    err.code = 'VERIFY_LINK_ORIGIN_MISSING';
    throw err;
  }
  return dispatchTemplatedEmail({
    template: VerificationEmail,
    props: {
      firstName: firstName || 'there',
      verifyLink,
      intro:
        'PlacementHub has started your college\'s registration. Confirm your email address and choose your password to continue.',
      buttonLabel: 'Confirm Email and Set Password',
      roleLine: 'After you set your password, our team will review and approve your registration.',
      validity: '7 days',
    },
    to,
    subject: 'Complete your PlacementHub registration',
    context,
    userId,
    recipientUserId,
  });
}

/** @deprecated Use sendVerification */
export const sendSignupVerificationEmail = sendVerification;
