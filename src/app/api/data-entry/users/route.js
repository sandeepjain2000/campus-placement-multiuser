import { withApiHandlers } from '@/lib/platformErrorRoute';
import { NextResponse } from 'next/server';
import { hash } from 'bcryptjs';
import { query, transaction } from '@/lib/db';
import { lockRegistrationIdentity } from '@/lib/registrationLocks';
import { SETUP_PENDING_HASH } from '@/lib/collegeOnboarding';
import { requireDataEntrySession, resolveDataEntryTenantId } from '@/lib/dataEntryAccess';
import { assertEmailAvailable, formatEmailInUseMessage } from '@/lib/userEmail';
import { writeAuditLog } from '@/lib/auditLog';
import { impersonationForbiddenResponse, isImpersonating } from '@/lib/impersonation';
import { getSessionUserId } from '@/lib/sessionUser';
import { collectStudentStorageKeys, removeDeletedStudentStorage } from '@/lib/studentStorageCleanup';

const ALLOWED_ROLES = new Set(['student', 'college_admin', 'employer']);

async function __platform_GET(request) {
  try {
    const gate = await requireDataEntrySession();
    if (!gate.ok) return gate.response;

    const role = request.nextUrl.searchParams.get('role');
    const tenantId = resolveDataEntryTenantId(gate.session, request.nextUrl.searchParams.get('tenantId'));
    if (!tenantId) {
      return NextResponse.json({ error: 'Tenant context required' }, { status: 400 });
    }

    const whereRole = role && ALLOWED_ROLES.has(role) ? 'AND role = $2' : '';
    const params = whereRole ? [tenantId, role] : [tenantId];
    const users = await query(
      `SELECT id, email, communication_email, role, first_name, last_name, is_verified, is_active, created_at
       FROM users
       WHERE tenant_id = $1 ${whereRole}
       ORDER BY created_at DESC
       LIMIT 300`,
      params
    );
    return NextResponse.json({ users: users.rows });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to load users' }, { status: 500 });
  }
}

async function __platform_POST(request) {
  try {
    const gate = await requireDataEntrySession();
    if (!gate.ok) return gate.response;

    const body = await request.json();
    const email = String(body?.email || '').trim().toLowerCase();
    const firstName = String(body?.firstName || '').trim();
    const lastName = String(body?.lastName || '').trim();
    const password = String(body?.password || '').trim();
    const role = String(body?.role || 'student').trim();
    const isVerified = Boolean(body?.isVerified);
    const tenantId = resolveDataEntryTenantId(gate.session, body?.tenantId);

    if (!tenantId) return NextResponse.json({ error: 'Tenant context required' }, { status: 400 });
    if (!email || !firstName || !password) {
      return NextResponse.json({ error: 'email, firstName, and password are required' }, { status: 400 });
    }
    if (!ALLOWED_ROLES.has(role)) {
      return NextResponse.json({ error: 'Unsupported role for this form' }, { status: 400 });
    }

    const passwordHash = await hash(password, 10);

    let created;
    try {
      created = await transaction(async (client) => {
        await lockRegistrationIdentity(client, { email });
        await assertEmailAvailable(client, email, { tenantId });
        return client.query(
          `INSERT INTO users (
            tenant_id, email, communication_email, password_hash, role, first_name, last_name, is_verified, is_active, email_verified_at
          ) VALUES ($1, $2, $2, $3, $4, $5, $6, $7, true, NOW())
          RETURNING id, email, communication_email, role, first_name, last_name, is_verified`,
          [tenantId, email, passwordHash, role, firstName, lastName || null, isVerified]
        );
      });
    } catch (e) {
      if (e.message === 'EMAIL_EXISTS') {
        return NextResponse.json(
          { error: formatEmailInUseMessage(e.existing, { email }) },
          { status: 409 }
        );
      }
      if (e.message === 'EMAIL_DIFFERENT_TENANT') {
        return NextResponse.json(
          { error: `Email "${email}" is already registered under a different institution.` },
          { status: 409 }
        );
      }
      throw e;
    }

    return NextResponse.json({ user: created.rows[0] }, { status: 201 });
  } catch (error) {
    console.error('Failed to create user from data-entry:', error);
    return NextResponse.json({ error: 'Failed to create user' }, { status: 500 });
  }
}

