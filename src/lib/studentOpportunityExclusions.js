/**
 * Student Not interested exclusions.
 * One row hides one drive or one posting for one student. Employer and title are never keys.
 * Listing uses application and draft records, not only a hasApplied flag on the mapped row.
 */

import { query } from '@/lib/db';
import {
  hasColumn,
  jobPostingNotDeletedSql,
  jobVisibilityCollegeApprovedSql,
  placementDriveNotDeletedSql,
} from '@/lib/migrationReady';
import { studentListedJobPostingSql } from '@/lib/studentOpportunityQuery';
import { uuidInClause } from '@/lib/sqlPlaceholders';
import { ALUMNI_JOB_TYPES } from '@/lib/studentAlumni';

export const EXCLUSION_KINDS = ['drive', 'internship', 'job', 'project', 'hackathon'];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const KIND_JOB_TYPES = {
  internship: ['internship'],
  job: ALUMNI_JOB_TYPES,
  project: ['short_project'],
  hackathon: ['hackathon'],
};

export const EXCLUSION_UNAVAILABLE = 'Not interested is not available yet.';
export const EXCLUSION_NOT_FOUND = 'Opportunity not found.';
export const EXCLUSION_BLOCKED = 'This opportunity already has an application or a saved draft.';

let tablePresentCache = null;
let draftsPresentCache = null;

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function isExclusionKind(kind) {
  return EXCLUSION_KINDS.includes(kind);
}

export function jobTypesForKind(kind) {
  return KIND_JOB_TYPES[kind] || [];
}

export function resetExclusionTableCache() {
  tablePresentCache = null;
  draftsPresentCache = null;
}

export async function exclusionsTablePresent() {
  if (tablePresentCache === true) return true;
  try {
    const result = await query(`SELECT to_regclass('public.student_opportunity_exclusions') IS NOT NULL AS present`);
    const present = result.rows?.[0]?.present === true;
    if (present) tablePresentCache = true;
    return present;
  } catch {
    return false;
  }
}

export function exclusionIsActive({ excluded, hasApplication, hasDraft }) {
  return Boolean(excluded) && !hasApplication && !hasDraft;
}

function idOf(row) {
  return String(row?.id || '');
}

/**
 * Split listed rows into the normal browse list and the hidden list.
 * An exclusion is inactive when this student already has an application or a draft.
 */
export function splitExcludedRows(rows, { excludedIds, appliedIds, draftIds }) {
  const excluded = excludedIds instanceof Set ? excludedIds : new Set(excludedIds || []);
  const applied = appliedIds instanceof Set ? appliedIds : new Set(appliedIds || []);
  const drafts = draftIds instanceof Set ? draftIds : new Set(draftIds || []);
  const visible = [];
  const hidden = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = idOf(row);
    const hasApplication = applied.has(id) || Boolean(row?.hasApplied) || Boolean(row?.applicationStatus);
    const hasDraft = drafts.has(id) || Boolean(row?.hasDraft);
    const marked = { ...row, hasDraft: drafts.has(id) || Boolean(row?.hasDraft) };
    if (exclusionIsActive({ excluded: excluded.has(id), hasApplication, hasDraft })) hidden.push(marked);
    else visible.push(marked);
  }
  return { visible, hidden };
}

export function takeDiscoveryRows(rows, hiddenIds, limit = 3) {
  const hidden = hiddenIds instanceof Set ? hiddenIds : new Set(hiddenIds || []);
  return (Array.isArray(rows) ? rows : []).filter((row) => !hidden.has(idOf(row))).slice(0, limit);
}

async function draftsTablePresent() {
  if (draftsPresentCache === true) return true;
  try {
    const result = await query(`SELECT to_regclass('public.student_application_drafts') IS NOT NULL AS present`);
    const present = result.rows?.[0]?.present === true;
    if (present) draftsPresentCache = true;
    return present;
  } catch {
    return false;
  }
}

