/**
 * In-app alert wording and the single statement that records the delivery ledger and the notification.
 */
import { query } from '@/lib/db';
import { ALUMNI_BROWSE_JOBS_PATH } from '@/lib/alumniRoutes';

const MAX_TITLE = 250;

function clip(s) {
  const t = String(s ?? '').trim();
  return t.length <= MAX_TITLE ? t : `${t.slice(0, MAX_TITLE - 1)}…`;
}

/** Stored link per opportunity kind. Paths are the same ones the listing pages use. */
export const ALERT_LINKS = {
  drive: '/dashboard/student/drives',
  internship: '/dashboard/student/internships',
  project: '/dashboard/student/projects',
  hackathon: '/dashboard/student/hackathons',
  alumni_job: ALUMNI_BROWSE_JOBS_PATH,
};

/**
 * @param {'drive'|'internship'|'project'|'hackathon'|'alumni_job'} kind
 * @param {{ title: string, companyName: string }} o
 * @returns {{ title: string, message: string, type: string, link: string }}
 */
export function buildAlertContent(kind, { title, companyName }) {
  const company = String(companyName || 'An employer').trim() || 'An employer';
  switch (kind) {
    case 'drive':
      return {
        title: clip(`New placement drive: ${title}`),
        message: `${company} has a new placement drive you can apply for. Open Drives to view the details.`,
        type: 'drive',
        link: ALERT_LINKS.drive,
      };
    case 'internship':
      return {
        title: clip(`New internship: ${title}`),
        message: `${company} posted an internship you can apply for. Open Internships to view the details.`,
        type: 'drive',
        link: ALERT_LINKS.internship,
      };
    case 'project':
      return {
        title: clip(`New project: ${title}`),
        message: `${company} posted a project you can apply for. Open Projects to view the details.`,
        type: 'info',
        link: ALERT_LINKS.project,
      };
    case 'hackathon':
      return {
        title: clip(`New hackathon: ${title}`),
        message: `${company} posted a hackathon you can join. Open Hackathons to view the details.`,
        type: 'info',
        link: ALERT_LINKS.hackathon,
      };
    case 'alumni_job':
      return {
        title: clip(`New alumni job: ${title}`),
        message: `${company} posted an alumni role you can apply for. Open Alumni Jobs to view the details.`,
        type: 'info',
        link: ALERT_LINKS.alumni_job,
      };
    default:
      throw new Error(`Unknown opportunity kind: ${kind}`);
  }
}

/**
 * One statement is one transaction: a recipient is either in the ledger and in notifications, or in neither.
 * `ON CONFLICT DO NOTHING` on the ledger key means a recipient who already has an alert for this opportunity
 * (even one they later deleted) gets nothing new. Returns only the recipients who got a new alert.
 *
 * @param {{ eventId: string, kind: string, opportunityId: string, userIds: string[], content: {title:string,message:string,type:string,link:string} }} p
 * @returns {Promise<string[]>}
 */
export async function createAlerts({ eventId, kind, opportunityId, userIds, content }) {
  const ids = [...new Set((userIds || []).map(String))];
  if (!ids.length) return [];
  const r = await query(
    `WITH new_rows AS (
       INSERT INTO job_alert_deliveries (user_id, opportunity_kind, opportunity_id, event_id)
       SELECT unnest($1::uuid[]), $2::varchar, $3::uuid, $4::uuid
       ON CONFLICT (user_id, opportunity_kind, opportunity_id) DO NOTHING
       RETURNING user_id
     )
     INSERT INTO notifications (user_id, title, message, type, link)
     SELECT user_id, $5, $6, $7, $8 FROM new_rows
     RETURNING user_id`,
    [ids, kind, opportunityId, eventId, content.title, content.message, content.type, content.link],
  );
  return r.rows.map((row) => String(row.user_id));
}
