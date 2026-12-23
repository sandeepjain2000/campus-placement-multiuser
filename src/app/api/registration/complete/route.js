import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { getPasswordValidationError, normalizePersonName, validatePersonName } from '@/lib/validators';
import { getRequestClientIp } from '@/lib/auditLog';
import { completeCollegeSetup, findSetupByToken } from '@/lib/collegeOnboarding';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const INVALID_LINK = 'This setup link is invalid, has expired or has already been used. Ask PlacementHub support for a new link.';

function cleanPlace(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').slice(0, 100);
}

async function __platform_GET(request) {
  const setup = await findSetupByToken(request.nextUrl.searchParams.get('token'));
  if (!setup) return NextResponse.json({ error: INVALID_LINK, code: 'invalid_link' }, { status: 400 });
  return NextResponse.json({
    email: setup.email,
    collegeName: setup.college_name || '',
    firstName: setup.first_name || '',
    lastName: setup.last_name || '',
    city: setup.city || '',
    state: setup.state || '',
  });
}

async function __platform_POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const token = String(body?.token || '').trim();
  const firstName = normalizePersonName(body?.firstName);
  const lastName = normalizePersonName(body?.lastName);
  const password = String(body?.password ?? '');

  const firstErr = validatePersonName(firstName, { label: 'First name' });
  if (firstErr) return NextResponse.json({ error: firstErr }, { status: 400 });
  const lastErr = validatePersonName(lastName, { required: false, label: 'Last name' });
  if (lastErr) return NextResponse.json({ error: lastErr }, { status: 400 });
  const passwordErr = getPasswordValidationError(password);
  if (passwordErr) return NextResponse.json({ error: passwordErr }, { status: 400 });
  if (body?.confirmPassword != null && String(body.confirmPassword) !== password) {
    return NextResponse.json({ error: 'Passwords do not match' }, { status: 400 });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await completeCollegeSetup({
    token,
    passwordHash,
    firstName,
    lastName,
    city: cleanPlace(body?.city),
    state: cleanPlace(body?.state),
    ipAddress: getRequestClientIp(request),
  });
  if (!user) return NextResponse.json({ error: INVALID_LINK, code: 'invalid_link' }, { status: 400 });

  return NextResponse.json({ ok: true, nextUrl: '/login?verify=success-pending-platform' });
}

const __platformApiHandlers = withApiHandlers({
  GET: __platform_GET,
  POST: __platform_POST,
}, { context: 'api_registration_complete' });
export const GET = __platformApiHandlers.GET;
export const POST = __platformApiHandlers.POST;