export async function loadStudentExclusionState(studentId) {
  const empty = {
    available: false,
    driveIds: new Set(),
    jobIds: new Set(),
    draftDriveIds: new Set(),
    draftJobIds: new Set(),
  };
  if (!studentId || !(await exclusionsTablePresent())) return empty;

  const exclusions = await query(
    `SELECT drive_id, job_id
     FROM student_opportunity_exclusions
     WHERE student_id = $1::uuid`,
    [studentId],
  );
  const driveIds = new Set();
  const jobIds = new Set();
  for (const row of exclusions.rows || []) {
    if (row?.drive_id) driveIds.add(String(row.drive_id));
    if (row?.job_id) jobIds.add(String(row.job_id));
  }

  const draftDriveIds = new Set();
  const draftJobIds = new Set();
  if (await draftsTablePresent()) {
    const drafts = await query(
      `SELECT drive_id, job_id
       FROM student_application_drafts
       WHERE student_id = $1::uuid`,
      [studentId],
    );
    for (const row of drafts.rows || []) {
      if (row?.drive_id) draftDriveIds.add(String(row.drive_id));
      if (row?.job_id) draftJobIds.add(String(row.job_id));
    }
  }

  return { available: true, driveIds, jobIds, draftDriveIds, draftJobIds };
}

/**
 * A hide is blocked by the application row itself, including rejected,
 * withdrawn and soft-deleted withdrawn rows. A soft-deleted row that is not
 * withdrawn can be restored by reapplying, so it does not block hide.
 */
async function applicationBlocksHideSql(alias, table) {
  const hasDeleted = await hasColumn(table, 'is_deleted');
  if (!hasDeleted) return '';
  return `AND (
    COALESCE(${alias}.is_deleted, false) = false
    OR LOWER(TRIM(COALESCE(${alias}.status, ''))) = 'withdrawn'
  )`;
}

export async function loadStudentApplicationRecordIds(studentId) {
  const driveIds = new Set();
  const jobIds = new Set();
  if (!studentId) return { driveIds, jobIds };

  const driveClause = await applicationBlocksHideSql('a', 'applications');
  const drives = await query(
    `SELECT a.drive_id AS id
     FROM applications a
     WHERE a.student_id = $1::uuid
       AND a.drive_id IS NOT NULL
       ${driveClause}`,
    [studentId],
  );
  for (const row of drives.rows || []) {
    if (row?.id) driveIds.add(String(row.id));
  }

  const jobClause = await applicationBlocksHideSql('pa', 'program_applications');
  const jobs = await query(
    `SELECT pa.job_id AS id
     FROM program_applications pa
     WHERE pa.student_id = $1::uuid
       AND pa.job_id IS NOT NULL
       ${jobClause}`,
    [studentId],
  );
  for (const row of jobs.rows || []) {
    if (row?.id) jobIds.add(String(row.id));
  }
  return { driveIds, jobIds };
}

export function markApplicationRecords(rows, recordIds) {
  const ids = recordIds instanceof Set ? recordIds : new Set(recordIds || []);
  return (rows || []).map((row) => (
    ids.has(String(row?.id || '')) ? { ...row, hasApplicationRecord: true } : row
  ));
}

export async function loadActiveHiddenDiscoveryIds(studentId, audience) {
  if (!studentId || !(await exclusionsTablePresent())) return [];
  const paBlocks = await applicationBlocksHideSql('pa', 'program_applications');
  const appBlocks = await applicationBlocksHideSql('a', 'applications');
  const drafts = await draftsTablePresent();
  if (audience === 'alumni') {
    const draftClause = drafts
      ? `AND NOT EXISTS (
           SELECT 1 FROM student_application_drafts dft
           WHERE dft.student_id = e.student_id AND dft.job_id = e.job_id
         )`
      : '';
    const result = await query(
      `SELECT e.job_id AS id
       FROM student_opportunity_exclusions e
       WHERE e.student_id = $1::uuid
         AND e.job_id IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM program_applications pa
           WHERE pa.student_id = e.student_id AND pa.job_id = e.job_id
             ${paBlocks}
         )
         ${draftClause}`,
      [studentId],
    );
    return (result.rows || []).map((row) => String(row.id)).filter(Boolean);
  }

  const draftClause = drafts
    ? `AND NOT EXISTS (
         SELECT 1 FROM student_application_drafts dft
         WHERE dft.student_id = e.student_id AND dft.drive_id = e.drive_id
       )`
    : '';
  const result = await query(
    `SELECT e.drive_id AS id
     FROM student_opportunity_exclusions e
     WHERE e.student_id = $1::uuid
       AND e.drive_id IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM applications a
         WHERE a.student_id = e.student_id AND a.drive_id = e.drive_id
           ${appBlocks}
       )
       ${draftClause}`,
    [studentId],
  );
  return (result.rows || []).map((row) => String(row.id)).filter(Boolean);
}

