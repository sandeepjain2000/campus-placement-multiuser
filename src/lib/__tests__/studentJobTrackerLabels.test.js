const {
  TRACKER_TABS,
  emptyStateFor,
  filterTrackerItems,
  offerStateLabel,
  openingTypeLabel,
  ppoLabel,
  tabCounts,
  tabForNeedsAction,
  trackerSearchText,
  trackerStageLabel,
  trackerTypeOptions,
  withdrawalLabel,
} = require('../studentJobTrackerLabels');
const { TRACKER_VIEWS } = require('../studentJobTracker');

const item = (over = {}) => ({
  key: 'k', kind: 'program', view: 'active', status: 'applied', currentRound: null, openingType: 'internship',
  company: 'Acme', title: 'Intern', actionRequired: false, withdrawalOrigin: null, ...over,
});

describe('tabs and wording', () => {
  it('tabs are exactly the four views, in order', () => {
    expect(TRACKER_TABS.map((t) => t.value)).toEqual(['active', 'incomplete', 'outcomes', 'withdrawn']);
    expect(TRACKER_TABS.map((t) => t.value)).toEqual(TRACKER_VIEWS);
  });

  it('opening type labels', () => {
    expect(openingTypeLabel('placement_drive')).toBe('Placement drive');
    expect(openingTypeLabel('full_time')).toBe('Full-time job');
    expect(openingTypeLabel('weird')).toBe('Opening');
  });

  it('offer states have a label and a tone; unknown has none', () => {
    for (const s of ['awaiting_formal_offer', 'offer_pending', 'offer_accepted', 'offer_declined', 'offer_expired', 'offer_revoked']) {
      expect(offerStateLabel(s)).toEqual({ label: expect.any(String), tone: expect.any(String) });
    }
    expect(offerStateLabel('offer_pending').tone).toBe('amber');
    expect(offerStateLabel('offer_other')).toBeNull();
    expect(offerStateLabel(undefined)).toBeNull();
  });

  it('PPO labels', () => {
    expect(ppoLabel('pending_student').tone).toBe('amber');
    expect(ppoLabel('accepted').label).toBe('PPO accepted');
    expect(ppoLabel('revoked')).toBeNull();
  });

  it('withdrawal wording never guesses', () => {
    expect(withdrawalLabel('student')).toBe('Withdrawn by you');
    expect(withdrawalLabel('employer')).toBe('Withdrawn by the employer');
    expect(withdrawalLabel(null)).toBe('Withdrawn');
    expect(withdrawalLabel(undefined)).toBe('Withdrawn');
    expect(withdrawalLabel('someone')).toBe('Withdrawn');
  });

  it('stage labels reuse the My Applications wording', () => {
    expect(trackerStageLabel(item({ status: 'applied' }))).toBe('Pending review');
    expect(trackerStageLabel(item({ status: 'shortlisted' }))).toBe('Shortlisted');
    expect(trackerStageLabel(item({ status: 'shortlisted', currentRound: 2 }))).toBe('Round 2');
    expect(trackerStageLabel(item({ status: 'in_progress' }))).toBe('Interview in progress');
    expect(trackerStageLabel(item({ status: 'on_hold' }))).toBe('On waitlist');
    expect(trackerStageLabel(item({ status: 'rejected', view: 'outcomes' }))).toBe('Not qualified');
    expect(trackerStageLabel(item({ status: 'selected', view: 'outcomes' }))).toBe('Selected');
    expect(trackerStageLabel(item({ kind: 'draft', view: 'incomplete', status: null }))).toBe('Draft saved');
    expect(trackerStageLabel(item({ status: 'withdrawn', view: 'withdrawn', withdrawalOrigin: 'student' }))).toBe('Withdrawn by you');
  });

  it('search text includes company, role, type and stage', () => {
    const text = trackerSearchText(item({ status: 'shortlisted' }));
    for (const part of ['Acme', 'Intern', 'Internship', 'Shortlisted']) expect(text).toContain(part);
  });
});

