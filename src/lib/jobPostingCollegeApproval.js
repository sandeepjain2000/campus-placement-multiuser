import { notifyAlumniStudentsOfTenant, notifyStudentsOfTenant } from '@/lib/notificationService';
import { isAlumniJobType } from '@/lib/studentAlumni';
import { ALUMNI_BROWSE_JOBS_PATH } from '@/lib/alumniRoutes';

/** SQL fragment — visibility row approved by college for this campus. */
export const JPV_COLLEGE_APPROVED = "jpv.college_status = 'approved'";

/**
 * Title of the legacy tenant-wide alert for an approved listing. One definition, used by the legacy sender
 * below and by Instant Job Alerts' historical-evidence check, so the two cannot drift apart.
 * @param {string} jobType
 * @param {string} title
 * @returns {string | null} null for job types the legacy sender does not announce
 */
export function legacyListingTitle(jobType, title) {
  const jt = String(jobType || '').toLowerCase();
  if (jt === 'internship') return `New internship: ${title}`;
  if (jt === 'short_project' || jt === 'hackathon') return `New ${jt === 'hackathon' ? 'hackathon' : 'project'}: ${title}`;
  if (isAlumniJobType(jt)) return `New alumni job: ${title}`;
  if (jt === 'part_time' || jt === 'ppo') return `New job: ${title}`;
  return null;
}

/**
 * Notify students after college approves a published listing for their campus.
 * @param {import('pg').PoolClient | null} client
 * @param {{ tenantId: string, title: string, jobType: string, companyName: string }} params
 */
export async function notifyStudentsListingApproved(client, { tenantId, title, jobType, companyName }) {
  const jt = String(jobType || '').toLowerCase();
  if (jt === 'internship') {
    await notifyStudentsOfTenant(
      tenantId,
      {
        title: legacyListingTitle(jt, title),
        message: `${companyName} posted an internship. Open Internships under Placements to apply.`,
        type: 'drive',
        link: '/dashboard/student/internships',
      },
      client,
    );
    return;
  }
  if (jt === 'short_project' || jt === 'hackathon') {
    const link = jt === 'hackathon' ? '/dashboard/student/hackathons' : '/dashboard/student/projects';
    await notifyStudentsOfTenant(
      tenantId,
      {
        title: legacyListingTitle(jt, title),
        message: `${companyName} posted a ${String(jt).replace(/_/g, ' ')}. Browse under Placements to apply.`,
        type: 'info',
        link,
      },
      client,
    );
    return;
  }
  if (isAlumniJobType(jt)) {
    await notifyAlumniStudentsOfTenant(
      tenantId,
      {
        title: legacyListingTitle(jt, title),
        message: `${companyName} posted an alumni role. Open Alumni Jobs to view and apply.`,
        type: 'info',
        link: ALUMNI_BROWSE_JOBS_PATH,
      },
      client,
    );
    return;
  }
  if (jt === 'part_time' || jt === 'ppo') {
    await notifyStudentsOfTenant(
      tenantId,
      {
        title: legacyListingTitle(jt, title),
        message: `${companyName} posted a job opening. Open Jobs under Placements to apply.`,
        type: 'info',
        link: ALUMNI_BROWSE_JOBS_PATH,
      },
      client,
    );
  }
}

/** Notify alumni when an employer publishes a lateral job for their campus (no college gate). */
export async function notifyAlumniStudentsJobPublished(client, { tenantId, title, companyName }) {
  await notifyAlumniStudentsOfTenant(
    tenantId,
    {
      title: `New alumni job: ${title}`,
      message: `${companyName} posted an alumni role. Open Alumni Jobs to view and apply.`,
      type: 'info',
      link: ALUMNI_BROWSE_JOBS_PATH,
    },
    client,
  );
}