export async function studentHasApplication({ studentId, driveId = null, jobId = null }) {
  if (!studentId) return false;
  if (driveId) {
    const blocks = await applicationBlocksHideSql('a', 'applications');
    const result = await query(
      `SELECT 1
       FROM applications a
       WHERE a.student_id = $1::uuid AND a.drive_id = $2::uuid
         ${blocks}
       LIMIT 1`,
      [studentId, driveId],
    );
    return Boolean(result.rows?.length);
  }
  if (jobId) {
    const blocks = await applicationBlocksHideSql('pa', 'program_applications');
    const result = await query(
      `SELECT 1
       FROM program_applications pa
       WHERE pa.student_id = $1::uuid AND pa.job_id = $2::uuid
         ${blocks}
       LIMIT 1`,
      [studentId, jobId],
    );
    return Boolean(result.rows?.length);
  }
  return false;
}

export async function studentHasDraft({ studentId, driveId = null, jobId = null }) {
  if (!studentId || !(await draftsTablePresent())) return false;
  if (driveId) {
    const result = await query(
      `SELECT 1 FROM student_application_drafts
       WHERE student_id = $1::uuid AND drive_id = $2::uuid
       LIMIT 1`,
      [studentId, driveId],
    );
    return Boolean(result.rows?.length);
  }
  if (jobId) {
    const result = await query(
      `SELECT 1 FROM student_application_drafts
       WHERE student_id = $1::uuid AND job_id = $2::uuid
       LIMIT 1`,
      [studentId, jobId],
    );
    return Boolean(result.rows?.length);
  }
  return false;
}

export async function opportunityVisibleToStudent({ kind, opportunityId, tenantIds }) {
  if (!isExclusionKind(kind) || !isUuid(opportunityId) || !tenantIds?.length) return false;
  if (kind === 'drive') {
    const deleted = await placementDriveNotDeletedSql('d');
    const { sql, params } = uuidInClause(tenantIds, 2);
    const result = await query(
      `SELECT d.id
       FROM placement_drives d
       WHERE d.id = $1::uuid
         AND d.tenant_id IN (${sql})
         AND d.status IN ('approved', 'scheduled')
         ${deleted}
       LIMIT 1`,
      [opportunityId, ...params],
    );
    return Boolean(result.rows?.length);
  }

  const types = jobTypesForKind(kind);
  const listed = studentListedJobPostingSql('jp');
  const deleted = await jobPostingNotDeletedSql('jp');
  const approved = await jobVisibilityCollegeApprovedSql();
  const { sql, params } = uuidInClause(tenantIds, 3);
  const result = await query(
    `SELECT jp.id
     FROM job_postings jp
     WHERE jp.id = $1::uuid
       AND jp.job_type = ANY($2::text[])
       AND ${listed}
       ${deleted}
       AND EXISTS (
         SELECT 1
         FROM job_posting_visibility jpv
         INNER JOIN employer_approvals ea
           ON ea.employer_id = jp.employer_id
          AND ea.tenant_id = jpv.tenant_id
          AND ea.status = 'approved'
         WHERE jpv.job_id = jp.id
           AND jpv.tenant_id IN (${sql})
           ${approved}
       )
     LIMIT 1`,
    [opportunityId, types, ...params],
  );
  return Boolean(result.rows?.length);
}

