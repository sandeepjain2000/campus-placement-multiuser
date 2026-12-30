import { NextResponse } from 'next/server';
import { queuedEmailNotice } from '@/lib/mailQueue/notice';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import {
  notifyCollegeEnrollmentKey,
  notifyRegistrationResolved,
} from '@/lib/registrationNotify';
import { newEmailVerificationToken, sendSignupVerificationEmail } from '@/lib/emailVerification';
import { auditNewValues, getRequestClientIp, writeAuditLog } from '@/lib/auditLog';
import { deliverSetupEmail, SETUP_PENDING_HASH } from '@/lib/collegeOnboarding';

export const dynamic = 'force-dynamic';
import { withApiHandlers } from '@/lib/platformErrorRoute';
export const revalidate = 0;


async function __platform_GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'super_admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await query(
      `SELECT
         u.id,
         u.email,
         u.first_name,
         u.last_name,
         u.role,
         u.created_at,
         u.tenant_id,
         u.email_verified_at,
         (u.password_hash = $1) AS setup_pending,
         t.name AS tenant_name,
         ep.company_name
       FROM users u
       LEFT JOIN tenants t ON t.id = u.tenant_id
       LEFT JOIN employer_profiles ep ON ep.user_id = u.id
       WHERE u.role IN ('college_admin', 'employer')
         AND u.is_active = false
         AND u.registration_rejected_at IS NULL
         -- Approved before = deactivated by Super Admin, not a new registration (migration 119).
         AND u.registration_approved_at IS NULL
       ORDER BY u.created_at ASC`,
      [SETUP_PENDING_HASH]
    );

    return NextResponse.json({
      pending: result.rows.map((r) => ({
        id: r.id,
        email: r.email,
        firstName: r.first_name,
        lastName: r.last_name || '',
        role: r.role,
        createdAt: r.created_at,
        tenantId: r.tenant_id,
        tenantName: r.tenant_name,
        companyName: r.company_name,
        emailVerified: Boolean(r.email_verified_at),
        setupPending: Boolean(r.setup_pending),
        label:
          r.role === 'college_admin'
            ? r.tenant_name || 'College'
            : r.company_name || 'Employer',
      })),
    });
  } catch (e) {
    console.error('GET /api/admin/pending-registrations', e);
    return NextResponse.json({ error: 'Failed to load pending registrations' }, { status: 500 });
  }
}

