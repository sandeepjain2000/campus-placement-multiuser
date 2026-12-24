/**
 * Job Tracker: wording and client-side filtering (pure, no React).
 * Stage wording reuses studentApplicationStageLabel so it matches My Applications.
 */

import { studentApplicationStageLabel } from '@/lib/studentApplicationListTabs';

export const TRACKER_TABS = [
  { value: 'active', label: 'Active' },
  { value: 'incomplete', label: 'Incomplete' },
  { value: 'outcomes', label: 'Outcomes' },
  { value: 'withdrawn', label: 'Withdrawn' },
];

const OPENING_TYPE_LABELS = {
  placement_drive: 'Placement drive',
  internship: 'Internship',
  short_project: 'Short project',
  hackathon: 'Hackathon',
  full_time: 'Full-time job',
  contract: 'Contract job',
};

export function openingTypeLabel(type) {
  return OPENING_TYPE_LABELS[type] || 'Opening';
}

/** Offer sub-state shown under an Outcomes row. `tone` matches StatusBadge tones. */
export function offerStateLabel(state) {
  switch (state) {
    case 'awaiting_formal_offer':
      return { label: 'Formal offer pending', tone: 'gray' };
    case 'offer_pending':
      return { label: 'Offer waiting for your response', tone: 'amber' };
    case 'offer_accepted':
      return { label: 'Offer accepted', tone: 'green' };
    case 'offer_declined':
      return { label: 'Offer declined', tone: 'gray' };
    case 'offer_expired':
      return { label: 'Offer expired', tone: 'gray' };
    case 'offer_revoked':
      return { label: 'Offer revoked', tone: 'red' };
    default:
      return null;
  }
}

export function ppoLabel(status) {
  switch (String(status || '').toLowerCase()) {
    case 'pending_student':
      return { label: 'PPO waiting for your response', tone: 'amber' };
    case 'accepted':
      return { label: 'PPO accepted', tone: 'green' };
    case 'declined':
      return { label: 'PPO declined', tone: 'gray' };
    default:
      return null;
  }
}

/** Plain "Withdrawn" unless the origin is reliably known. */
export function withdrawalLabel(origin) {
  if (origin === 'student') return 'Withdrawn by you';
  if (origin === 'employer') return 'Withdrawn by the employer';
  return 'Withdrawn';
}

/** Short stage text for the Status column. */
export function trackerStageLabel(item) {
  if (item.kind === 'draft') return 'Draft saved';
  if (item.outcomeLabel) return item.outcomeLabel;
  if (item.view === 'withdrawn') return withdrawalLabel(item.withdrawalOrigin);
  if (item.status === 'selected') return 'Selected';
  return studentApplicationStageLabel(item);
}

export function trackerSearchText(item) {
  return [item.company, item.title, openingTypeLabel(item.openingType), trackerStageLabel(item)]
    .filter(Boolean)
    .join(' ');
}

/** Opening types present in the data, for the filter control. */
export function trackerTypeOptions(items) {
  const seen = [];
  for (const item of items) if (item.openingType && !seen.includes(item.openingType)) seen.push(item.openingType);
  return [
    { value: 'all', label: 'All types' },
    ...seen.map((t) => ({ value: t, label: openingTypeLabel(t) })),
  ];
}

/**
 * Items for one tab. `needsAction` narrows every tab to rows with a pending action.
 * @param {Array<Record<string, any>>} items
 * @param {{ view: string, needsAction?: boolean, type?: string }} filters
 */
export function filterTrackerItems(items, { view, needsAction = false, type = '' } = {}) {
  return (Array.isArray(items) ? items : []).filter(
    (i) => i.view === view && (!needsAction || i.actionRequired) && (!type || i.openingType === type),
  );
}

/**
 * Tab to open when "Needs your action" is turned on.
 * Stay on the current tab when it already has a matching row; otherwise open the first tab that does.
 */
export function tabForNeedsAction(items, currentView, type = '') {
  const list = Array.isArray(items) ? items : [];
  const matches = (view) => filterTrackerItems(list, { view, needsAction: true, type }).length > 0;
  if (matches(currentView)) return currentView;
  const found = TRACKER_TABS.find((tab) => matches(tab.value));
  return found ? found.value : currentView;
}

/** Tab counts after the "needs your action" filter (search and type narrow within a tab only). */
export function tabCounts(items, { needsAction = false } = {}) {
  const counts = { active: 0, incomplete: 0, outcomes: 0, withdrawn: 0 };
  for (const i of Array.isArray(items) ? items : []) {
    if (needsAction && !i.actionRequired) continue;
    if (Object.prototype.hasOwnProperty.call(counts, i.view)) counts[i.view] += 1;
  }
  return counts;
}

export function emptyStateFor(view, audience) {
  const alumni = audience === 'alumni';
  const browse = alumni
    ? { href: '/dashboard/alumni/jobs', label: 'Browse alumni jobs' }
    : { href: '/dashboard/student/drives', label: 'Browse drives' };
  switch (view) {
    case 'active':
      return {
        title: 'No active applications',
        body: 'Applications you submit appear here while they are waiting for review or moving through hiring.',
        cta: browse,
      };
    case 'incomplete':
      return {
        title: 'No saved drafts',
        body: 'Use Save draft in the apply dialog to keep an application and finish it later. Opening the dialog on its own saves nothing.',
        cta: browse,
      };
    case 'outcomes':
      return {
        title: 'No outcomes yet',
        body: 'Applications that end in a selection or a rejection appear here.',
        cta: null,
      };
    default:
      return {
        title: 'Nothing withdrawn',
        body: 'Applications that were withdrawn stay here as a record.',
        cta: null,
      };
  }
}