export async function insertExclusion({ studentId, kind, opportunityId }) {
  const driveId = kind === 'drive' ? opportunityId : null;
  const jobId = kind === 'drive' ? null : opportunityId;
  const conflict = kind === 'drive' ? '(student_id, drive_id)' : '(student_id, job_id)';
  await query(
    `INSERT INTO student_opportunity_exclusions (student_id, opportunity_kind, drive_id, job_id)
     VALUES ($1::uuid, $2, $3::uuid, $4::uuid)
     ON CONFLICT ${conflict} DO NOTHING`,
    [studentId, kind, driveId, jobId],
  );
}

export async function deleteExclusion({ studentId, kind, opportunityId }) {
  if (kind === 'drive') {
    await query(
      `DELETE FROM student_opportunity_exclusions
       WHERE student_id = $1::uuid AND drive_id = $2::uuid`,
      [studentId, opportunityId],
    );
    return;
  }
  await query(
    `DELETE FROM student_opportunity_exclusions
     WHERE student_id = $1::uuid AND job_id = $2::uuid`,
    [studentId, opportunityId],
  );
}

/** Best effort. Never throws, so apply or draft save cannot fail because of exclusion cleanup. */
export async function clearExclusionAfterSuccess({ studentId, driveId = null, jobId = null }) {
  if (!studentId || (!driveId && !jobId)) return;
  try {
    if (!(await exclusionsTablePresent())) return;
    if (driveId) {
      await query(
        `DELETE FROM student_opportunity_exclusions
         WHERE student_id = $1::uuid AND drive_id = $2::uuid`,
        [studentId, driveId],
      );
      return;
    }
    await query(
      `DELETE FROM student_opportunity_exclusions
       WHERE student_id = $1::uuid AND job_id = $2::uuid`,
      [studentId, jobId],
    );
  } catch (err) {
    console.error('clearExclusionAfterSuccess failed (ignored)', err?.message || err);
  }
}

/**
 * Students, out of a candidate list, who must not be alerted about one opportunity because the listing
 * would already treat it as theirs: a Not interested mark, a saved draft, or an application record under
 * the listing's own definition (`applicationBlocksHideSql`: not soft-deleted, or soft-deleted and
 * withdrawn). Fixed number of queries, whatever the number of candidates. Used by Instant Job Alerts.
 *
 * @param {{ kind: 'drive' | 'job', opportunityId: string, studentIds: string[] }} params
 * @returns {Promise<Set<string>>} student ids to leave out
 */
export async function loadStudentsWithOpportunityRecordsBulk({ kind, opportunityId, studentIds }) {
  const out = new Set();
  const ids = [...new Set((studentIds || []).filter(Boolean).map(String))];
  if (!ids.length || !opportunityId) return out;
  const column = kind === 'drive' ? 'drive_id' : 'job_id';

  if (await exclusionsTablePresent()) {
    const ex = await query(
      `SELECT student_id FROM student_opportunity_exclusions
       WHERE ${column} = $1::uuid AND student_id = ANY($2::uuid[])`,
      [opportunityId, ids],
    );
    for (const r of ex.rows) out.add(String(r.student_id));
    if (await draftsTablePresent()) {
      const dr = await query(
        `SELECT student_id FROM student_application_drafts
         WHERE ${column} = $1::uuid AND student_id = ANY($2::uuid[])`,
        [opportunityId, ids],
      );
      for (const r of dr.rows) out.add(String(r.student_id));
    }
  }

  const table = kind === 'drive' ? 'applications' : 'program_applications';
  const alias = kind === 'drive' ? 'a' : 'pa';
  const clause = await applicationBlocksHideSql(alias, table);
  const apps = await query(
    `SELECT ${alias}.student_id FROM ${table} ${alias}
     WHERE ${alias}.${column} = $1::uuid AND ${alias}.student_id = ANY($2::uuid[]) ${clause}`,
    [opportunityId, ids],
  );
  for (const r of apps.rows) out.add(String(r.student_id));
  return out;
}
