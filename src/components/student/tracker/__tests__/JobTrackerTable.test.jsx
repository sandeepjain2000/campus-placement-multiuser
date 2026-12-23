/**
 * @jest-environment jsdom
 */
const React = require('react');
const { render, screen, fireEvent, within } = require('@testing-library/react');
const JobTrackerTable = require('../JobTrackerTable').default;

const links = {
  myApplications: '/dashboard/student/applications/internships',
  offers: '/dashboard/student/offers',
  ppo: '/dashboard/student/internship-ppo',
};

const row = (over = {}) => ({
  key: 'program:1', kind: 'program', id: '1', openingType: 'internship', title: 'Backend Intern', company: 'Acme',
  website: null, view: 'active', stage: 'awaiting_review', status: 'applied', currentRound: null,
  appliedAt: '2026-11-02T00:00:00.000Z', openingStatus: 'published', offer: null, ppo: null, interview: null,
  withdrawalOrigin: null, actionRequired: false, draft: null, links, ...over,
});

const renderTable = (items, props = {}) =>
  render(
    React.createElement(JobTrackerTable, {
      items,
      view: 'active',
      onResume: jest.fn(),
      onDiscard: jest.fn(),
      ...props,
    }),
  );

describe('JobTrackerTable', () => {
  it('shows every status as text with an icon, never colour alone', () => {
    const statuses = ['applied', 'shortlisted', 'in_progress', 'on_hold', 'selected', 'rejected', 'withdrawn'];
    const items = statuses.map((status, i) =>
      row({ key: `p${i}`, id: String(i), status, view: status === 'withdrawn' ? 'withdrawn' : 'active', company: `Co${i}` }),
    );
    renderTable(items);
    for (const label of ['Pending review', 'Shortlisted', 'Interview in progress', 'On waitlist', 'Selected', 'Not qualified', 'Withdrawn']) {
      const badge = screen.getByText(label);
      expect(badge.textContent.trim()).not.toBe('');
      expect(badge.querySelector('svg')).not.toBeNull(); // icon beside the text
    }
  });

  it('never offers Withdraw, here or anywhere on the row', () => {
    renderTable([row({ status: 'applied' }), row({ key: 'p2', id: '2', status: 'shortlisted' })]);
    expect(screen.queryByText(/^withdraw$/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /withdraw/i })).toBeNull();
    expect(screen.queryByText(/withdraw/i)).toBeNull();
  });

  it('links each application to its My Applications page', () => {
    renderTable([row()]);
    expect(screen.getByText('My Applications').closest('a').getAttribute('href')).toBe(links.myApplications);
  });

  it('a pending offer shows Needs your action, the deadline and a link to My Offers', () => {
    renderTable(
      [
        row({
          status: 'selected', view: 'outcomes', stage: 'selected', actionRequired: true,
          offer: { id: 'o1', state: 'offer_pending', deadline: '2026-12-20T00:00:00.000Z', actionRequired: true },
        }),
      ],
      { view: 'outcomes' },
    );
    expect(screen.getByText('Needs your action')).toBeTruthy();
    expect(screen.getByText(/Respond by/)).toBeTruthy();
    expect(screen.getByText('Offer waiting for your response')).toBeTruthy();
    expect(screen.getByText('Respond to offer').closest('a').getAttribute('href')).toBe(links.offers);
  });

  it('an offer with no deadline shows no deadline text', () => {
    renderTable(
      [row({ status: 'selected', view: 'outcomes', actionRequired: true, offer: { id: 'o1', state: 'offer_pending', deadline: null, actionRequired: true } })],
      { view: 'outcomes' },
    );
    expect(screen.queryByText(/Respond by/)).toBeNull();
  });

  it('a PPO waiting for the student links to the PPO page and shows no deadline', () => {
    renderTable(
      [row({ status: 'selected', view: 'outcomes', actionRequired: true, ppo: { status: 'pending_student', actionRequired: true } })],
      { view: 'outcomes' },
    );
    expect(screen.getByText('PPO waiting for your response')).toBeTruthy();
    expect(screen.getByText('Respond to PPO').closest('a').getAttribute('href')).toBe(links.ppo);
    expect(screen.queryByText(/Respond by/)).toBeNull();
  });

  it('declined and expired offers show no action', () => {
    renderTable(
      [
        row({ key: 'a', id: 'a', status: 'selected', view: 'outcomes', offer: { id: 'o1', state: 'offer_declined', deadline: null, actionRequired: false } }),
        row({ key: 'b', id: 'b', status: 'selected', view: 'outcomes', offer: { id: 'o2', state: 'offer_expired', deadline: null, actionRequired: false } }),
      ],
      { view: 'outcomes' },
    );
    expect(screen.getByText('Offer declined')).toBeTruthy();
    expect(screen.getByText('Offer expired')).toBeTruthy();
    expect(screen.queryByText('Needs your action')).toBeNull();
    expect(screen.queryByText('Respond to offer')).toBeNull();
  });

  it('shows interview details as information only, with no confirm or reschedule control', () => {
    renderTable([
      row({ kind: 'drive', openingType: 'placement_drive', status: 'shortlisted', stage: 'in_progress', interview: { date: '2099-01-01', time: '10:30', venue: 'Lab 3', mode: 'on_campus' } }),
    ]);
    expect(screen.getByText(/Drive schedule/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /confirm|rsvp|reschedule|join/i })).toBeNull();
  });

  it('withdrawn rows say who withdrew only when known', () => {
    renderTable(
      [
        row({ key: 'a', id: 'a', status: 'withdrawn', view: 'withdrawn', withdrawalOrigin: 'student' }),
        row({ key: 'b', id: 'b', status: 'withdrawn', view: 'withdrawn', withdrawalOrigin: 'employer' }),
        row({ key: 'c', id: 'c', status: 'withdrawn', view: 'withdrawn', withdrawalOrigin: null }),
      ],
      { view: 'withdrawn' },
    );
    expect(screen.getByText('Withdrawn by you')).toBeTruthy();
    expect(screen.getByText('Withdrawn by the employer')).toBeTruthy();
    expect(screen.getByText('Withdrawn')).toBeTruthy();
  });

  it('notes when an active application belongs to a cancelled or closed opening', () => {
    renderTable([row({ openingStatus: 'cancelled' }), row({ key: 'p2', id: '2', openingStatus: 'closed' })]);
    expect(screen.getByText('This opening was cancelled')).toBeTruthy();
    expect(screen.getByText('This opening is closed')).toBeTruthy();
  });
});

