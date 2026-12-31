/**
 * The conservative cutover rule (requirements FR-31).
 *
 * Complete historical duplicate protection for postings is NOT claimed: `syncJobPostingVisibility` deletes the
 * visibility row when an employer removes a campus, and posting approvals are not audit-logged. The rule below
 * therefore prefers skipping an opportunity to risking an alert about something students were already told about.
 *
 * An approval alerts only if ALL hold:
 *   1. the campus is On and approved_at is not earlier than the campus activated_at;
 *   2. no baseline / done / skipped / error / processing event exists for the campus and opportunity;
 *   3. the opportunity is `armed` (it was awaiting a decision at activation), or it appeared after activation
 *      (postings: published on or after activated_at; drives: created on or after activated_at);
 *   4. no prior-visibility evidence exists (an application, saved draft or Not interested mark by a student of this
 *      campus, or a surviving legacy broadcast alert with the matching title sent to this campus's users).
 * Anything else is recorded as a `skipped` event with a reason.
 */
import { query } from '@/lib/db';
import { hasColumn } from '@/lib/migrationReady';
import { legacyListingTitle } from '@/lib/jobPostingCollegeApproval';

const MAX_TITLE = 250;

function clipTitle(s) {
  const t = String(s ?? '').trim();
  return t.length <= MAX_TITLE ? t : `${t.slice(0, MAX_TITLE - 1)}…`;
}

async function tableExists(name) {
  try {
    const r = await query(`SELECT to_regclass($1) IS NOT NULL AS ok`, [`public.${name}`]);
    return r.rows[0]?.ok === true;
  } catch {
    return false;
  }
}

/**
 * Evidence that this campus's students could already see this opportunity before this approval.
 * Absence of evidence proves nothing. At most three queries.
 * @returns {Promise<{ found: boolean, source?: string }>}
 */
export async function findPriorVisibilityEvidence({ kind, opportunityId, tenantId, jobType, title, approvedAt }) {
  const hasMember = await hasColumn('student_profiles', 'member_tenant_id');
  const campus = hasMember
    ? '$2::uuid IN (sp.tenant_id, sp.member_tenant_id, u.tenant_id)'
    : '$2::uuid IN (sp.tenant_id, u.tenant_id)';
  const col = kind === 'drive' ? 'drive_id' : 'job_id';
  const parts = [];
  if (kind === 'drive') {
    parts.push(`SELECT 'application' AS source FROM applications a
      JOIN student_profiles sp ON sp.id = a.student_id JOIN users u ON u.id = sp.user_id
      WHERE a.drive_id = $1::uuid AND ${campus}`);
  } else {
    parts.push(`SELECT 'application' AS source FROM program_applications a
      JOIN student_profiles sp ON sp.id = a.student_id JOIN users u ON u.id = sp.user_id
      WHERE a.job_id = $1::uuid AND ${campus}`);
  }
  if (await tableExists('student_application_drafts')) {
    parts.push(`SELECT 'draft' AS source FROM student_application_drafts a
      JOIN student_profiles sp ON sp.id = a.student_id JOIN users u ON u.id = sp.user_id
      WHERE a.${col} = $1::uuid AND ${campus}`);
  }
  if (await tableExists('student_opportunity_exclusions')) {
    parts.push(`SELECT 'not_interested' AS source FROM student_opportunity_exclusions a
      JOIN student_profiles sp ON sp.id = a.student_id JOIN users u ON u.id = sp.user_id
      WHERE a.${col} = $1::uuid AND ${campus}`);
  }
  const records = await query(`${parts.map((p) => `(${p})`).join('\nUNION ALL\n')}\nLIMIT 1`, [opportunityId, tenantId]);
  if (records.rows[0]) return { found: true, source: records.rows[0].source };

  if (kind !== 'drive') {
    const legacy = legacyListingTitle(jobType, title);
    if (legacy) {
      const n = await query(
        `SELECT 1 FROM notifications n JOIN users u ON u.id = n.user_id
         WHERE u.tenant_id = $1::uuid AND n.title = $2 AND n.created_at < COALESCE($3::timestamptz, NOW()) LIMIT 1`,
        [tenantId, clipTitle(legacy), approvedAt || null],
      );
      if (n.rows[0]) return { found: true, source: 'legacy_alert' };
    }
  }
  return { found: false };
}

