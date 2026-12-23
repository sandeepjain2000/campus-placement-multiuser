import { query } from '@/lib/db';
import { AND_OFFER_NOT_DELETED } from '@/lib/softDeleteSql';
import { normalizeOfferStatus } from '@/lib/offerStatusNormalize';
import { isOfferDeadlinePassed } from '@/lib/offerDeadline';
import {
  EMPLOYER_CANDIDATE_DECLINE_MARKER,
  EMPLOYER_CANDIDATE_WITHDRAW_MARKER,
  OFFER_CLOSED_MARKERS,
  appendMarkerSqlLiteral,
  offerClosureMarker,
  stripOutcomeMarkersSql,
} from '@/lib/applicationOutcome';
import { normalizeHiringResult } from '@/lib/hiringResult';
import { syncPlacementDriveSelectedCount } from '@/lib/employerApplicationCounts';

function sqlLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function insertInAppAlert(run, { userId, title, message, type = 'application', link = null }) {
  if (!userId || !title || !message) return;
  const inTransaction = typeof run === 'function';
  try {
    if (inTransaction) {
      try {
        await run('SAVEPOINT outcome_alert');
      } catch {
        /* not in a transaction */
      }
    }
    await run(
      `INSERT INTO notifications (user_id, title, message, type, link)
       SELECT $1::uuid, $2::text, $3::text, $4::text, $5::text
       WHERE NOT EXISTS (
         SELECT 1 FROM notifications n
         WHERE n.user_id = $1::uuid
           AND n.title = $2::text
           AND n.message = $3::text
           AND COALESCE(n.link, '') = COALESCE($5::text, '')
           AND n.created_at > NOW() - INTERVAL '1 day'
       )`,
      [userId, title, message, type, link],
    );
    try {
      await run('RELEASE SAVEPOINT outcome_alert');
    } catch {
      /* not in a transaction */
    }
  } catch (err) {
    try {
      await run('ROLLBACK TO SAVEPOINT outcome_alert');
    } catch {
      /* not in a transaction */
    }
    console.error('in-app outcome alert failed:', err?.message || err);
  }
}

/**
 * In-app alert after an employer hiring result changes an application.
 * Does not send email.
 */
export async function notifyHiringResultOutcome(run, {
  studentUserId,
  applicationId,
  hiringResult,
  companyName,
  roleTitle,
  link,
}) {
  const result = normalizeHiringResult(hiringResult);
  const company = String(companyName || 'The employer').trim() || 'The employer';
  const role = String(roleTitle || 'this opening').trim() || 'this opening';
  const alertLink = applicationId && link ? `${link}${link.includes('?') ? '&' : '?'}application=${applicationId}` : link;
  if (result === 'Decline') {
    await insertInAppAlert(run, {
      userId: studentUserId,
      title: 'Application declined',
      message: `${company} declined your application for ${role}.`,
      type: 'application',
      link: alertLink,
    });
  } else if (result === 'Withdraw') {
    await insertInAppAlert(run, {
      userId: studentUserId,
      title: 'Application withdrawn by the employer',
      message: `${company} withdrew your application for ${role}. You can apply again while this opening is open.`,
      type: 'application',
      link: alertLink,
    });
  }
}

function effectiveOfferStatus(offer, now) {
  const status = normalizeOfferStatus(offer.status);
  if (status === 'pending' && isOfferDeadlinePassed(offer.deadline, now)) return 'expired';
  return status;
}

function offerTime(offer) {
  const t = offer?.created_at ? new Date(offer.created_at).getTime() : 0;
  return Number.isNaN(t) ? 0 : t;
}

function latestOffer(offers) {
  return [...offers].sort((a, b) => offerTime(b) - offerTime(a))[0] || null;
}

function isLiveOffer(offer, now) {
  const status = effectiveOfferStatus(offer, now);
  return status === 'pending' || status === 'accepted';
}

/**
 * Bring one student's linked applications in line with closed offers.
 * Declined, expired and revoked offers close a selected application.
 * A later pending or accepted offer restores an application this helper closed.
 * Never throws.
 */