describe('filters and counts', () => {
  const items = [
    item({ key: 'a', view: 'active', openingType: 'internship' }),
    item({ key: 'b', view: 'active', openingType: 'hackathon', actionRequired: true }),
    item({ key: 'c', view: 'outcomes', openingType: 'internship', actionRequired: true }),
    item({ key: 'd', view: 'withdrawn', openingType: 'placement_drive' }),
    item({ key: 'e', kind: 'draft', view: 'incomplete', openingType: 'internship' }),
  ];

  it('a tab shows only its own view', () => {
    expect(filterTrackerItems(items, { view: 'active' }).map((i) => i.key)).toEqual(['a', 'b']);
    expect(filterTrackerItems(items, { view: 'incomplete' }).map((i) => i.key)).toEqual(['e']);
  });

  it('each item appears in exactly one tab', () => {
    const all = TRACKER_TABS.flatMap((t) => filterTrackerItems(items, { view: t.value }).map((i) => i.key));
    expect(all.sort()).toEqual(items.map((i) => i.key).sort());
  });

  it('needs-action narrows every tab', () => {
    expect(filterTrackerItems(items, { view: 'active', needsAction: true }).map((i) => i.key)).toEqual(['b']);
    expect(filterTrackerItems(items, { view: 'outcomes', needsAction: true }).map((i) => i.key)).toEqual(['c']);
    expect(filterTrackerItems(items, { view: 'withdrawn', needsAction: true })).toEqual([]);
  });

  it('type filter narrows within a tab', () => {
    expect(filterTrackerItems(items, { view: 'active', type: 'hackathon' }).map((i) => i.key)).toEqual(['b']);
  });

  it('tab counts, with and without the needs-action filter', () => {
    expect(tabCounts(items)).toEqual({ active: 2, incomplete: 1, outcomes: 1, withdrawn: 1 });
    expect(tabCounts(items, { needsAction: true })).toEqual({ active: 1, incomplete: 0, outcomes: 1, withdrawn: 0 });
    expect(tabCounts(null)).toEqual({ active: 0, incomplete: 0, outcomes: 0, withdrawn: 0 });
  });

  it('needs-action opens the tab that actually has those rows', () => {
    expect(tabForNeedsAction(items, 'active')).toBe('active');
    expect(tabForNeedsAction(items, 'incomplete')).toBe('active');
    expect(tabForNeedsAction(items.filter((i) => i.key !== 'b'), 'active')).toBe('outcomes');
    expect(tabForNeedsAction(items, 'withdrawn', 'internship')).toBe('outcomes');
  });

  it('type options list only the types present', () => {
    expect(trackerTypeOptions(items).map((o) => o.value)).toEqual(['all', 'internship', 'hackathon', 'placement_drive']);
    expect(trackerTypeOptions([])).toEqual([{ value: 'all', label: 'All types' }]);
  });
});

describe('empty states', () => {
  it('each tab has a title and body; browse link depends on the audience', () => {
    for (const v of ['active', 'incomplete', 'outcomes', 'withdrawn']) {
      expect(emptyStateFor(v, 'student').title).toBeTruthy();
      expect(emptyStateFor(v, 'student').body).toBeTruthy();
    }
    expect(emptyStateFor('active', 'student').cta.href).toBe('/dashboard/student/drives');
    expect(emptyStateFor('active', 'alumni').cta.href).toBe('/dashboard/alumni/jobs');
    expect(emptyStateFor('outcomes', 'student').cta).toBeNull();
  });

  it('the incomplete empty state says that opening the dialog saves nothing', () => {
    expect(emptyStateFor('incomplete', 'student').body).toMatch(/saves nothing/i);
  });

  it('never promises reminders or history', () => {
    for (const v of ['active', 'incomplete', 'outcomes', 'withdrawn']) {
      expect(JSON.stringify(emptyStateFor(v, 'student'))).not.toMatch(/remind|history|timeline/i);
    }
  });
});
