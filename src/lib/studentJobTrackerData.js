/**
 * Job Tracker: read-only data assembly for GET /api/student/job-tracker.
 *
 * The only write is closing applications whose linked offer was declined, expired or revoked.
 * Applications are read exactly as the existing My Applications lists read them
 * (through student_profiles.user_id, same soft-delete clauses). Offers and PPO are read once per
 * student and matched in memory. Drafts come from student_application_drafts.
 * Classification lives in studentJobTracker.js (pure, unit-tested).
 */

import { query } from '@/lib/db';
import { getApplyBlockReason, postingEligibilityFromJobRow } from '@/lib/getApplyBlockReason';
import { driveEligibilityOpportunity } from '@/lib/placementDriveJobFields';
import { validateDriveDateForApply, toDateOnlyString } from '@/lib/dateOnly';
import { assertStudentMayApplyToInternship } from '@/lib/internshipPlacementRules';
import { hasColumn, programApplicationNotDeletedSql } from '@/lib/migrationReady';
import { AND_APP_NOT_DELETED, AND_DRIVE_NOT_DELETED, AND_OFFER_NOT_DELETED } from '@/lib/softDeleteSql';
import { loadStudentApplyProfile } from '@/lib/studentApplyProfile';
import { ALUMNI_JOB_TYPES, CAMPUS_PROGRAM_JOB_TYPES, isAlumniJobType } from '@/lib/studentAlumni';
import {
  driveEmployerCandidateWithdrawnSql,
  driveHiringResultSql,
  programEmployerCandidateWithdrawnSql,
  programHiringResultSql,
  studentApplicationOutcome,
} from '@/lib/applicationOutcome';
import { reconcileApplicationsWithOffersForStudent } from '@/lib/applicationOutcomeSync';
import {
  classifyTrackerView,
  computeActionRequired,
  countTrackerItems,
  deriveWithdrawalOrigin,
  resolveTrackerOfferState,
  trackerLinksFor,
  trackerOpeningType,
} from '@/lib/studentJobTracker';

const DRIVE_OPEN_STATUSES = ['approved', 'scheduled'];

