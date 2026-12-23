/**
 * Job Tracker: pure classification helpers (no database, no I/O).
 * The data assembly that feeds these lives in studentJobTrackerData.js.
 */

import { isOfferDeadlinePassed } from '@/lib/offerDeadline';
import { isPendingOfferStatus, normalizeOfferStatus } from '@/lib/offerStatusNormalize';
import { INTERNSHIP_PPO_STUDENT_PENDING } from '@/lib/internshipPpo';
import { studentApplicationsHrefForType } from '@/lib/studentSelectionOffer';
import { isEmployerCandidateWithdrawal, offerClosureFromNotes } from '@/lib/applicationOutcome';

export const TRACKER_VIEWS = ['active', 'incomplete', 'outcomes', 'withdrawn'];

/**
 * Text the withdrawal paths write into program application notes.
 * Kept here as constants; studentJobTracker.test.js reads the source files that write them so a
 * wording change in either place fails a test instead of silently breaking the origin label.
 */
export const STUDENT_WITHDRAWAL_NOTE_MARKER = 'Withdrawal Reason:';
export const EMPLOYER_WITHDRAW_NOTE_MARKER = 'Employer withdrew this posting.';

/**
 * Which tracker view and stage an application status belongs to.
 * Unknown or empty statuses fall back to "awaiting review" (same default as
 * normalizeEmployerApplicationStatus).
 * @param {unknown} status
 * @returns {{ view: 'active' | 'outcomes' | 'withdrawn', stage: 'awaiting_review' | 'in_progress' | 'selected' | 'not_selected' | null }}
 */
export function classifyTrackerView(status) {
  const s = String(status ?? '').trim().toLowerCase();
  if (s === 'withdrawn') return { view: 'withdrawn', stage: null };
  if (s === 'selected') return { view: 'outcomes', stage: 'selected' };
  if (s === 'rejected') return { view: 'outcomes', stage: 'not_selected' };
  if (s === 'shortlisted' || s === 'in_progress' || s === 'on_hold') {
    return { view: 'active', stage: 'in_progress' };
  }
  return { view: 'active', stage: 'awaiting_review' };
}

/**
 * Who withdrew, but only when the stored data identifies it reliably.
 * Returns null when it cannot be told (the UI then shows plain "Withdrawn").
 *
 * - Drive rows: only the student cancel route sets applications.withdrawal_reason.
 * - Program rows: the student cancel route appends "Withdrawal Reason: ..." to notes; the employer
 *   posting withdrawal appends a fixed sentence AND sets the posting to cancelled.
 * - Employer assessment "Withdraw" leaves no marker on the application, so it returns null.
 *
 * @param {{ kind: 'drive' | 'program', withdrawalReason?: string | null, notes?: string | null, openingStatus?: string | null }} input
 * @returns {'student' | 'employer' | null}
 */
export function deriveWithdrawalOrigin({ kind, withdrawalReason, notes, openingStatus, hiringResult } = {}) {
  if (kind === 'drive') {
    if (String(withdrawalReason ?? '').trim()) return 'student';
    if (isEmployerCandidateWithdrawal({ kind, status: 'withdrawn', notes, withdrawalReason, hiringResult, openingStatus })) {
      return 'employer';
    }
    return null;
  }
  if (kind === 'program') {
    const text = String(notes ?? '');
    if (text.includes(STUDENT_WITHDRAWAL_NOTE_MARKER)) return 'student';
    if (
      text.includes(EMPLOYER_WITHDRAW_NOTE_MARKER) &&
      String(openingStatus ?? '').trim().toLowerCase() === 'cancelled'
    ) {
      return 'employer';
    }
    if (isEmployerCandidateWithdrawal({ kind, status: 'withdrawn', notes, withdrawalReason, hiringResult, openingStatus })) {
      return 'employer';
    }
  }
  return null;
}

