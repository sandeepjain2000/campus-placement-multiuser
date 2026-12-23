import { applicationStatusFromHiringResult, normalizeHiringResult } from '@/lib/hiringResult';
import { syncPlacementDriveSelectedCount } from '@/lib/employerApplicationCounts';
import { AND_APP_NOT_DELETED, AND_DRIVE_NOT_DELETED, AND_JP_NOT_DELETED, AND_PA_NOT_DELETED } from '@/lib/softDeleteSql';
import { hiringResultNotesSql, notifyHiringResultOutcome } from '@/lib/applicationOutcomeSync';
import { EMPLOYER_CANDIDATE_DECLINE_MARKER, EMPLOYER_CANDIDATE_WITHDRAW_MARKER, OFFER_CLOSED_MARKERS } from '@/lib/applicationOutcome';
import { studentApplicationsHrefForType } from '@/lib/studentSelectionOffer';

function shouldAlertHiringOutcome(prev, nextStatus, hiringResult) {
  const notes = String(prev.notes || '');
  if (hiringResult === 'Decline') return !notes.includes(EMPLOYER_CANDIDATE_DECLINE_MARKER);
  if (hiringResult === 'Withdraw') {
    return String(prev.status || '') !== nextStatus || !notes.includes(EMPLOYER_CANDIDATE_WITHDRAW_MARKER);
  }
  return false;
}

function offerClosedSql(notesExpr) {
  return OFFER_CLOSED_MARKERS.map(
    (marker) => `POSITION('${marker.replace(/'/g, "''")}' IN COALESCE(${notesExpr}, '')) > 0`,
  ).join(' OR ');
}

/**
 * When employer sets hiring_result via assessment CSV / online update, mirror to application status
 * so student, employer pipeline, and college drive counts stay in sync.
 */
