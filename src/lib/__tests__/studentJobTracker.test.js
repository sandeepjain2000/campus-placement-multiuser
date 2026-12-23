const fs = require('fs');
const path = require('path');
const {
  EMPLOYER_WITHDRAW_NOTE_MARKER,
  STUDENT_WITHDRAWAL_NOTE_MARKER,
  classifyTrackerView,
  computeActionRequired,
  countTrackerItems,
  deriveWithdrawalOrigin,
  findOffersForTrackerApplication,
  resolveTrackerOfferState,
  trackerLinksFor,
  trackerOpeningType,
} = require('../studentJobTracker');

const NOW = new Date('2026-12-11T10:00:00.000Z');
const FUTURE = '2026-12-20T00:00:00.000Z';
const PAST = '2026-12-01T00:00:00.000Z';

describe('classifyTrackerView', () => {
  it.each([
    ['applied', 'active', 'awaiting_review'],
    ['shortlisted', 'active', 'in_progress'],
    ['in_progress', 'active', 'in_progress'],
    ['on_hold', 'active', 'in_progress'],
    ['selected', 'outcomes', 'selected'],
    ['rejected', 'outcomes', 'not_selected'],
    ['withdrawn', 'withdrawn', null],
  ])('%s -> %s / %s', (status, view, stage) => {
    expect(classifyTrackerView(status)).toEqual({ view, stage });
  });

  it('is case and whitespace tolerant', () => {
    expect(classifyTrackerView('  Shortlisted ').view).toBe('active');
    expect(classifyTrackerView('WITHDRAWN').view).toBe('withdrawn');
  });

  it.each([['unknown_value'], [''], [null], [undefined]])(
    'falls back to awaiting review for %p',
    (status) => {
      expect(classifyTrackerView(status)).toEqual({ view: 'active', stage: 'awaiting_review' });
    },
  );
});

describe('deriveWithdrawalOrigin', () => {
  it('drive with a withdrawal reason is the student', () => {
    expect(deriveWithdrawalOrigin({ kind: 'drive', withdrawalReason: 'Student cancelled' })).toBe('student');
  });

  it('drive without a reason cannot be told (employer assessment withdrawal)', () => {
    expect(deriveWithdrawalOrigin({ kind: 'drive', withdrawalReason: null })).toBeNull();
    expect(deriveWithdrawalOrigin({ kind: 'drive', withdrawalReason: '   ' })).toBeNull();
  });

  it('program with the student marker is the student', () => {
    expect(
      deriveWithdrawalOrigin({ kind: 'program', notes: 'x\\nWithdrawal Reason: Student cancelled' }),
    ).toBe('student');
  });

  it('program with the employer marker and a cancelled posting is the employer', () => {
    expect(
      deriveWithdrawalOrigin({
        kind: 'program',
        notes: 'Employer withdrew this posting.',
        openingStatus: 'cancelled',
      }),
    ).toBe('employer');
  });

  it('program with the employer marker but a posting that is not cancelled is unknown', () => {
    expect(
      deriveWithdrawalOrigin({
        kind: 'program',
        notes: 'Employer withdrew this posting.',
        openingStatus: 'published',
      }),
    ).toBeNull();
  });

  it('student marker wins when both appear', () => {
    expect(
      deriveWithdrawalOrigin({
        kind: 'program',
        notes: 'Employer withdrew this posting.\nWithdrawal Reason: Student cancelled',
        openingStatus: 'cancelled',
      }),
    ).toBe('student');
  });

  it('no marker is unknown', () => {
    expect(deriveWithdrawalOrigin({ kind: 'program', notes: 'Preferred Location: Pune' })).toBeNull();
    expect(deriveWithdrawalOrigin({ kind: 'program', notes: null })).toBeNull();
    expect(deriveWithdrawalOrigin()).toBeNull();
  });

  it('markers match the code that writes them', () => {
    const root = path.resolve(__dirname, '..', '..');
    const cancelRoute = fs.readFileSync(
      path.join(root, 'app', 'api', 'student', 'program-applications', 'cancel', 'route.js'),
      'utf8',
    );
    const publishState = fs.readFileSync(path.join(root, 'lib', 'jobPostingPublishState.js'), 'utf8');
    expect(cancelRoute).toContain(STUDENT_WITHDRAWAL_NOTE_MARKER);
    expect(publishState).toContain(EMPLOYER_WITHDRAW_NOTE_MARKER);
  });
});

