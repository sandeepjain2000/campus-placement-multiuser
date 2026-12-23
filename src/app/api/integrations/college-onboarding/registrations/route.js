import { createHash, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { query, transaction } from '@/lib/db';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { validateEmail } from '@/lib/validators';
import { normalizeOrganizationName } from '@/lib/organizationNames';
import { normalizeUserEmail } from '@/lib/userEmail';
import {
  capacityAllowsSend,
  createPendingCollegeAccount,
  deliverSetupEmail,
  findAccount,
  getAccountReport,
  getMailCapacity,
} from '@/lib/collegeOnboarding';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MIN_TOKEN_LENGTH = 32;

function digest(value) {
  return createHash('sha256').update(String(value)).digest();
}

/** @returns {NextResponse | null} error response, or null when the caller is authorised */
function authorise(request) {
  const expected = String(process.env.COLLEGE_ONBOARDING_API_TOKEN || '');
  if (expected.length < MIN_TOKEN_LENGTH) {
    return NextResponse.json({ error: 'integration_disabled' }, { status: 503 });
  }
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match || !timingSafeEqual(digest(match[1].trim()), digest(expected))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return null;
}

/** Test deployments set COLLEGE_ONBOARDING_ALLOWED_EMAIL_PATTERN; production leaves it unset. */
function emailAllowed(email) {
  const raw = String(process.env.COLLEGE_ONBOARDING_ALLOWED_EMAIL_PATTERN || '').trim();
  if (!raw) return true;
  try {
    return new RegExp(raw, 'i').test(email);
  } catch {
    return false;
  }
}

function badRequest(error) {
  return NextResponse.json({ error }, { status: 400 });
}

async function __platform_GET(request) {
  const denied = authorise(request);
  if (denied) return denied;

  const params = request.nextUrl.searchParams;
  const mailCapacity = await getMailCapacity();
  const rawEmail = params.get('email');
  if (rawEmail == null) return NextResponse.json({ mailCapacity });

  const email = normalizeUserEmail(rawEmail);
  if (!validateEmail(email)) return badRequest('invalid_email');
  const collegeName = normalizeOrganizationName(params.get('collegeName') || '');
  const report = await getAccountReport(email, { collegeName: collegeName || undefined });
  return NextResponse.json({ ...report, mailCapacity });
}

async function createAction({ email, collegeName, contactName, phone, dryRun }) {
  if (!collegeName) return badRequest('college_name_required');
  if (collegeName.length > 255) return badRequest('college_name_too_long');

  const mailCapacity = await getMailCapacity();
  if (dryRun) {
    const existing = await findAccount({ query }, email);
    return NextResponse.json({
      dryRun: true,
      wouldCreate: !existing && capacityAllowsSend(mailCapacity),
      existing: Boolean(existing),
      capacityOk: capacityAllowsSend(mailCapacity),
      mailCapacity,
    });
  }

  let created;
  try {
    created = await transaction(async (client) => {
      const existing = await findAccount(client, email);
      if (!existing && !capacityAllowsSend(mailCapacity)) return { refused: true };
      return createPendingCollegeAccount(client, { email, collegeName, contactName, phone });
    });
  } catch (e) {
    if (e.conflict) return NextResponse.json({ conflict: e.conflict }, { status: 409 });
    throw e;
  }

  if (created.refused) {
    return NextResponse.json({ error: 'mail_capacity_low', mailCapacity }, { status: 429 });
  }
  if (!created.created) {
    return NextResponse.json({ created: false, state: created.state });
  }

  const sent = await deliverSetupEmail(email, { caller: 'initial' });
  return NextResponse.json(
    { created: true, state: 'setup_pending', setupEmail: { status: sent.outcome, linkId: sent.linkId || null } },
    { status: 201 },
  );
}

async function sendSetupAction({ email, dryRun }) {
  if (dryRun) {
    return NextResponse.json({ dryRun: true, report: await getAccountReport(email) });
  }
  const result = await deliverSetupEmail(email, { caller: 'integration' });
  switch (result.outcome) {
    case 'not_setup_pending':
      return NextResponse.json({ conflict: 'not_setup_pending' }, { status: 409 });
    case 'link_expired':
      return NextResponse.json({ conflict: 'link_expired' }, { status: 409 });
    case 'outcome_unknown':
      return NextResponse.json({ conflict: 'outcome_unknown', linkId: result.linkId }, { status: 409 });
    case 'already_sent':
    case 'in_progress':
      return NextResponse.json({ sent: false, reason: result.outcome, linkId: result.linkId });
    default:
      return NextResponse.json({
        sent: result.outcome === 'sent',
        status: result.outcome,
        linkId: result.linkId,
        ...(result.reason ? { reason: result.reason } : {}),
      });
  }
}

async function __platform_POST(request) {
  const denied = authorise(request);
  if (denied) return denied;

  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest('invalid_json');
  }
  const action = String(body?.action || '');
  const email = normalizeUserEmail(body?.email);
  if (!['create', 'send_setup_email'].includes(action)) return badRequest('invalid_action');
  if (!validateEmail(email)) return badRequest('invalid_email');
  if (!emailAllowed(email)) return NextResponse.json({ error: 'email_not_allowed' }, { status: 403 });

  const dryRun = body?.dryRun === true;
  if (action === 'create') {
    return createAction({
      email,
      collegeName: normalizeOrganizationName(body?.collegeName || ''),
      contactName: body?.contactName,
      phone: body?.phone,
      dryRun,
    });
  }
  return sendSetupAction({ email, dryRun });
}

const __platformApiHandlers = withApiHandlers({
  GET: __platform_GET,
  POST: __platform_POST,
}, { context: 'api_integrations_college_onboarding' });
export const GET = __platformApiHandlers.GET;
export const POST = __platformApiHandlers.POST;