async function recordSkipped({ tenantId, kind, opportunityId, reason, armedEventId }) {
  const counts = JSON.stringify({ reason });
  if (armedEventId) {
    await query(
      `UPDATE job_alert_events SET status = 'skipped', counts = $2::jsonb, completed_at = NOW()
       WHERE id = $1::uuid AND status = 'armed'`,
      [armedEventId, counts],
    );
    return;
  }
  await query(
    `INSERT INTO job_alert_events (tenant_id, opportunity_kind, opportunity_id, source, status, counts, completed_at)
     VALUES ($1::uuid, $2, $3::uuid, 'approval', 'skipped', $4::jsonb, NOW())
     ON CONFLICT (tenant_id, opportunity_kind, opportunity_id) DO NOTHING`,
    [tenantId, kind, opportunityId, counts],
  );
}

/**
 * Decide whether this approval may alert, and claim the event when it may.
 *
 * @param {{
 *   state: { activatedAt: Date | string | null },
 *   tenantId: string, kind: string, opportunityId: string, approvedAt: Date | string | null,
 *   jobType?: string, title: string, newnessAt: Date | string | null,
 * }} p newnessAt: postings published_at (falling back to created_at); drives created_at
 * @returns {Promise<{ action: 'proceed', eventId: string } | { action: 'skip', reason: string }>}
 */
export async function decideCutover({ state, tenantId, kind, opportunityId, approvedAt, jobType, title, newnessAt }) {
  const activatedAt = state.activatedAt ? new Date(state.activatedAt) : null;
  if (!activatedAt) return { action: 'skip', reason: 'not_activated' };

  const existing = await query(
    `SELECT id, status FROM job_alert_events
     WHERE tenant_id = $1::uuid AND opportunity_kind = $2 AND opportunity_id = $3::uuid`,
    [tenantId, kind, opportunityId],
  );
  const row = existing.rows[0];
  if (row && row.status !== 'armed') return { action: 'skip', reason: 'already_known' };

  if (approvedAt && new Date(approvedAt) < activatedAt) {
    await recordSkipped({ tenantId, kind, opportunityId, reason: 'approved_before_activation', armedEventId: row?.id });
    return { action: 'skip', reason: 'approved_before_activation' };
  }

  if (!row) {
    const appeared = newnessAt ? new Date(newnessAt) : null;
    if (!appeared || appeared < activatedAt) {
      await recordSkipped({ tenantId, kind, opportunityId, reason: 'predates_activation' });
      return { action: 'skip', reason: 'predates_activation' };
    }
  }

  const evidence = await findPriorVisibilityEvidence({ kind, opportunityId, tenantId, jobType, title, approvedAt });
  if (evidence.found) {
    await recordSkipped({
      tenantId, kind, opportunityId, reason: `prior_visibility_evidence:${evidence.source}`, armedEventId: row?.id,
    });
    return { action: 'skip', reason: 'prior_visibility_evidence' };
  }

  const claimed = row
    ? await query(
      `UPDATE job_alert_events SET status = 'processing'
       WHERE id = $1::uuid AND status = 'armed' RETURNING id`,
      [row.id],
    )
    : await query(
      `INSERT INTO job_alert_events (tenant_id, opportunity_kind, opportunity_id, source, status)
       VALUES ($1::uuid, $2, $3::uuid, 'approval', 'processing')
       ON CONFLICT (tenant_id, opportunity_kind, opportunity_id) DO NOTHING
       RETURNING id`,
      [tenantId, kind, opportunityId],
    );
  if (!claimed.rows[0]) return { action: 'skip', reason: 'lost_race' };
  return { action: 'proceed', eventId: String(claimed.rows[0].id) };
}