function iso(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Missing optional table or column: degrade instead of failing the whole page. */
function isMissingObject(err) {
  return err?.code === '42P01' || err?.code === '42703';
}

async function loadDriveApplications(userId) {
  const driveSql = (hiringSql) =>
    `SELECT a.id, a.drive_id, a.status, a.notes, a.current_round, a.applied_at, a.withdrawal_reason,
            ${hiringSql} AS hiring_result,
            d.title AS role, d.status AS opening_status, d.drive_date, d.drive_type, d.venue,
            ep.company_name, ep.website
     FROM applications a
     JOIN student_profiles sp ON sp.id = a.student_id
     JOIN placement_drives d ON d.id = a.drive_id
     JOIN employer_profiles ep ON ep.id = d.employer_id
     WHERE sp.user_id = $1::uuid
       ${AND_APP_NOT_DELETED}
       ${AND_DRIVE_NOT_DELETED}
     ORDER BY a.applied_at DESC`;
  try {
    const res = await query(driveSql(driveHiringResultSql('a')), [userId]);
    return res.rows;
  } catch (err) {
    if (!isMissingObject(err)) throw err;
    const res = await query(driveSql('NULL::text'), [userId]);
    return res.rows;
  }
}

async function loadProgramApplications(userId, types) {
  const paNotDeletedSql = await programApplicationNotDeletedSql('pa');
  const programSql = (hiringSql) =>
    `SELECT pa.id, pa.status, pa.applied_at, pa.notes,
            ${hiringSql} AS hiring_result,
            jp.id AS job_id, jp.title, jp.job_type, jp.status AS opening_status,
            ep.company_name, ep.website
     FROM program_applications pa
     JOIN student_profiles sp ON sp.id = pa.student_id
     LEFT JOIN job_postings jp ON jp.id = pa.job_id
     LEFT JOIN employer_profiles ep ON ep.id = jp.employer_id
     WHERE sp.user_id = $1::uuid
       AND (jp.id IS NULL OR jp.job_type = ANY($2::text[]))
       ${paNotDeletedSql}
     ORDER BY pa.applied_at DESC`;
  try {
    const res = await query(programSql(programHiringResultSql('pa')), [userId, types]);
    return res.rows;
  } catch (err) {
    if (!isMissingObject(err)) throw err;
    const res = await query(programSql('NULL::text'), [userId, types]);
    return res.rows;
  }
}

/**
 * One query for all of the student's offers (offers.application_id has no index; student_id does).
 * Returns null when offers cannot be read, so the page still loads.
 */
async function loadOffers(userId, isAlumni = false) {
  const alumniClause = isAlumni
    ? `AND o.application_id IS NULL AND o.drive_id IS NULL AND EXISTS (
         SELECT 1 FROM program_applications alumni_offer_pa
         JOIN job_postings alumni_offer_jp ON alumni_offer_jp.id = alumni_offer_pa.job_id
         WHERE alumni_offer_pa.id = o.program_application_id
           AND alumni_offer_jp.job_type IN ('full_time', 'contract')
       )`
    : '';
  const run = (withLatest) =>
    query(
      `SELECT o.id, o.status, o.deadline, o.application_id, o.program_application_id, o.drive_id,
              o.created_at${withLatest ? ', o.is_latest' : ''}
       FROM offers o
       JOIN student_profiles sp ON sp.id = o.student_id
       WHERE sp.user_id = $1::uuid
         ${alumniClause}
         ${AND_OFFER_NOT_DELETED}`,
      [userId],
    );
  let res;
  try {
    res = await run(true);
  } catch (err) {
    if (!isMissingObject(err)) throw err;
    try {
      res = await run(false); // older databases have no is_latest
    } catch (err2) {
      if (!isMissingObject(err2)) throw err2;
      return null;
    }
  }
  return res.rows.map((r) => ({
    id: String(r.id),
    status: r.status,
    deadline: r.deadline,
    applicationId: r.application_id ? String(r.application_id) : null,
    programApplicationId: r.program_application_id ? String(r.program_application_id) : null,
    driveId: r.drive_id ? String(r.drive_id) : null,
    createdAt: r.created_at,
    isLatest: r.is_latest ?? null,
  }));
}

async function loadPpoByProgramApplication(userId) {
  try {
    const res = await query(
      `SELECT ip.program_application_id, ip.status
       FROM internship_ppo ip
       JOIN program_applications pa ON pa.id = ip.program_application_id
       JOIN student_profiles sp ON sp.id = pa.student_id
       WHERE sp.user_id = $1::uuid
         AND ip.status <> 'revoked'`,
      [userId],
    );
    return new Map(res.rows.map((r) => [String(r.program_application_id), r.status]));
  } catch (err) {
    if (isMissingObject(err)) return new Map();
    throw err;
  }
}

/** Round time and venue for drive applications that are in an interview stage. Optional; degrades to none. */
async function loadRoundInfo(driveRows) {
  const wanted = driveRows.filter((r) => ['shortlisted', 'in_progress'].includes(String(r.status).toLowerCase()));
  const driveIds = [...new Set(wanted.map((r) => String(r.drive_id)))];
  const info = new Map();
  if (!driveIds.length) return info;
  try {
    const res = await query(
      `SELECT dr.drive_id, dr.round_number, dr.start_time, dr.venue
       FROM drive_rounds dr
       WHERE dr.drive_id = ANY($1::uuid[])
       ORDER BY dr.drive_id, dr.round_number, dr.id`,
      [driveIds],
    );
    for (const r of res.rows) {
      const key = `${r.drive_id}:${r.round_number}`;
      if (!info.has(key)) info.set(key, r); // first row per (drive, round)
    }
  } catch (err) {
    if (!isMissingObject(err)) throw err;
  }
  return info;
}

const DRIVE_ELIGIBILITY_COLUMNS = ['min_cgpa', 'max_backlogs', 'eligible_branches', 'batch_year', 'application_deadline'];

/** Eligibility columns for drive drafts; each one is optional on older databases. */
async function loadDriveEligibility(driveIds) {
  const out = new Map();
  if (!driveIds.length) return out;
  const present = [];
  for (const col of DRIVE_ELIGIBILITY_COLUMNS) {
    if (await hasColumn('placement_drives', col)) present.push(`d.${col}`);
  }
  const res = await query(
    `SELECT d.id${present.length ? ', ' + present.join(', ') : ''}
     FROM placement_drives d WHERE d.id = ANY($1::uuid[])`,
    [driveIds],
  );
  for (const r of res.rows) out.set(String(r.id), r);
  return out;
}

async function loadDraftRows(userId, isAlumni, types) {
  try {
    const res = await query(
      `SELECT dft.id, dft.student_id, dft.drive_id, dft.job_id, dft.student_cv_id, dft.location_preference,
              dft.updated_at, sp.tenant_id AS student_tenant_id,
              d.title AS drive_title, d.status AS drive_status, d.drive_date,
              jp.title AS job_title, jp.job_type, jp.status AS job_status,
              jp.min_cgpa AS jp_min_cgpa, jp.max_backlogs AS jp_max_backlogs,
              jp.eligible_branches AS jp_eligible_branches, jp.batch_year AS jp_batch_year,
              jp.application_deadline AS jp_application_deadline,
              ep.company_name, ep.website
       FROM student_application_drafts dft
       JOIN student_profiles sp ON sp.id = dft.student_id
       LEFT JOIN placement_drives d ON d.id = dft.drive_id
       LEFT JOIN job_postings jp ON jp.id = dft.job_id
       LEFT JOIN employer_profiles ep ON ep.id = COALESCE(d.employer_id, jp.employer_id)
       WHERE sp.user_id = $1::uuid
         AND (dft.drive_id IS NULL OR COALESCE(d.is_deleted, false) = false)
         AND (dft.job_id IS NULL OR (COALESCE(jp.is_deleted, false) = false AND jp.job_type = ANY($2::text[])))
         AND NOT EXISTS (
           SELECT 1 FROM applications a
           WHERE a.student_id = dft.student_id AND a.drive_id = dft.drive_id AND COALESCE(a.is_deleted, false) = false
             AND NOT ${driveEmployerCandidateWithdrawnSql('a')})
         AND NOT EXISTS (
           SELECT 1 FROM program_applications pa
           LEFT JOIN job_postings jp_draft ON jp_draft.id = pa.job_id
           WHERE pa.student_id = dft.student_id AND pa.job_id = dft.job_id AND COALESCE(pa.is_deleted, false) = false
             AND NOT ${programEmployerCandidateWithdrawnSql('pa', 'jp_draft')})
       ORDER BY dft.updated_at DESC`,
      [userId, types],
    );
    // Alumni never use drives (the audience rule); ignore any drive draft left from an earlier account type.
    return isAlumni ? res.rows.filter((r) => !r.drive_id) : res.rows;
  } catch (err) {
    if (isMissingObject(err) && /employer_assessment/i.test(String(err?.message || ''))) {
      const fallback = sql
        .replace(driveEmployerCandidateWithdrawnSql('a'), 'false')
        .replace(programEmployerCandidateWithdrawnSql('pa', 'jp'), 'false');
      try {
        const fallbackRes = await query(fallback, params);
        return isAlumni ? fallbackRes.rows.filter((r) => !r.drive_id) : fallbackRes.rows;
      } catch (fallbackErr) {
        if (isMissingObject(fallbackErr)) return [];
        throw fallbackErr;
      }
    }
    if (isMissingObject(err)) return []; // migration 120 not applied yet
    throw err;
  }
}

/** Why a saved draft cannot be submitted right now (same rules the submit routes apply), or null. */
async function draftBlockReason({ row, profile, driveEligibility }) {
  if (row.drive_id) {
    const elig = driveEligibility.get(String(row.drive_id)) || {};
    const reason = getApplyBlockReason(
      driveEligibilityOpportunity({ ...elig, drive_status: row.drive_status }),
      profile,
      { openStatuses: DRIVE_OPEN_STATUSES, requireCvVerification: Boolean(profile.cvVerificationRequired) },
    );
    if (reason) return reason;
    const date = validateDriveDateForApply(toDateOnlyString(row.drive_date));
    return date.ok ? null : date.error;
  }

  const alumniJob = isAlumniJobType(row.job_type);
  const { opportunity } = postingEligibilityFromJobRow(
    alumniJob
      ? { status: row.job_status }
      : {
          status: row.job_status,
          min_cgpa: row.jp_min_cgpa,
          max_backlogs: row.jp_max_backlogs,
          eligible_branches: row.jp_eligible_branches,
          batch_year: row.jp_batch_year,
          application_deadline: row.jp_application_deadline,
        },
  );
  if (alumniJob) opportunity.applicationDeadline = row.jp_application_deadline ?? null;
  let internshipLocked = false;
  if (row.job_type === 'internship') {
    const gate = await assertStudentMayApplyToInternship(row.student_id, row.job_id);
    internshipLocked = !gate.ok;
  }
  return getApplyBlockReason(opportunity, profile, {
    skipCampusPlacementCriteria: alumniJob,
    requireCvVerification: row.job_type === 'internship' && Boolean(profile.cvVerificationRequired),
    internshipLocked,
  });
}

function sortItems(items) {
  const rank = (i) => (i.view === 'active' && i.stage === 'in_progress' ? 0 : 1);
  return [...items].sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    return String(b.appliedAt || '').localeCompare(String(a.appliedAt || ''));
  });
}