describe('resolveTrackerOfferState', () => {
  const drive = { kind: 'drive', id: 'app-1', driveId: 'drive-1', status: 'selected' };
  const program = { kind: 'program', id: 'pa-1', status: 'selected' };
  const offer = (over = {}) => ({
    id: 'o1',
    status: 'pending',
    deadline: FUTURE,
    applicationId: 'app-1',
    programApplicationId: null,
    driveId: 'drive-1',
    isLatest: 1,
    createdAt: '2026-12-05T00:00:00.000Z',
    ...over,
  });

  it('is null for rows that are not selected', () => {
    expect(resolveTrackerOfferState({ ...drive, status: 'shortlisted' }, [offer()], NOW)).toBeNull();
  });

  it('no offer yet', () => {
    expect(resolveTrackerOfferState(drive, [], NOW)).toEqual({ state: 'awaiting_formal_offer', offer: null });
    expect(resolveTrackerOfferState(drive, null, NOW).state).toBe('awaiting_formal_offer');
  });

  it('pending with a future deadline', () => {
    expect(resolveTrackerOfferState(drive, [offer()], NOW).state).toBe('offer_pending');
  });

  it('pending with no deadline never expires', () => {
    expect(resolveTrackerOfferState(drive, [offer({ deadline: null })], NOW).state).toBe('offer_pending');
  });

  it('pending but past its deadline is shown as expired without any write', () => {
    expect(resolveTrackerOfferState(drive, [offer({ deadline: PAST })], NOW).state).toBe('offer_expired');
  });

  it('pending aliases count as pending', () => {
    expect(resolveTrackerOfferState(drive, [offer({ status: 'offered' })], NOW).state).toBe('offer_pending');
    expect(resolveTrackerOfferState(drive, [offer({ status: 'awaiting_response' })], NOW).state).toBe(
      'offer_pending',
    );
  });

  it.each([
    ['accepted', 'offer_accepted'],
    ['rejected', 'offer_declined'],
    ['declined', 'offer_declined'],
    ['expired', 'offer_expired'],
    ['revoked', 'offer_revoked'],
  ])('%s -> %s', (status, state) => {
    expect(resolveTrackerOfferState(drive, [offer({ status })], NOW).state).toBe(state);
  });

  it('matches a drive offer by drive id when application_id is missing', () => {
    const o = offer({ applicationId: null });
    expect(resolveTrackerOfferState(drive, [o], NOW).state).toBe('offer_pending');
  });

  it('matches a program offer by program_application_id', () => {
    const o = offer({ applicationId: null, driveId: null, programApplicationId: 'pa-1' });
    expect(resolveTrackerOfferState(program, [o], NOW).state).toBe('offer_pending');
  });

  it('does not match another application with the same company and role text', () => {
    const other = offer({
      id: 'o-other',
      applicationId: 'app-2',
      driveId: 'drive-2',
      company: 'Acme',
      role: 'Engineer',
    });
    expect(findOffersForTrackerApplication([other], { ...drive, company: 'Acme', role: 'Engineer' })).toEqual([]);
    expect(resolveTrackerOfferState({ ...drive, company: 'Acme', role: 'Engineer' }, [other], NOW).state).toBe(
      'awaiting_formal_offer',
    );
  });

  it('a program application is not matched by a drive id or a drive application id', () => {
    const o = offer({ applicationId: 'pa-1', driveId: 'drive-1', programApplicationId: null });
    expect(resolveTrackerOfferState(program, [o], NOW).state).toBe('awaiting_formal_offer');
  });

  it('prefers the actionable pending offer, then the latest, among several', () => {
    const older = offer({ id: 'old', status: 'rejected', isLatest: 0, createdAt: '2026-11-01T00:00:00.000Z' });
    const latestDeclined = offer({ id: 'latest', status: 'rejected', isLatest: 1, createdAt: '2026-12-01T00:00:00.000Z' });
    const pending = offer({ id: 'pend', status: 'pending', isLatest: 0, createdAt: '2026-10-01T00:00:00.000Z' });

    expect(resolveTrackerOfferState(drive, [older, latestDeclined, pending], NOW).offer.id).toBe('pend');
    expect(resolveTrackerOfferState(drive, [older, latestDeclined], NOW).offer.id).toBe('latest');
  });

  it('an expired pending offer does not outrank a latest accepted one', () => {
    const expiredPending = offer({ id: 'p', status: 'pending', deadline: PAST, isLatest: 0 });
    const accepted = offer({ id: 'a', status: 'accepted', isLatest: 1 });
    expect(resolveTrackerOfferState(drive, [expiredPending, accepted], NOW).offer.id).toBe('a');
  });
});