export async function reconcileApplicationsWithOffersForStudent(studentId, { notify = true, now = new Date() } = {}) {
  if (!studentId) return { closed: 0, restored: 0 };
  let closed = 0;
  let restored = 0;
  try {
    let offersRes;
    try {
      offersRes = await query(
      `SELECT o.id, o.student_id, o.application_id, o.program_application_id, o.drive_id,
              o.status, o.deadline, o.created_at, o.job_title,
              COALESCE(ep.company_name, 'Company') AS company_name,
              sp.user_id AS student_user_id,
              ep.user_id AS employer_user_id
       FROM offers o
       JOIN student_profiles sp ON sp.id = o.student_id
       LEFT JOIN employer_profiles ep ON ep.id = o.employer_id
       WHERE o.student_id = $1::uuid ${AND_OFFER_NOT_DELETED}`,
      [studentId],
    );
    } catch (err) {
      if (err?.code !== '42703') throw err;
      offersRes = await query(
        `SELECT o.id, o.student_id, o.application_id, NULL::uuid AS program_application_id, o.drive_id,
                o.status, o.deadline, o.created_at, o.job_title,
                COALESCE(ep.company_name, 'Company') AS company_name,
                sp.user_id AS student_user_id,
                ep.user_id AS employer_user_id
         FROM offers o
         JOIN student_profiles sp ON sp.id = o.student_id
         LEFT JOIN employer_profiles ep ON ep.id = o.employer_id
         WHERE o.student_id = $1::uuid ${AND_OFFER_NOT_DELETED}`,
        [studentId],
      );
    }
    const offers = offersRes.rows;
    if (!offers.length) return { closed: 0, restored: 0 };

    const driveApps = await query(
      `SELECT drive_app.id, drive_app.drive_id, drive_app.status, drive_app.notes
       FROM applications drive_app
       WHERE drive_app.student_id = $1::uuid AND COALESCE(drive_app.is_deleted, false) = false`,
      [studentId],
    );
    const programApps = await query(
      `SELECT pa_offer.id, pa_offer.status, pa_offer.notes
       FROM program_applications pa_offer
       WHERE pa_offer.student_id = $1::uuid AND COALESCE(pa_offer.is_deleted, false) = false`,
      [studentId],
    );

    const driveOffers = new Map();
    const programOffers = new Map();
    for (const offer of offers) {
      if (offer.program_application_id) {
        const key = String(offer.program_application_id);
        if (!programOffers.has(key)) programOffers.set(key, []);
        programOffers.get(key).push(offer);
        continue;
      }
      if (offer.application_id) {
        const key = String(offer.application_id);
        if (!driveOffers.has(key)) driveOffers.set(key, []);
        driveOffers.get(key).push(offer);
        continue;
      }
      if (offer.drive_id) {
        const app = driveApps.rows.find((a) => String(a.drive_id) === String(offer.drive_id));
        if (!app) continue;
        const key = String(app.id);
        if (!driveOffers.has(key)) driveOffers.set(key, []);
        driveOffers.get(key).push(offer);
      }
    }

    const driveById = new Map(driveApps.rows.map((a) => [String(a.id), a]));
    const programById = new Map(programApps.rows.map((a) => [String(a.id), a]));

    for (const [appId, linked] of driveOffers) {
      const app = driveById.get(appId);
      if (!app) continue;
      const change = await reconcileOneApplication({
        table: 'applications',
        app,
        linked,
        now,
      });
      if (change?.action === 'closed') closed += 1;
      if (change?.action === 'restored') restored += 1;
      if (notify && change) await notifyOfferClosure(change);
      if (change) {
        try {
          await syncPlacementDriveSelectedCount(app.drive_id);
        } catch (err) {
          console.error('selected count after offer outcome:', err?.message || err);
        }
      }
    }

    for (const [appId, linked] of programOffers) {
      const app = programById.get(appId);
      if (!app) continue;
      const change = await reconcileOneApplication({
        table: 'program_applications',
        app,
        linked,
        now,
      });
      if (change?.action === 'closed') closed += 1;
      if (change?.action === 'restored') restored += 1;
      if (notify && change) await notifyOfferClosure(change);
    }
  } catch (err) {
    console.error('reconcileApplicationsWithOffersForStudent:', err?.message || err);
  }
  return { closed, restored };
}