function offerTime(o) {
  const t = o?.createdAt ? new Date(o.createdAt).getTime() : 0;
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Offers that belong to one application, matched by id only.
 * (The My Applications helper also falls back to company and role text; that is unsafe in a list
 * that mixes opening types, so the tracker does not use it.)
 * @param {Array<Record<string, unknown>> | null | undefined} offers
 * @param {{ kind: 'drive' | 'program', id: string, driveId?: string | null }} application
 */
export function findOffersForTrackerApplication(offers, application) {
  if (!Array.isArray(offers) || !application?.id) return [];
  const appId = String(application.id);
  return offers.filter((o) => {
    if (application.kind === 'drive') {
      if (o.applicationId && String(o.applicationId) === appId) return true;
      return Boolean(application.driveId && o.driveId && String(o.driveId) === String(application.driveId));
    }
    return Boolean(o.programApplicationId && String(o.programApplicationId) === appId);
  });
}

/**
 * Offer sub-state for a `selected` application. Returns null for every other status.
 * Expiry is evaluated here; nothing is written (the offers page persists `expired` on its own load).
 * @param {{ kind: 'drive' | 'program', id: string, driveId?: string | null, status?: string | null }} application
 * @param {Array<Record<string, unknown>> | null | undefined} offers
 * @param {Date} [now]
 * @returns {{ state: string, offer: Record<string, unknown> | null } | null}
 */
export function resolveTrackerOfferState(application, offers, now = new Date()) {
  const applicationStatus = String(application?.status ?? '').trim().toLowerCase();
  const closedByOffer = applicationStatus === 'withdrawn' && offerClosureFromNotes(application?.notes);
  if (applicationStatus !== 'selected' && !closedByOffer) return null;

  const candidates = findOffersForTrackerApplication(offers, application);
  if (!candidates.length) return { state: 'awaiting_formal_offer', offer: null };

  const actionable = (o) =>
    isPendingOfferStatus(o.status) && !isOfferDeadlinePassed(o.deadline, now);
  const isLatest = (o) => o.isLatest === 1 || o.isLatest === true;

  const ranked = [...candidates].sort((a, b) => {
    const rank = (o) => (actionable(o) ? 0 : isLatest(o) ? 1 : 2);
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : offerTime(b) - offerTime(a);
  });
  const offer = ranked[0];
  const status = normalizeOfferStatus(offer.status);

  if (status === 'pending') {
    return { state: isOfferDeadlinePassed(offer.deadline, now) ? 'offer_expired' : 'offer_pending', offer };
  }
  if (status === 'accepted') return { state: 'offer_accepted', offer };
  if (status === 'rejected') return { state: 'offer_declined', offer };
  if (status === 'expired') return { state: 'offer_expired', offer };
  if (status === 'revoked') return { state: 'offer_revoked', offer };
  return { state: 'offer_other', offer };
}

/**
 * A pending action is shown only for live rows (Active or Outcomes): a pending offer that has not
 * passed its deadline, or an internship PPO waiting for the student.
 * @param {{ view: string, offerState?: string | null, ppoStatus?: string | null }} input
 */
export function computeActionRequired({ view, offerState, ppoStatus } = {}) {
  if (view !== 'active' && view !== 'outcomes') return false;
  if (offerState === 'offer_pending') return true;
  return String(ppoStatus ?? '').trim().toLowerCase() === INTERNSHIP_PPO_STUDENT_PENDING;
}

/**
 * Opening type shown on a row. Drives use their own label; programs use the job type.
 * @param {'drive' | 'program'} kind
 * @param {string | null | undefined} jobType
 */
export function trackerOpeningType(kind, jobType) {
  if (kind === 'drive') return 'placement_drive';
  return String(jobType ?? '').trim() || 'program';
}

const OPENING_TYPE_TO_PAGE_TYPE = {
  placement_drive: 'drives',
  internship: 'internships',
  short_project: 'projects',
  hackathon: 'hackathons',
  full_time: 'jobs',
  contract: 'jobs',
};

/** Links shown on a row. Withdrawing stays in My Applications; offers and PPO keep their own pages. */
export function trackerLinksFor(openingType) {
  return {
    myApplications: studentApplicationsHrefForType(OPENING_TYPE_TO_PAGE_TYPE[openingType] || 'drives'),
    offers: '/dashboard/student/offers',
    ppo: '/dashboard/student/internship-ppo',
  };
}

/**
 * Counts for the page header and tab badges.
 * @param {Array<{ view: string, actionRequired?: boolean }>} items
 */
export function countTrackerItems(items) {
  const counts = { active: 0, incomplete: 0, outcomes: 0, withdrawn: 0, needsAction: 0 };
  for (const item of Array.isArray(items) ? items : []) {
    if (Object.prototype.hasOwnProperty.call(counts, item.view)) counts[item.view] += 1;
    if (item.actionRequired) counts.needsAction += 1;
  }
  return counts;
}