describe('computeActionRequired', () => {
  it('pending offer on an Outcomes row', () => {
    expect(computeActionRequired({ view: 'outcomes', offerState: 'offer_pending' })).toBe(true);
  });

  it('PPO waiting for the student', () => {
    expect(computeActionRequired({ view: 'outcomes', ppoStatus: 'pending_student' })).toBe(true);
    expect(computeActionRequired({ view: 'active', ppoStatus: 'pending_student' })).toBe(true);
  });

  it('never on a withdrawn row, even with a pending offer', () => {
    expect(computeActionRequired({ view: 'withdrawn', offerState: 'offer_pending' })).toBe(false);
    expect(computeActionRequired({ view: 'withdrawn', ppoStatus: 'pending_student' })).toBe(false);
  });

  it('never on an incomplete draft', () => {
    expect(computeActionRequired({ view: 'incomplete', offerState: 'offer_pending' })).toBe(false);
  });

  it('not for expired, declined, accepted offers or settled PPO', () => {
    for (const offerState of ['offer_expired', 'offer_declined', 'offer_accepted', 'offer_revoked', 'awaiting_formal_offer']) {
      expect(computeActionRequired({ view: 'outcomes', offerState })).toBe(false);
    }
    expect(computeActionRequired({ view: 'outcomes', ppoStatus: 'accepted' })).toBe(false);
    expect(computeActionRequired()).toBe(false);
  });
});

describe('opening type, links and counts', () => {
  it('maps opening types', () => {
    expect(trackerOpeningType('drive', null)).toBe('placement_drive');
    expect(trackerOpeningType('program', 'hackathon')).toBe('hackathon');
    expect(trackerOpeningType('program', '')).toBe('program');
  });

  it('links point to the existing pages and never to a withdraw route', () => {
    expect(trackerLinksFor('placement_drive')).toEqual({
      myApplications: '/dashboard/student/applications/drives',
      offers: '/dashboard/student/offers',
      ppo: '/dashboard/student/internship-ppo',
    });
    expect(trackerLinksFor('internship').myApplications).toBe('/dashboard/student/applications/internships');
    expect(trackerLinksFor('short_project').myApplications).toBe('/dashboard/student/applications/projects');
    expect(trackerLinksFor('hackathon').myApplications).toBe('/dashboard/student/applications/hackathons');
    expect(trackerLinksFor('full_time').myApplications).toBe('/dashboard/student/applications/jobs');
    expect(trackerLinksFor('contract').myApplications).toBe('/dashboard/student/applications/jobs');
  });

  it('counts each item once by view and counts actions separately', () => {
    const items = [
      { view: 'active' },
      { view: 'active', actionRequired: true },
      { view: 'outcomes', actionRequired: true },
      { view: 'incomplete' },
      { view: 'withdrawn' },
    ];
    expect(countTrackerItems(items)).toEqual({
      active: 2,
      incomplete: 1,
      outcomes: 1,
      withdrawn: 1,
      needsAction: 2,
    });
    expect(countTrackerItems(null)).toEqual({ active: 0, incomplete: 0, outcomes: 0, withdrawn: 0, needsAction: 0 });
  });
});
