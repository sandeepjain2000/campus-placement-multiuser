import { query } from '@/lib/db';
import { hasColumn } from '@/lib/migrationReady';
import { getCollegeOfferRules } from '@/lib/offerPlacementRules';
import { isAuthoritativeResumeUrl, resolveStudentResumeUrl } from '@/lib/studentResumeUrl';
import { getStudentCvApplyState } from '@/lib/studentCv';
import {
  STUDENT_PLACEMENT_LOCKED_APPLY_MESSAGE,
  STUDENT_RESUME_REQUIRED_APPLY_MESSAGE,
} from '@/lib/studentApplyMessages';

export { STUDENT_PLACEMENT_LOCKED_APPLY_MESSAGE, STUDENT_RESUME_REQUIRED_APPLY_MESSAGE };

const PLACEMENT_STATUS_LOCK = new Set(['placed', 'opted_out', 'higher_studies']);

const PLACEMENT_STATUS_MESSAGES = {
  placed: STUDENT_PLACEMENT_LOCKED_APPLY_MESSAGE,
  opted_out: 'Your profile is marked as opted out of campus placement, so new applications are disabled.',
  higher_studies: 'Your profile is marked for higher studies, so new placement applications are disabled.',
};

async function queryStudentProfileRow(studentId) {
  try {
    return await query(
      `SELECT placement_status, tenant_id, COALESCE(is_alumni, false) AS is_alumni
       FROM student_profiles WHERE id = $1::uuid LIMIT 1`,
      [studentId],
    );
  } catch (e) {
    if (e?.code === '42703' && String(e?.message || '').includes('is_alumni')) {
      return query(
        `SELECT placement_status, tenant_id, false AS is_alumni
         FROM student_profiles WHERE id = $1::uuid LIMIT 1`,
        [studentId],
      );
    }
    throw e;
  }
}

/**
 * Whether the student has a real resume (profile primary or authoritative resume document).
 */
export async function getStudentResumeApplyState(studentId) {
  return getStudentCvApplyState(studentId);
}

/** @returns {{ ok: true } | { ok: false, error: string }} */
export async function assertStudentResumeForApply(studentId) {
  const { hasResume } = await getStudentResumeApplyState(studentId);
  if (!hasResume) {
    return { ok: false, error: STUDENT_RESUME_REQUIRED_APPLY_MESSAGE };
  }
  return { ok: true };
}

/**
 * Whether the student is locked from new placement applications (accepted offer / placed status).
 * @returns {Promise<{ locked: boolean, reason?: string }>}
 */
export async function getStudentPlacementApplyLock(studentId, tenantId = null) {
  if (!studentId) return { locked: false };

  const profileRes = await queryStudentProfileRow(studentId);
  const row = profileRes.rows[0];
  if (!row) return { locked: false };
  if (row.is_alumni) return { locked: false };

  const status = String(row.placement_status || '').trim().toLowerCase();
  if (PLACEMENT_STATUS_LOCK.has(status)) {
    return { locked: true, reason: PLACEMENT_STATUS_MESSAGES[status] || STUDENT_PLACEMENT_LOCKED_APPLY_MESSAGE };
  }

  const effectiveTenantId = tenantId || row.tenant_id;
  const { maxOffers } = await getCollegeOfferRules(effectiveTenantId);
  let acceptedRes;
  try {
    acceptedRes = await query(
      `SELECT COUNT(*)::int AS n FROM offers
       WHERE student_id = $1::uuid AND LOWER(TRIM(status)) = 'accepted'
         AND COALESCE(is_deleted, false) = false`,
      [studentId],
    );
  } catch (e) {
    if (e?.code !== '42703' || !String(e?.message || '').includes('is_deleted')) throw e;
    acceptedRes = await query(
      `SELECT COUNT(*)::int AS n FROM offers
       WHERE student_id = $1::uuid AND LOWER(TRIM(status)) = 'accepted'`,
      [studentId],
    );
  }
  const acceptedCount = acceptedRes.rows[0]?.n ?? 0;
  if (Number.isFinite(maxOffers) && maxOffers > 0 && acceptedCount >= maxOffers) {
    return { locked: true, reason: STUDENT_PLACEMENT_LOCKED_APPLY_MESSAGE };
  }

  return { locked: false };
}

/**
 * Combined resume + placement gate for browse/apply UIs and POST handlers.
 */