export async function syncApplicationStatusFromHiringResult(client, {
  employerId,
  applicationId,
  hiringResult,
  targetDriveId = null,
  targetJobId = null,
}, tracer = null) {
  const t = tracer || { log: () => {} };
  const nextStatus = applicationStatusFromHiringResult(hiringResult);
  t.log('syncApplicationStatusFromHiringResult', 'start', {
    hiringResult, nextStatus, applicationId, targetDriveId, targetJobId,
  });

  if (!nextStatus || !applicationId || !employerId) {
    t.log('syncApplicationStatusFromHiringResult', 'skipped', {
      reason: !nextStatus ? 'no_mapped_status' : !applicationId ? 'no_applicationId' : 'no_employerId',
    });
    return { synced: false };
  }

  const canonical = normalizeHiringResult(hiringResult);
  const driveNotesSql = hiringResultNotesSql('a.notes', canonical);
  const programNotesSql = hiringResultNotesSql('pa.notes', canonical);
  // A Select must not reopen an application that a declined, expired or revoked offer closed.
  const driveKeepClosed = nextStatus === 'selected' ? `AND NOT (${offerClosedSql('a.notes')})` : '';
  const programKeepClosed = nextStatus === 'selected' ? `AND NOT (${offerClosedSql('pa.notes')})` : '';
  // A student withdrawal stays final even if an employer later sets a hiring result.
  const driveKeepStudentWithdrawn = `AND NOT (a.status = 'withdrawn' AND COALESCE(TRIM(a.withdrawal_reason), '') <> '')`;
  const programKeepStudentWithdrawn = `AND NOT (pa.status = 'withdrawn' AND POSITION('Withdrawal Reason:' IN COALESCE(pa.notes, '')) > 0)`;

  if (targetDriveId) {
    t.log('syncApplicationStatusFromHiringResult', 'updating_drive_application', { applicationId, nextStatus });
    const before = await client.query(
      `SELECT a.status, a.notes, sp.user_id AS student_user_id, d.title AS role_title, ep.company_name
       FROM applications a
       JOIN placement_drives d ON d.id = a.drive_id
       JOIN student_profiles sp ON sp.id = a.student_id
       LEFT JOIN employer_profiles ep ON ep.id = d.employer_id
       WHERE a.id = $1::uuid AND d.id = $2::uuid AND d.employer_id = $3::uuid
       LIMIT 1`,
      [applicationId, targetDriveId, employerId],
    );
    const updated = await client.query(
      `UPDATE applications a
       SET status = $1, notes = ${driveNotesSql}, updated_at = NOW()
       FROM placement_drives d
       WHERE a.id = $2::uuid
         AND d.id = a.drive_id
         AND d.employer_id = $3::uuid
         AND d.id = $4::uuid
         ${AND_APP_NOT_DELETED} ${AND_DRIVE_NOT_DELETED}
         ${driveKeepClosed} ${driveKeepStudentWithdrawn}
       RETURNING a.id`,
      [nextStatus, applicationId, employerId, targetDriveId],
    );
    t.log('syncApplicationStatusFromHiringResult', 'drive_update_result', { rowCount: updated.rows.length, nextStatus });
    if (updated.rows.length) {
      await syncPlacementDriveSelectedCount(targetDriveId, client);
      const prev = before.rows[0];
      if (prev && shouldAlertHiringOutcome(prev, nextStatus, canonical)) {
        await notifyHiringResultOutcome(client.query.bind(client), {
          studentUserId: prev.student_user_id,
          applicationId,
          hiringResult: canonical,
          companyName: prev.company_name,
          roleTitle: prev.role_title,
          link: studentApplicationsHrefForType('drives'),
        });
      }
      return { synced: true, status: nextStatus };
    }
    return { synced: false };
  }

  if (targetJobId) {
    t.log('syncApplicationStatusFromHiringResult', 'updating_program_application', { applicationId, nextStatus });
    const before = await client.query(
      `SELECT pa.status, pa.notes, sp.user_id AS student_user_id, jp.title AS role_title, jp.job_type, ep.company_name
       FROM program_applications pa
       JOIN job_postings jp ON jp.id = pa.job_id
       JOIN student_profiles sp ON sp.id = pa.student_id
       LEFT JOIN employer_profiles ep ON ep.id = jp.employer_id
       WHERE pa.id = $1::uuid AND jp.id = $2::uuid AND jp.employer_id = $3::uuid
       LIMIT 1`,
      [applicationId, targetJobId, employerId],
    );
    const updated = await client.query(
      `UPDATE program_applications pa
       SET status = $1, notes = ${programNotesSql}, updated_at = NOW()
       FROM job_postings jp
       WHERE pa.id = $2::uuid
         AND jp.id = pa.job_id
         AND jp.employer_id = $3::uuid
         AND jp.id = $4::uuid
         ${AND_PA_NOT_DELETED} ${AND_JP_NOT_DELETED}
         ${programKeepClosed} ${programKeepStudentWithdrawn}
       RETURNING pa.id`,
      [nextStatus, applicationId, employerId, targetJobId],
    );
    t.log('syncApplicationStatusFromHiringResult', 'program_update_result', { rowCount: updated.rows.length, nextStatus });
    if (updated.rows.length) {
      const prev = before.rows[0];
      if (prev && shouldAlertHiringOutcome(prev, nextStatus, canonical)) {
        const kind = String(prev.job_type || '');
        const link =
          kind === 'full_time' || kind === 'contract'
            ? '/dashboard/alumni/applications/jobs'
            : kind === 'short_project'
              ? studentApplicationsHrefForType('projects')
              : kind === 'hackathon'
                ? studentApplicationsHrefForType('hackathons')
                : studentApplicationsHrefForType('internships');
        await notifyHiringResultOutcome(client.query.bind(client), {
          studentUserId: prev.student_user_id,
          applicationId,
          hiringResult: canonical,
          companyName: prev.company_name,
          roleTitle: prev.role_title,
          link,
        });
      }
    }
    return { synced: updated.rows.length > 0, status: nextStatus };
  }

  t.log('syncApplicationStatusFromHiringResult', 'no_target', { targetDriveId, targetJobId });
  return { synced: false };
}