/**
 * @param {{ userId: string, isAlumni: boolean, now?: Date }} input
 */
export async function loadStudentJobTracker({ userId, isAlumni, now = new Date() }) {
  const types = isAlumni ? ALUMNI_JOB_TYPES : CAMPUS_PROGRAM_JOB_TYPES;
  try {
    const profile = await query(`SELECT id FROM student_profiles WHERE user_id = $1::uuid LIMIT 1`, [userId]);
    if (profile.rows[0]?.id) await reconcileApplicationsWithOffersForStudent(profile.rows[0].id);
  } catch (err) {
    console.error('offer outcome reconcile:', err?.message || err);
  }

  const [driveRows, programRows, offers, ppoByApplication, draftRows] = await Promise.all([
    isAlumni ? Promise.resolve([]) : loadDriveApplications(userId),
    loadProgramApplications(userId, types),
    loadOffers(userId, isAlumni),
    isAlumni ? Promise.resolve(new Map()) : loadPpoByProgramApplication(userId),
    loadDraftRows(userId, isAlumni, types),
  ]);
  const roundInfo = await loadRoundInfo(driveRows);

  const items = [];

  for (const r of driveRows) {
    const application = { kind: 'drive', id: String(r.id), driveId: String(r.drive_id), status: r.status, notes: r.notes };
    const offerResult = offers ? resolveTrackerOfferState(application, offers, now) : null;
    const legacyClosedOffer =
      String(r.status || '').toLowerCase() === 'selected' &&
      ['offer_declined', 'offer_expired', 'offer_revoked'].includes(offerResult?.state)
        ? offerResult.state
        : null;
    const outcome = studentApplicationOutcome({
      kind: 'drive',
      status: legacyClosedOffer ? 'withdrawn' : r.status,
      notes: r.notes,
      withdrawalReason: r.withdrawal_reason,
      hiringResult: r.hiring_result,
      openingStatus: r.opening_status,
      offerClosure: legacyClosedOffer,
    });
    const classified = classifyTrackerView(r.status);
    const offerClosed = outcome?.outcome === 'offer_declined' || outcome?.outcome === 'offer_expired' || outcome?.outcome === 'offer_revoked';
    const view = offerClosed ? 'outcomes' : classified.view;
    const stage = offerClosed ? 'not_selected' : classified.stage;
    const openingType = trackerOpeningType('drive');
    const round = roundInfo.get(`${r.drive_id}:${Number(r.current_round) > 0 ? r.current_round : 1}`);
    const interview =
      ['shortlisted', 'in_progress'].includes(String(r.status).toLowerCase()) && r.drive_date
        ? {
            date: toDateOnlyString(r.drive_date),
            time: round?.start_time ? String(round.start_time).slice(0, 5) : null,
            venue: round?.venue || r.venue || null,
            mode: r.drive_type || null,
          }
        : null;
    items.push({
      key: `drive:${r.id}`,
      kind: 'drive',
      id: String(r.id),
      openingType,
      title: r.role || 'Placement drive',
      company: r.company_name || 'Company unavailable',
      website: r.website || null,
      view,
      stage,
      status: r.status,
      currentRound: r.current_round ?? null,
      appliedAt: iso(r.applied_at),
      openingStatus: r.opening_status || null,
      offer: offerResult
        ? {
            id: offerResult.offer?.id ?? null,
            state: offerResult.state,
            deadline: iso(offerResult.offer?.deadline),
          }
        : null,
      ppo: null,
      interview,
      outcomeLabel: outcome?.label || null,
      outcomeAlert: outcome?.alert || null,
      canReapply: Boolean(outcome?.canReapply),
      withdrawalOrigin:
        view === 'withdrawn'
          ? deriveWithdrawalOrigin({
              kind: 'drive',
              withdrawalReason: r.withdrawal_reason,
              notes: r.notes,
              hiringResult: r.hiring_result,
              openingStatus: r.opening_status,
            })
          : null,
      draft: null,
      links: trackerLinksFor(openingType),
    });
  }

  for (const r of programRows) {
    const application = { kind: 'program', id: String(r.id), status: r.status, notes: r.notes };
    const offerResult = offers ? resolveTrackerOfferState(application, offers, now) : null;
    const legacyClosedOffer =
      String(r.status || '').toLowerCase() === 'selected' &&
      ['offer_declined', 'offer_expired', 'offer_revoked'].includes(offerResult?.state)
        ? offerResult.state
        : null;
    const outcome = studentApplicationOutcome({
      kind: 'program',
      status: legacyClosedOffer ? 'withdrawn' : r.status,
      notes: r.notes,
      hiringResult: r.hiring_result,
      openingStatus: r.opening_status,
      offerClosure: legacyClosedOffer,
    });
    const classified = classifyTrackerView(r.status);
    const offerClosed = outcome?.outcome === 'offer_declined' || outcome?.outcome === 'offer_expired' || outcome?.outcome === 'offer_revoked';
    const view = offerClosed ? 'outcomes' : classified.view;
    const stage = offerClosed ? 'not_selected' : classified.stage;
    const openingType = trackerOpeningType('program', r.job_type);
    items.push({
      key: `program:${r.id}`,
      kind: 'program',
      id: String(r.id),
      openingType,
      title: r.title || 'Role unavailable',
      company: r.company_name || 'Company unavailable',
      website: r.website || null,
      view,
      stage,
      status: r.status,
      currentRound: null,
      appliedAt: iso(r.applied_at),
      openingStatus: r.opening_status || null,
      offer: offerResult
        ? {
            id: offerResult.offer?.id ?? null,
            state: offerResult.state,
            deadline: iso(offerResult.offer?.deadline),
          }
        : null,
      ppo: ppoByApplication.has(String(r.id)) ? { status: ppoByApplication.get(String(r.id)) } : null,
      interview: null,
      outcomeLabel: outcome?.label || null,
      outcomeAlert: outcome?.alert || null,
      canReapply: Boolean(outcome?.canReapply),
      withdrawalOrigin:
        view === 'withdrawn'
          ? deriveWithdrawalOrigin({
              kind: 'program',
              notes: r.notes,
              openingStatus: r.opening_status,
              hiringResult: r.hiring_result,
            })
          : null,
      draft: null,
      links: trackerLinksFor(openingType),
    });
  }

  for (const item of items) {
    item.actionRequired = computeActionRequired({
      view: item.view,
      offerState: item.offer?.state ?? null,
      ppoStatus: item.ppo?.status ?? null,
    });
    if (item.offer) item.offer.actionRequired = item.offer.state === 'offer_pending' && item.actionRequired;
    if (item.ppo) item.ppo.actionRequired = computeActionRequired({ view: item.view, ppoStatus: item.ppo.status });
  }

  if (draftRows.length) {
    const profile = await loadStudentApplyProfile(draftRows[0].student_id, draftRows[0].student_tenant_id);
    const driveEligibility = await loadDriveEligibility(
      [...new Set(draftRows.filter((r) => r.drive_id).map((r) => String(r.drive_id)))],
    );
    for (const r of draftRows) {
      const isDrive = Boolean(r.drive_id);
      const openingType = trackerOpeningType(isDrive ? 'drive' : 'program', r.job_type);
      const blockReason = await draftBlockReason({ row: r, profile, driveEligibility });
      items.push({
        key: `draft:${r.id}`,
        kind: 'draft',
        id: String(r.id),
        openingType,
        title: (isDrive ? r.drive_title : r.job_title) || 'Opening unavailable',
        company: r.company_name || 'Company unavailable',
        website: r.website || null,
        view: 'incomplete',
        stage: null,
        status: null,
        currentRound: null,
        appliedAt: iso(r.updated_at), // saved date for drafts
        openingStatus: (isDrive ? r.drive_status : r.job_status) || null,
        offer: null,
        ppo: null,
        interview: null,
        withdrawalOrigin: null,
        actionRequired: false,
        draft: {
          driveId: r.drive_id ? String(r.drive_id) : null,
          jobId: r.job_id ? String(r.job_id) : null,
          cvId: r.student_cv_id ? String(r.student_cv_id) : null,
          locationPreference: r.location_preference || null,
          blockReason: blockReason || null,
        },
        links: trackerLinksFor(openingType),
      });
    }
  }

  const sorted = sortItems(items);
  return {
    audience: isAlumni ? 'alumni' : 'student',
    offersUnavailable: offers === null,
    counts: countTrackerItems(sorted),
    items: sorted,
  };
}
