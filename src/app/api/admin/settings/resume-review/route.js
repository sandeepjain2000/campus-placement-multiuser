import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/adminAuth';
import { getRequestClientIp, writeAuditLog } from '@/lib/auditLog';
import { query } from '@/lib/db';
import { impersonationForbiddenResponse, isImpersonating } from '@/lib/impersonation';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { setPlatformSettingsNamespace } from '@/lib/platformSettingsStore';
import { buildResumeReviewAdminStatus, validateResumeReviewSettingsInput } from '@/lib/resumeReview/adminSettings';
import {
  nextAdminNoticeApprovals,
  readResumeReviewConfig,
  resolveResumeReviewConfig,
  sanitizeResumeReviewSettings,
  storedApprovedNoticeVersions,
} from '@/lib/resumeReview/config';
import { CV_REVIEW_CONSENT_PARAGRAPHS, CV_REVIEW_NOTICE_VERSION } from '@/lib/resumeReview/notice';
import { readSkillSuggestConfig } from '@/lib/skillSuggest/config';
import { SKILL_SUGGEST_NOTICE_TEXT, SKILL_SUGGEST_NOTICE_VERSION } from '@/lib/skillSuggest/notice';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NAMESPACE = 'resumeReview';
const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * SuperAdmin CV Review settings (requirements R12, design §15.4).
 * Reads the stored namespace straight from the database (not the 30 s cache) so the tab always shows what
 * is saved. The response never contains the AI key, CV text or student data: only whether a key is present.
 */

async function readStoredNamespaces() {
  const res = await query(
    `SELECT settings -> 'resumeReview' AS rr, settings -> 'skillSuggest' AS ss FROM platform_settings WHERE id = 1`,
  );
  const rr = res.rows[0]?.rr;
  const ss = res.rows[0]?.ss;
  return {
    resumeReview: rr && typeof rr === 'object' && !Array.isArray(rr) ? rr : null,
    skillSuggest: ss && typeof ss === 'object' && !Array.isArray(ss) ? ss : null,
  };
}

async function readStoredNamespace() {
  const stored = await readStoredNamespaces();
  return stored.resumeReview;
}

function noticeView(effective, currentVersion, paragraphs) {
  return {
    currentNoticeVersion: currentVersion,
    currentNoticeApproved: Boolean(effective.approvedNoticeVersions?.includes(currentVersion)),
    approvedByAdmin: Boolean(effective.adminNoticeVersions?.includes(currentVersion)),
    approvedByEnv: Boolean(effective.envNoticeVersions?.includes(currentVersion)),
    paragraphs,
  };
}

function buildView(rawStored, rawSkillSuggest = null) {
  // host: null, so the local test override never shows here: the tab reports the real configuration.
  const effective = resolveResumeReviewConfig(readResumeReviewConfig(), rawStored, { host: null });
  const skills = readSkillSuggestConfig(process.env, rawSkillSuggest);
  return {
    settings: sanitizeResumeReviewSettings(rawStored),
    saved: Boolean(rawStored),
    status: buildResumeReviewAdminStatus(effective),
    notices: {
      resumeReview: noticeView(effective, CV_REVIEW_NOTICE_VERSION, [...CV_REVIEW_CONSENT_PARAGRAPHS]),
      skillSuggest: noticeView(skills, SKILL_SUGGEST_NOTICE_VERSION, [SKILL_SUGGEST_NOTICE_TEXT]),
    },
  };
}

function withStoredNoticeApprovals(settings, rawStored) {
  const approvedNoticeVersions = storedApprovedNoticeVersions(rawStored);
  return approvedNoticeVersions.length ? { ...settings, approvedNoticeVersions } : settings;
}

async function authorise() {
  const auth = await requireSuperAdmin();
  if (auth.error) return { response: NextResponse.json({ error: auth.error }, { status: auth.status }) };
  if (isImpersonating(auth.session)) return { response: impersonationForbiddenResponse() };
  return { session: auth.session };
}

async function __platform_GET() {
  const { response } = await authorise();
  if (response) return response;
  const stored = await readStoredNamespaces();
  return NextResponse.json(buildView(stored.resumeReview, stored.skillSuggest), { headers: NO_STORE });
}

async function approveNotice(session, request, approval) {
  const target = approval?.target === 'skillSuggest' ? 'skillSuggest' : approval?.target === 'resumeReview' ? 'resumeReview' : null;
  const action = approval?.action === 'approve' || approval?.action === 'withdraw' ? approval.action : null;
  if (!target || !action) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const currentVersion = target === 'skillSuggest' ? SKILL_SUGGEST_NOTICE_VERSION : CV_REVIEW_NOTICE_VERSION;
  if (approval.noticeVersion !== currentVersion) {
    return NextResponse.json(
      { error: 'This consent notice has changed. Reload the settings and review the current notice.' },
      { status: 409 },
    );
  }
  const stored = await readStoredNamespaces();
  const before = stored[target];
  const approvedNoticeVersions = nextAdminNoticeApprovals(before, currentVersion, action);
  const base = target === 'resumeReview' ? sanitizeResumeReviewSettings(before) : { ...(before || {}) };
  const value = { ...base, approvedNoticeVersions };
  await setPlatformSettingsNamespace(target, value);
  void writeAuditLog({
    userId: session.user.id,
    tenantId: null,
    action: action === 'approve' ? 'APPROVE_AI_NOTICE' : 'WITHDRAW_AI_NOTICE',
    entityType: 'platform_settings',
    entityId: null,
    oldValues: { target, approvedNoticeVersions: storedApprovedNoticeVersions(before) },
    newValues: { target, approvedNoticeVersions },
    ipAddress: getRequestClientIp(request),
  });
  const next = { ...stored, [target]: value };
  return NextResponse.json(
    { success: true, ...buildView(next.resumeReview, next.skillSuggest) },
    { headers: NO_STORE },
  );
}

async function __platform_PATCH(request) {
  const { session, response } = await authorise();
  if (response) return response;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  if (body && typeof body === 'object' && !Array.isArray(body) && body.noticeApproval) {
    return approveNotice(session, request, body.noticeApproval);
  }
  const checked = validateResumeReviewSettingsInput(body);
  if (!checked.ok) {
    return NextResponse.json({ error: 'Please correct the highlighted fields.', fields: checked.errors }, { status: 400 });
  }

  const stored = await readStoredNamespaces();
  const before = stored.resumeReview;
  const value = withStoredNoticeApprovals(checked.value, before);
  await setPlatformSettingsNamespace(NAMESPACE, value);

  void writeAuditLog({
    userId: session.user.id,
    tenantId: null,
    action: 'UPDATE_RESUME_REVIEW_SETTINGS',
    entityType: 'platform_settings',
    entityId: null,
    // Only this namespace: switches, allowances and budget. No key, no other settings.
    oldValues: before ? withStoredNoticeApprovals(sanitizeResumeReviewSettings(before), before) : null,
    newValues: value,
    ipAddress: getRequestClientIp(request),
  });

  return NextResponse.json({ success: true, ...buildView(value, stored.skillSuggest) }, { headers: NO_STORE });
}

const handlers = withApiHandlers(
  { GET: __platform_GET, PATCH: __platform_PATCH },
  { context: 'api_admin_resume_review_settings' },
);
export const GET = handlers.GET;
export const PATCH = handlers.PATCH;