describe('Incomplete rows', () => {
  const draft = (over = {}, draftOver = {}) =>
    row({
      key: 'draft:1', kind: 'draft', id: 'd1', view: 'incomplete', stage: null, status: null,
      draft: { driveId: null, jobId: 'job-1', cvId: 'cv-1', locationPreference: null, blockReason: null, ...draftOver },
      ...over,
    });

  it('shows Draft saved with a Saved heading, Resume and Discard', () => {
    const onResume = jest.fn();
    const onDiscard = jest.fn();
    const item = draft();
    renderTable([item], { view: 'incomplete', onResume, onDiscard });

    expect(screen.getByText('Draft saved')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Saved' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(onResume).toHaveBeenCalledWith(item);
    fireEvent.click(screen.getByRole('button', { name: /discard/i }));
    expect(onDiscard).toHaveBeenCalledWith(item);
  });

  it('a draft that can no longer be submitted shows the reason and cannot be resumed', () => {
    const onResume = jest.fn();
    renderTable([draft({}, { blockReason: 'This opening is not accepting applications.' })], { view: 'incomplete', onResume });
    expect(screen.getByText('This opening is not accepting applications.')).toBeTruthy();
    const resume = screen.getByRole('button', { name: 'Resume' });
    expect(resume.disabled).toBe(true);
    fireEvent.click(resume);
    expect(onResume).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /discard/i }).disabled).toBe(false); // still removable
  });

  it('a draft is not shown as an application: no My Applications link, no offer actions', () => {
    renderTable([draft()], { view: 'incomplete' });
    expect(screen.queryByText('My Applications')).toBeNull();
    expect(screen.queryByText('Needs your action')).toBeNull();
  });
});

describe('table structure', () => {
  it('uses the responsive class and gives the Status column room (no blank badge cell)', () => {
    const { container } = renderTable([row()]);
    expect(container.querySelector('table').className).toContain('student-opportunities-table');
    const statusHead = screen.getByRole('columnheader', { name: 'Status' });
    expect(statusHead.className).toContain('min-w-[6.5rem]');
    const body = container.querySelector('tbody');
    const statusCell = within(body).getByText('Pending review').closest('td');
    expect(statusCell.getAttribute('data-label')).toBe('Status');
  });
});