async function reconcileOneApplication({ table, app, linked, now }) {
  const latest = latestOffer(linked);
  if (!latest) return null;
  const latestStatus = effectiveOfferStatus(latest, now);
  const live = linked.some((o) => isLiveOffer(o, now));
  const status = String(app.status || '').toLowerCase();
  const notes = String(app.notes || '');
  const closedByOffer = OFFER_CLOSED_MARKERS.some((m) => notes.includes(m));
  const marker = offerClosureMarker(latestStatus);

  if (status === 'selected' && marker && !live) {
    const updated = await query(
      `UPDATE ${table}
       SET status = 'withdrawn',
           notes = ${appendMarkerSqlLiteral('notes', marker)},
           updated_at = NOW()
       WHERE id = $1::uuid AND status = 'selected'
       RETURNING id`,
      [app.id],
    );
    if (!updated.rows.length) return null;
    return { action: 'closed', offerStatus: latestStatus, offer: latest, applicationId: app.id };
  }

  if (status === 'withdrawn' && closedByOffer && live) {
    const updated = await query(
      `UPDATE ${table}
       SET status = 'selected',
           notes = ${stripOutcomeMarkersSql('notes', OFFER_CLOSED_MARKERS)},
           updated_at = NOW()
       WHERE id = $1::uuid AND status = 'withdrawn'
       RETURNING id`,
      [app.id],
    );
    if (!updated.rows.length) return null;
    return { action: 'restored', offerStatus: latestStatus, offer: latest, applicationId: app.id };
  }
  return null;
}

async function notifyOfferClosure(change) {
  const offer = change.offer;
  const company = String(offer.company_name || 'the company').trim() || 'the company';
  const role = String(offer.job_title || 'this role').trim() || 'this role';
  const link = `/dashboard/student/offers?offer=${offer.id}`;
  if (change.action === 'restored') {
    await insertInAppAlert(query, {
      userId: offer.student_user_id,
      title: 'Offer reopened',
      message: `Your offer for ${role} at ${company} is open again. Your application is selected again.`,
      type: 'offer',
      link,
    });
    return;
  }
  const status = change.offerStatus;
  const studentMessage =
    status === 'rejected'
      ? `You declined the offer for ${role} at ${company}. That application is closed.`
      : status === 'expired'
        ? `The offer for ${role} at ${company} expired. That application is closed.`
        : `The offer for ${role} at ${company} was revoked. That application is closed.`;
  const studentTitle =
    status === 'rejected' ? 'Offer declined' : status === 'expired' ? 'Offer expired' : 'Offer revoked';
  await insertInAppAlert(query, {
    userId: offer.student_user_id,
    title: studentTitle,
    message: studentMessage,
    type: 'offer',
    link,
  });
  if (offer.employer_user_id && (status === 'rejected' || status === 'expired')) {
    await insertInAppAlert(query, {
      userId: offer.employer_user_id,
      title: status === 'rejected' ? 'Offer declined by the student' : 'Offer expired',
      message:
        status === 'rejected'
          ? `The student declined the offer for ${role}. The application is closed.`
          : `The offer for ${role} expired without a response. The application is closed.`,
      type: 'offer',
      link: `/dashboard/employer/offers?offer=${offer.id}`,
    });
  }
}

/**
 * Reconcile students whose selected application is still linked to a closed or overdue offer.
 * Used when an employer or college opens offers, so a passed deadline is closed without a cron.
 * Never throws.
 */
const staleReconcileAt = new Map();
const STALE_RECONCILE_COOLDOWN_MS = 30_000;