async function __platform_PUT(request) {
  try {
    const gate = await requireDataEntrySession();
    if (!gate.ok) return gate.response;

    const body = await request.json();
    const tenantId = resolveDataEntryTenantId(gate.session, body?.tenantId);
    if (!tenantId) return NextResponse.json({ error: 'Tenant context required' }, { status: 400 });

    const id = String(body?.id || '').trim();
    const firstName = String(body?.firstName || '').trim();
    const lastName = String(body?.lastName || '').trim();
    const role = String(body?.role || '').trim();
    const isVerified = Boolean(body?.isVerified);
    const isActive = body?.isActive === false ? false : true;
    if (!id || !firstName || !ALLOWED_ROLES.has(role)) {
      return NextResponse.json({ error: 'id, firstName, and valid role are required' }, { status: 400 });
    }

    if (isImpersonating(gate.session)) {
      const selfId = getSessionUserId(gate.session);
      if (isActive === false || (selfId && id === selfId)) {
        return impersonationForbiddenResponse(
          'Account activation changes are not allowed while logged in as another account.',
        );
      }
    }

    const existing = await query(
      `SELECT email, role, first_name, last_name, (password_hash = $3) AS setup_pending
       FROM users WHERE id = $1 AND tenant_id = $2`,
      [id, tenantId, SETUP_PENDING_HASH]
    );
    if (!existing.rows[0]) {
      return NextResponse.json({ error: 'User not found in your tenant' }, { status: 404 });
    }
    if (existing.rows[0].setup_pending) {
      return NextResponse.json(
        { error: 'This college has not set its password yet. It can be changed only after setup is complete.', code: 'SETUP_PENDING' },
        { status: 409 }
      );
    }

    const existingUser = existing.rows[0];
    const normalizedLastName = lastName || null;
    const existingLastName = existingUser.last_name || null;
    const nameChanged =
      firstName !== String(existingUser.first_name || '').trim() ||
      normalizedLastName !== existingLastName;

    if (existingUser.role === 'student' && nameChanged && gate.session.user.role !== 'super_admin') {
      return NextResponse.json(
        { error: 'Student name can only be changed by a super admin.' },
        { status: 403 }
      );
    }

    const updated = await query(
      `UPDATE users
       SET first_name = $1, last_name = $2, role = $3, is_verified = $4, is_active = $5, updated_at = NOW()
       WHERE id = $6 AND tenant_id = $7
       RETURNING id, email, role, first_name, last_name, is_verified, is_active`,
      [firstName, normalizedLastName, role, isVerified, isActive, id, tenantId]
    );
    if (!updated.rows[0]) return NextResponse.json({ error: 'User not found in your tenant' }, { status: 404 });

    if (existingUser.role === 'student' && nameChanged) {
      await writeAuditLog({
        userId: gate.session.user.id,
        tenantId,
        action: 'student_name_updated',
        entityType: 'user',
        entityId: id,
        oldValues: {
          email: existingUser.email,
          first_name: existingUser.first_name,
          last_name: existingUser.last_name,
        },
        newValues: {
          email: updated.rows[0].email,
          first_name: updated.rows[0].first_name,
          last_name: updated.rows[0].last_name,
        },
      });
    }

    return NextResponse.json({ user: updated.rows[0] });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
  }
}

async function __platform_DELETE(request) {
  try {
    const gate = await requireDataEntrySession();
    if (!gate.ok) return gate.response;

    if (isImpersonating(gate.session)) {
      return impersonationForbiddenResponse(
        'Deleting users is not allowed while logged in as another account.',
      );
    }

    const body = await request.json();
    const tenantId = resolveDataEntryTenantId(gate.session, body?.tenantId);
    if (!tenantId) return NextResponse.json({ error: 'Tenant context required' }, { status: 400 });
    const id = String(body?.id || '').trim();
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
    const existing = await query(
      `SELECT id, role FROM users WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [id, tenantId]
    );
    const target = existing.rows[0];
    const storedFiles = target ? await collectStudentStorageKeys(query, target.id) : null;

    const del = await query(
      `DELETE FROM users WHERE id = $1 AND tenant_id = $2 RETURNING id`,
      [id, tenantId]
    );
    if (!del.rows?.length) {
      return NextResponse.json({ error: 'User not found in your tenant' }, { status: 404 });
    }
    if (storedFiles) {
      await removeDeletedStudentStorage(storedFiles, { includeAvatar: true });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 });
  }
}


const __platformApiHandlers = withApiHandlers({
  GET: __platform_GET,
  POST: __platform_POST,
  PUT: __platform_PUT,
  DELETE: __platform_DELETE,
}, { context: 'api_data_entry_users' });
export const GET = __platformApiHandlers.GET;
export const POST = __platformApiHandlers.POST;
export const PUT = __platformApiHandlers.PUT;
export const DELETE = __platformApiHandlers.DELETE;
