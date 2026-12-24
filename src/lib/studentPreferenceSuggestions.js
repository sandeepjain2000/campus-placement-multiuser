/**
 * Authorised listing titles and locations for Preferences suggestions.
 * Uses the same published / approved visibility rules as student browse.
 */

import { query } from '@/lib/db';
import {
  jobPostingNotDeletedSql,
  jobVisibilityCollegeApprovedSql,
} from '@/lib/migrationReady';
import { studentListedJobPostingSql } from '@/lib/studentOpportunityQuery';
import { uuidInClause } from '@/lib/sqlPlaceholders';
import { ALUMNI_JOB_TYPES } from '@/lib/studentAlumni';
import { buildLocationSuggestions, buildTitleSuggestions } from '@/lib/studentJobPreferences';

function collectTitles(rows, key) {
  const out = [];
  for (const row of rows || []) {
    const value = String(row?.[key] || '').trim();
    if (value) out.push(value);
  }
  return out;
}

function collectLocations(rows) {
  const out = [];
  for (const row of rows || []) {
    const list = Array.isArray(row?.locations) ? row.locations : [];
    for (const item of list) {
      const value = String(item || '').trim();
      if (value) out.push(value);
    }
  }
  return out;
}

async function loadVisiblePostingRows(tenantIds, types) {
  if (!tenantIds.length || !types.length) return [];
  const listedSql = studentListedJobPostingSql('jp');
  const jpNotDeletedSql = await jobPostingNotDeletedSql('jp');
  const collegeApprovedSql = await jobVisibilityCollegeApprovedSql();
  const { sql: tenantInSql, params } = uuidInClause(tenantIds, 1);
  const result = await query(
    `SELECT DISTINCT jp.title, jp.locations
     FROM job_postings jp
     WHERE jp.job_type = ANY($${params.length + 1}::text[])
       ${jpNotDeletedSql}
       AND ${listedSql}
       AND EXISTS (
         SELECT 1
         FROM job_posting_visibility jpv
         INNER JOIN employer_approvals ea
           ON ea.employer_id = jp.employer_id
          AND ea.tenant_id = jpv.tenant_id
          AND ea.status = 'approved'
         WHERE jpv.job_id = jp.id
           AND jpv.tenant_id IN (${tenantInSql})
           ${collegeApprovedSql}
       )
     LIMIT 200`,
    [...params, types],
  );
  return result.rows;
}

async function loadVisibleDriveRows(tenantId) {
  if (!tenantId) return [];
  try {
    const result = await query(
      `SELECT d.title, d.locations
       FROM placement_drives d
       WHERE d.tenant_id = $1::uuid
         AND d.status IN ('approved', 'scheduled')
         AND COALESCE(d.is_deleted, false) = false
       LIMIT 200`,
      [tenantId],
    );
    return result.rows;
  } catch (error) {
    if (error?.code === '42703') {
      const result = await query(
        `SELECT d.title
         FROM placement_drives d
         WHERE d.tenant_id = $1::uuid
           AND d.status IN ('approved', 'scheduled')
         LIMIT 200`,
        [tenantId],
      );
      return result.rows;
    }
    throw error;
  }
}

export async function loadStudentPreferenceSuggestions({ tenantIds, tenantId, isAlumni, canBrowse }) {
  if (!canBrowse) {
    return {
      titles: buildTitleSuggestions([]),
      locations: buildLocationSuggestions([]),
    };
  }
  if (isAlumni) {
    const rows = await loadVisiblePostingRows(tenantIds, ALUMNI_JOB_TYPES);
    return {
      titles: buildTitleSuggestions(collectTitles(rows, 'title')),
      locations: buildLocationSuggestions(collectLocations(rows)),
    };
  }
  const [programs, drives] = await Promise.all([
    loadVisiblePostingRows(tenantIds, ['internship', 'short_project', 'hackathon']),
    loadVisibleDriveRows(tenantId),
  ]);
  return {
    titles: buildTitleSuggestions([...collectTitles(programs, 'title'), ...collectTitles(drives, 'title')]),
    locations: buildLocationSuggestions([...collectLocations(programs), ...collectLocations(drives)]),
  };
}

export async function loadCollegePreferenceSuggestions(tenantId) {
  const [programs, drives] = await Promise.all([
    loadVisiblePostingRows(tenantId ? [tenantId] : [], [
      'internship',
      'short_project',
      'hackathon',
      ...ALUMNI_JOB_TYPES,
    ]),
    loadVisibleDriveRows(tenantId),
  ]);
  return {
    titles: buildTitleSuggestions([...collectTitles(programs, 'title'), ...collectTitles(drives, 'title')]),
    locations: buildLocationSuggestions([...collectLocations(programs), ...collectLocations(drives)]),
  };
}