export async function reconcileStaleOfferApplications({ employerId = null, tenantId = null } = {}) {
  if (!employerId && !tenantId) return { students: 0 };
  const key = `${employerId || ''}|${tenantId || ''}`;
  const last = staleReconcileAt.get(key) || 0;
  if (Date.now() - last < STALE_RECONCILE_COOLDOWN_MS) return { students: 0, skipped: true };
  staleReconcileAt.set(key, Date.now());
  try {
    const params = [];
    const where = [];
    if (employerId) {
      params.push(employerId);
      where.push(`o.employer_id = $${params.length}::uuid`);
    }
    if (tenantId) {
      params.push(tenantId);
      where.push(`sp.tenant_id = $${params.length}::uuid`);
    }
    await query(
      `UPDATE offers o
       SET status = 'expired', updated_at = NOW()
       FROM student_profiles sp
       WHERE sp.id = o.student_id
         AND ${where.join(' AND ')}
         AND LOWER(TRIM(COALESCE(o.status, ''))) IN ('pending', 'offered', 'sent', 'awaiting_response', 'awaiting')
         AND o.deadline IS NOT NULL AND o.deadline < NOW()
         ${AND_OFFER_NOT_DELETED}`,
      params,
    );
    const closedOffer = `(
      LOWER(TRIM(COALESCE(o.status, ''))) IN ('rejected', 'declined', 'expired', 'revoked')
      OR (
        LOWER(TRIM(COALESCE(o.status, ''))) IN ('pending', 'offered', 'sent', 'awaiting_response', 'awaiting')
        AND o.deadline IS NOT NULL AND o.deadline < NOW()
      )
    )`;
    const res = await query(
      `SELECT DISTINCT o.student_id
       FROM offers o
       JOIN student_profiles sp ON sp.id = o.student_id
       WHERE ${where.join(' AND ')}
         AND o.student_id IS NOT NULL
         AND ${closedOffer}
         AND (
           EXISTS (
             SELECT 1 FROM applications stale_app
             WHERE stale_app.student_id = o.student_id
               AND stale_app.status = 'selected'
               AND (stale_app.id = o.application_id OR (o.application_id IS NULL AND stale_app.drive_id = o.drive_id))
           )
           OR EXISTS (
             SELECT 1 FROM program_applications stale_pa
             WHERE stale_pa.student_id = o.student_id
               AND stale_pa.status = 'selected'
               AND stale_pa.id = o.program_application_id
           )
         )
       LIMIT 50`,
      params,
    );
    for (const row of res.rows) {
      await reconcileApplicationsWithOffersForStudent(row.student_id);
    }
    return { students: res.rows.length };
  } catch (err) {
    staleReconcileAt.delete(key);
    console.error('reconcileStaleOfferApplications:', err?.message || err);
    return { students: 0 };
  }
}

export async function reconcileApplicationsWithOffersForOffer(offerId, opts) {
  if (!offerId) return { closed: 0, restored: 0 };
  try {
    const res = await query(`SELECT student_id FROM offers WHERE id = $1::uuid LIMIT 1`, [offerId]);
    const studentId = res.rows[0]?.student_id;
    if (!studentId) return { closed: 0, restored: 0 };
    return await reconcileApplicationsWithOffersForStudent(studentId, opts);
  } catch (err) {
    console.error('reconcileApplicationsWithOffersForOffer:', err?.message || err);
    return { closed: 0, restored: 0 };
  }
}

/**
 * Notes update for an employer hiring result.
 * Returns SQL that sets notes for the next hiring result.
 */
export function hiringResultNotesSql(notesExpr, hiringResult) {
  const result = normalizeHiringResult(hiringResult);
  const cleared = stripOutcomeMarkersSql(notesExpr, [EMPLOYER_CANDIDATE_DECLINE_MARKER, EMPLOYER_CANDIDATE_WITHDRAW_MARKER]);
  if (result === 'Decline') return appendMarkerSqlLiteral(cleared, EMPLOYER_CANDIDATE_DECLINE_MARKER);
  if (result === 'Withdraw') return appendMarkerSqlLiteral(cleared, EMPLOYER_CANDIDATE_WITHDRAW_MARKER);
  return cleared;
}

export { sqlLiteral };