export async function getStudentApplyGate(studentId, tenantId = null) {
  const [resumeState, placementLock] = await Promise.all([
    getStudentResumeApplyState(studentId),
    getStudentPlacementApplyLock(studentId, tenantId),
  ]);

  const placementLocked = Boolean(placementLock.locked);
  const canApply = resumeState.hasResume && !placementLocked;
  let applyBlockedReason = null;
  if (placementLocked) applyBlockedReason = placementLock.reason || STUDENT_PLACEMENT_LOCKED_APPLY_MESSAGE;
  else if (!resumeState.hasResume) applyBlockedReason = STUDENT_RESUME_REQUIRED_APPLY_MESSAGE;

  return {
    hasResume: resumeState.hasResume,
    placementLocked,
    canApply,
    applyBlockedReason,
  };
}

/** @returns {{ ok: true } | { ok: false, error: string }} */
export async function assertStudentMayApplyToPlacement(studentId, tenantId = null) {
  const resumeGate = await assertStudentResumeForApply(studentId);
  if (!resumeGate.ok) return resumeGate;

  const lock = await getStudentPlacementApplyLock(studentId, tenantId);
  if (lock.locked) {
    return { ok: false, error: lock.reason || STUDENT_PLACEMENT_LOCKED_APPLY_MESSAGE };
  }
  return { ok: true };
}

/** Mark student placed after accepting an offer (idempotent). */
export async function markStudentPlacedAfterOfferAccept(studentId) {
  if (!studentId) return;
  await query(
    `UPDATE student_profiles
     SET placement_status = 'placed', updated_at = NOW()
     WHERE id = $1::uuid AND COALESCE(LOWER(TRIM(placement_status)), 'unplaced') = 'unplaced'`,
    [studentId],
  );
}

/**
 * Placement lock for many students in a fixed number of queries. Same rules as
 * `getStudentPlacementApplyLock`: alumni are never locked; `placed`, `opted_out` and `higher_studies`
 * lock; otherwise accepted, non-deleted offers at or above the college maximum
 * (`college_settings.max_offers_per_student`, default 1, taken from the student's own campus) lock.
 * Used by Instant Job Alerts recipient selection.
 *
 * @param {{ studentId: string, placementStatus?: string | null, tenantId?: string | null, isAlumni?: boolean }[]} students
 * @param {string | null} [fallbackTenantId] campus used when a profile has no tenant
 * @returns {Promise<Map<string, boolean>>} student id to locked
 */
export async function loadStudentPlacementLocksBulk(students, fallbackTenantId = null) {
  const locks = new Map();
  const list = Array.isArray(students) ? students : [];
  const needOffers = [];
  for (const s of list) {
    const id = String(s.studentId);
    if (s.isAlumni) {
      locks.set(id, false);
      continue;
    }
    const status = String(s.placementStatus || '').trim().toLowerCase();
    if (PLACEMENT_STATUS_LOCK.has(status)) {
      locks.set(id, true);
      continue;
    }
    locks.set(id, false);
    needOffers.push(s);
  }
  if (!needOffers.length) return locks;

  const deletedClause = (await hasColumn('offers', 'is_deleted')) ? 'AND COALESCE(is_deleted, false) = false' : '';
  const accepted = await query(
    `SELECT student_id, COUNT(*)::int AS n FROM offers
     WHERE student_id = ANY($1::uuid[]) AND LOWER(TRIM(status)) = 'accepted' ${deletedClause}
     GROUP BY student_id`,
    [needOffers.map((s) => String(s.studentId))],
  );
  const acceptedBy = new Map(accepted.rows.map((r) => [String(r.student_id), r.n]));

  const tenantIds = [...new Set(needOffers.map((s) => s.tenantId || fallbackTenantId).filter(Boolean).map(String))];
  const maxByTenant = new Map();
  if (tenantIds.length) {
    const rules = await query(
      `SELECT tenant_id, max_offers_per_student FROM college_settings WHERE tenant_id = ANY($1::uuid[])`,
      [tenantIds],
    );
    for (const r of rules.rows) {
      maxByTenant.set(String(r.tenant_id), Math.max(1, Number(r.max_offers_per_student ?? 1)));
    }
  }

  for (const s of needOffers) {
    const tenant = s.tenantId || fallbackTenantId;
    // Same default as getCollegeOfferRules: no tenant or no settings row means a maximum of 1.
    const maxOffers = tenant ? (maxByTenant.get(String(tenant)) ?? 1) : 1;
    const count = acceptedBy.get(String(s.studentId)) ?? 0;
    if (Number.isFinite(maxOffers) && maxOffers > 0 && count >= maxOffers) {
      locks.set(String(s.studentId), true);
    }
  }
  return locks;
}