async function __platform_POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'super_admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const userId = body.userId;
    const action = body.action;
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

    if (!userId || !['approve', 'approve_without_verification', 'reject', 'resend_verification'].includes(action)) {
      return NextResponse.json(
        { error: 'userId and action (approve|approve_without_verification|reject|resend_verification) required' },
        { status: 400 },
      );
    }

    const row = await query(
      `SELECT u.id, u.email, u.first_name, u.role, u.tenant_id, u.email_verified_at,
              (u.password_hash = $2) AS setup_pending
       FROM users u
       WHERE u.id = $1::uuid
         AND u.role IN ('college_admin', 'employer')
         AND u.is_active = false
         AND u.registration_rejected_at IS NULL
         AND u.registration_approved_at IS NULL`,
      [userId, SETUP_PENDING_HASH]
    );

    if (!row.rows.length) {
      return NextResponse.json({ error: 'No pending registration found for this user' }, { status: 404 });
    }

    const u = row.rows[0];

    if (u.setup_pending && (action === 'approve' || action === 'approve_without_verification')) {
      return NextResponse.json(
        { error: 'This college has not set its password yet. Use Resend to send the setup link.', code: 'SETUP_PENDING' },
        { status: 409 },
      );
    }

    if (action === 'resend_verification' && u.setup_pending) {
      const result = await deliverSetupEmail(u.email, { caller: 'admin', actorUserId: session.user.id });
      if (result.outcome === 'too_soon') {
        return NextResponse.json(
          { error: `A setup link was sent ${result.minutesAgo} minute(s) ago. Try again later.`, code: 'SETUP_EMAIL_TOO_SOON' },
          { status: 409 },
        );
      }
      if (result.outcome !== 'sent') {
        return NextResponse.json(
          { error: 'The setup email could not be sent. Check the mail log and try again.', code: 'SETUP_EMAIL_NOT_SENT' },
          { status: 500 },
        );
      }
      void writeAuditLog({
        userId: session.user.id,
        tenantId: u.tenant_id || null,
        action: 'RESEND_REGISTRATION_VERIFICATION',
        entityType: 'users',
        entityId: userId,
        newValues: auditNewValues(`Resent college setup link to ${u.email}`, {
          email: u.email,
          role: u.role,
          setupLink: true,
        }),
        ipAddress: getRequestClientIp(request),
      });
      return NextResponse.json({ ok: true, message: 'Setup link sent successfully.' });
    }

    if (action === 'resend_verification') {
      if (u.email_verified_at) {
        return NextResponse.json({ error: 'This user has already verified their email.' }, { status: 400 });
      }

      const verifyToken = newEmailVerificationToken();
      const verifyExpires = new Date(Date.now() + 48 * 60 * 60 * 1000);

      await query(
        `UPDATE users
         SET email_verification_token = $2,
             email_verification_expires_at = $3,
             updated_at = NOW()
         WHERE id = $1::uuid`,
        [userId, verifyToken, verifyExpires]
      );

      let mailResult;
      try {
        mailResult = await sendSignupVerificationEmail({
          to: u.email,
          firstName: u.first_name,
          token: verifyToken,
          role: u.role,
        });
      } catch (mailErr) {
        console.error('Failed to resend verification email:', mailErr);
        return NextResponse.json({ error: 'Verification token generated, but failed to send email. Check SMTP configuration.' }, { status: 500 });
      }

      void writeAuditLog({
        userId: session.user.id,
        tenantId: u.tenant_id || null,
        action: 'RESEND_REGISTRATION_VERIFICATION',
        entityType: 'users',
        entityId: userId,
        newValues: auditNewValues(`Resent verification to ${u.email}`, {
          email: u.email,
          role: u.role,
        }),
        ipAddress: getRequestClientIp(request),
      });

      if (mailResult?.queued) {
        return NextResponse.json({ ok: true, emailQueued: true, message: queuedEmailNotice([mailResult]) });
      }
      if (mailResult?.skipped) {
        return NextResponse.json({ error: 'The verification email was not sent. Check Email Logs for the reason.' }, { status: 503 });
      }
      return NextResponse.json({ ok: true, message: 'Verification email resent successfully.' });
    }

    if (action === 'approve') {
      if (!u.email_verified_at) {
        return NextResponse.json(
          {
            error:
              'This registrant has not verified their email yet. Resend the verification email, or use Approve without email verification.',
          },
          { status: 400 },
        );
      }
    }

    if (action === 'approve_without_verification') {
      if (u.email_verified_at) {
        // Already verified — fall through to normal activate path.
      } else {
        await query(
          `UPDATE users
           SET email_verified_at = COALESCE(email_verified_at, NOW()),
               is_verified = true,
               email_verification_token = NULL,
               email_verification_expires_at = NULL,
               updated_at = NOW()
           WHERE id = $1::uuid`,
          [userId],
        );
      }
    }

    if (action === 'reject') {
      await query(
        `UPDATE users
         SET registration_rejected_at = NOW(),
             registration_rejection_note = $2,
             updated_at = NOW()
         WHERE id = $1::uuid`,
        [userId, reason || null]
      );
      const rejectedMail = await notifyRegistrationResolved({
        email: u.email,
        firstName: u.first_name,
        approved: false,
        reason: reason || undefined,
        role: u.role,
      });
      void writeAuditLog({
        userId: session.user.id,
        tenantId: u.tenant_id || null,
        action: 'REJECT_REGISTRATION',
        entityType: 'users',
        entityId: userId,
        newValues: auditNewValues(`Rejected ${u.email}`, {
          email: u.email,
          role: u.role,
          reason: reason || null,
        }),
        ipAddress: getRequestClientIp(request),
      });
      const rejectedNotice = queuedEmailNotice([rejectedMail]);
      return NextResponse.json({ ok: true, ...(rejectedNotice ? { emailQueued: true, emailNotice: rejectedNotice } : {}) });
    }

    if (action === 'approve' || action === 'approve_without_verification') {
      await query(
        `UPDATE users
         SET is_active = true,
             registration_rejected_at = NULL,
             registration_rejection_note = NULL,
             updated_at = NOW()
         WHERE id = $1::uuid`,
        [userId],
      );

      if (u.role === 'college_admin' && u.tenant_id) {
        await query(
          `UPDATE tenants
           SET is_active = true, updated_at = NOW()
           WHERE id = $1::uuid`,
          [u.tenant_id],
        );
      }

      const mails = [];
      mails.push(await notifyRegistrationResolved({
        email: u.email,
        firstName: u.first_name,
        approved: true,
        role: u.role,
      }));

      if (u.role === 'college_admin' && u.tenant_id) {
        const t = await query(`SELECT name FROM tenants WHERE id = $1::uuid`, [u.tenant_id]);
        const s = await query(
          `SELECT surface_token FROM shard_binding_pairs WHERE ref_scope_id = $1::uuid`,
          [u.tenant_id],
        );
        const collegeName = t.rows[0]?.name || '';
        const surfaceToken = s.rows[0]?.surface_token;
        if (surfaceToken) {
          mails.push(await notifyCollegeEnrollmentKey({
            collegeAdminEmail: u.email,
            firstName: u.first_name,
            collegeName,
            surfaceToken,
          }));
        }
      }

      void writeAuditLog({
        userId: session.user.id,
        tenantId: u.tenant_id || null,
        action:
          action === 'approve_without_verification'
            ? 'APPROVE_REGISTRATION_WITHOUT_EMAIL_VERIFICATION'
            : 'APPROVE_REGISTRATION',
        entityType: 'users',
        entityId: userId,
        newValues: auditNewValues(
          action === 'approve_without_verification'
            ? `Approved ${u.email} without email verification`
            : `Approved ${u.email}`,
          {
            email: u.email,
            role: u.role,
            skippedEmailVerification: action === 'approve_without_verification',
          },
        ),
        ipAddress: getRequestClientIp(request),
      });

      const emailNotice = queuedEmailNotice(mails);
      return NextResponse.json({
        ok: true,
        skippedEmailVerification: action === 'approve_without_verification',
        ...(emailNotice ? { emailQueued: true, emailNotice } : {}),
      });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (e) {
    console.error('POST /api/admin/pending-registrations', e);
    return NextResponse.json({ error: 'Failed to update registration' }, { status: 500 });
  }
}


const __platformApiHandlers = withApiHandlers({
  GET: __platform_GET,
  POST: __platform_POST,
}, { context: 'api_admin_pending_registrations' });
export const GET = __platformApiHandlers.GET;
export const POST = __platformApiHandlers.POST;
