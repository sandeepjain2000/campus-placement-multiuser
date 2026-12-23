/**
 * @jest-environment jsdom
 *
 * Job Tracker page. SWR, toasts and the CV list are mocked; fetch records every request so the
 * tests can assert which endpoints a user action reaches.
 */
const React = require('react');
const { render, screen, fireEvent, waitFor } = require('@testing-library/react');

if (typeof window.PointerEvent === 'undefined') window.PointerEvent = window.MouseEvent;

const mockMutate = jest.fn(async () => {});
const mockAddToast = jest.fn();
let mockSwr;

jest.mock('swr', () => ({
  __esModule: true,
  default: () => mockSwr,
  mutate: jest.fn(),
}));
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: mockAddToast }) }));
jest.mock('@/lib/studentCvLoadClient', () => {
  const actual = jest.requireActual('@/lib/studentCvLoadClient');
  return {
    ...actual,
    fetchStudentCvListClassified: jest.fn(async () => ({
      status: 'ok',
      legacy: false,
      items: [
        { id: 'cv-a', label: 'Default CV', isDefault: true, isVerified: false, archivedAt: null },
        { id: 'cv-b', label: 'Product CV', isDefault: false, isVerified: false, archivedAt: null },
      ],
      cvVerification: { required: false },
    })),
  };
});

const JobTrackerPage = require('../page').default;

const links = {
  myApplications: '/dashboard/student/applications/internships',
  offers: '/dashboard/student/offers',
  ppo: '/dashboard/student/internship-ppo',
};
const base = {
  website: null, stage: null, status: null, currentRound: null, appliedAt: '2026-11-02T00:00:00.000Z', openingStatus: 'published',
  offer: null, ppo: null, interview: null, withdrawalOrigin: null, actionRequired: false, draft: null, links,
};
const app = (over) => ({ ...base, kind: 'program', view: 'active', stage: 'awaiting_review', status: 'applied', openingType: 'internship', ...over });
const programDraft = {
  ...base, key: 'draft:d1', kind: 'draft', id: 'd1', view: 'incomplete', openingType: 'internship', title: 'Open role', company: 'Gamma',
  draft: { driveId: null, jobId: 'job-9', cvId: 'cv-b', locationPreference: null, blockReason: null },
};
const driveDraft = {
  ...base, key: 'draft:d2', kind: 'draft', id: 'd2', view: 'incomplete', openingType: 'placement_drive', title: 'Campus drive', company: 'Delta',
  draft: { driveId: 'drive-3', jobId: null, cvId: 'cv-b', locationPreference: 'Pune', blockReason: null },
};

function setData(items, extra = {}) {
  const counts = { active: 0, incomplete: 0, outcomes: 0, withdrawn: 0, needsAction: 0 };
  for (const i of items) {
    counts[i.view] += 1;
    if (i.actionRequired) counts.needsAction += 1;
  }
  mockSwr = { data: { audience: 'student', offersUnavailable: false, counts, items, ...extra }, error: undefined, isLoading: false, mutate: mockMutate };
}

const fetchCalls = () => global.fetch.mock.calls.map(([url, opts]) => ({ url, method: opts?.method || 'GET', body: opts?.body ? JSON.parse(opts.body) : null }));

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true }) }));
});

const openTab = (name) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));

describe('layout', () => {
  it('shows the four tabs with counts and starts on Active', () => {
    setData([app({ key: 'a', id: 'a', title: 'Intern', company: 'Acme' }), programDraft]);
    render(React.createElement(JobTrackerPage));
    expect(screen.getByRole('heading', { name: 'Job Tracker' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Active (1)' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Incomplete (1)' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Outcomes' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Withdrawn' })).toBeTruthy();
    expect(screen.getByText('Intern')).toBeTruthy();
    expect(screen.queryByText('Open role')).toBeNull(); // the draft is only in Incomplete
  });

  it('each tab has an empty state with a reason, and the Incomplete one says opening a form saves nothing', () => {
    setData([]);
    render(React.createElement(JobTrackerPage));
    expect(screen.getByText('No active applications')).toBeTruthy();
    openTab('Incomplete');
    expect(screen.getByText(/saves nothing/i)).toBeTruthy();
    openTab('Outcomes');
    expect(screen.getByText('No outcomes yet')).toBeTruthy();
    openTab('Withdrawn');
    expect(screen.getByText('Nothing withdrawn')).toBeTruthy();
  });

  it('alumni get the alumni browse link in the empty state', () => {
    setData([], { audience: 'alumni' });
    render(React.createElement(JobTrackerPage));
    expect(screen.getByText('Browse alumni jobs').closest('a').getAttribute('href')).toBe('/dashboard/alumni/jobs');
  });

  it('shows an error without crashing', () => {
    mockSwr = { data: undefined, error: new Error('Failed to load your applications'), isLoading: false, mutate: mockMutate };
    render(React.createElement(JobTrackerPage));
    expect(screen.getByText('Could not load your applications')).toBeTruthy();
  });

  it('tells the student when offer details are unavailable', () => {
    setData([app({ key: 'a', id: 'a' })], { offersUnavailable: true });
    render(React.createElement(JobTrackerPage));
    expect(screen.getByText('Offer details are unavailable right now')).toBeTruthy();
  });

  it('the needs-your-action filter is disabled when nothing needs action, and narrows every tab when on', () => {
    setData([app({ key: 'a', id: 'a' })]);
    const { unmount } = render(React.createElement(JobTrackerPage));
    expect(screen.getByRole('button', { name: /needs your action/i }).disabled).toBe(true);
    unmount();

    setData([
      app({ key: 'a', id: 'a', title: 'Calm role' }),
      app({ key: 'b', id: 'b', title: 'Urgent role', view: 'outcomes', stage: 'selected', status: 'selected', actionRequired: true,
        offer: { id: 'o1', state: 'offer_pending', deadline: null, actionRequired: true } }),
    ]);
    render(React.createElement(JobTrackerPage));
    fireEvent.click(screen.getByRole('button', { name: /needs your action \(1\)/i }));
    expect(screen.getByRole('tab', { name: 'Outcomes (1)' })).toBeTruthy();
    expect(screen.getByText('Nothing needs your action here')).toBeTruthy(); // Active tab now empty
    openTab('Outcomes');
    expect(screen.getByText('Urgent role')).toBeTruthy();
    expect(screen.queryByText('Calm role')).toBeNull();
  });
});

describe('resume and submit', () => {
  it('a program draft: Resume reopens the dialog with the saved CV, and Submit makes one call to the existing endpoint and none to the draft endpoints', async () => {
    setData([programDraft]);
    render(React.createElement(JobTrackerPage));
    openTab('Incomplete');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));

    await screen.findByText('Apply to Open role');
    await waitFor(() => expect(screen.getByRole('radio', { name: /product cv/i }).getAttribute('aria-checked')).toBe('true'));
    expect(fetchCalls()).toHaveLength(0); // reopening the dialog calls nothing

    fireEvent.click(screen.getByRole('button', { name: /submit application/i }));
    await waitFor(() => expect(fetchCalls()).toHaveLength(1));

    const [call] = fetchCalls();
    expect(call).toMatchObject({ url: '/api/student/program-applications', method: 'POST', body: { jobId: 'job-9', cvId: 'cv-b' } });
    expect(fetchCalls().some((c) => c.url.includes('application-drafts'))).toBe(false);
    await waitFor(() => expect(mockMutate).toHaveBeenCalled());
  });

  it('a drive draft: location is restored and editable, and Submit makes one call to the existing drive endpoint', async () => {
    setData([driveDraft]);
    render(React.createElement(JobTrackerPage));
    openTab('Incomplete');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));

    await screen.findByText('Apply to Delta');
    const location = await screen.findByLabelText(/preferred location/i);
    expect(location.value).toBe('Pune');
    fireEvent.change(location, { target: { value: 'Goa' } });
    await waitFor(() => expect(screen.getByRole('radio', { name: /product cv/i }).getAttribute('aria-checked')).toBe('true'));

    fireEvent.click(screen.getByRole('button', { name: /submit application/i }));
    await waitFor(() => expect(fetchCalls()).toHaveLength(1));

    expect(fetchCalls()[0]).toMatchObject({
      url: '/api/student/applications',
      method: 'POST',
      body: { drive_id: 'drive-3', location_preference: 'Goa', cvId: 'cv-b' },
    });
    expect(fetchCalls().some((c) => c.url.includes('application-drafts'))).toBe(false);
  });

  it('a refused program submit shows the server reason, leaves the draft alone and deletes nothing', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 409, json: async () => ({ error: 'This opening is not accepting applications' }) }));
    setData([programDraft]);
    render(React.createElement(JobTrackerPage));
    openTab('Incomplete');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    await screen.findByText('Apply to Open role');
    await waitFor(() => expect(screen.getByRole('radio', { name: /product cv/i }).getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(screen.getByRole('button', { name: /submit application/i }));

    await waitFor(() => expect(mockAddToast).toHaveBeenCalledWith('This opening is not accepting applications', 'error'));
    expect(fetchCalls()).toHaveLength(1); // only the refused submit; no draft discard or save
    expect(fetchCalls()[0].url).toBe('/api/student/program-applications');
    expect(mockMutate).not.toHaveBeenCalled(); // nothing changed, so nothing to refresh
  });

  it('a refused drive submit keeps the dialog open so the student can change the choice', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: 'This drive date has passed. You can no longer apply.' }) }));
    setData([driveDraft]);
    render(React.createElement(JobTrackerPage));
    openTab('Incomplete');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    await screen.findByText('Apply to Delta');
    await waitFor(() => expect(screen.getByRole('radio', { name: /product cv/i }).getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(screen.getByRole('button', { name: /submit application/i }));

    await waitFor(() => expect(mockAddToast).toHaveBeenCalledWith('This drive date has passed. You can no longer apply.', 'warning'));
    expect(screen.getByText('Apply to Delta')).toBeTruthy();
    expect(mockMutate).not.toHaveBeenCalled();
  });

  it('Save draft in the resumed dialog is the only way a draft endpoint is called, and it submits nothing', async () => {
    setData([programDraft]);
    render(React.createElement(JobTrackerPage));
    openTab('Incomplete');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    await screen.findByText('Apply to Open role');
    await waitFor(() => expect(screen.getByRole('radio', { name: /product cv/i }).getAttribute('aria-checked')).toBe('true'));

    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));
    await waitFor(() => expect(fetchCalls()).toHaveLength(1));
    expect(fetchCalls()[0]).toMatchObject({ url: '/api/student/application-drafts', method: 'POST', body: { jobId: 'job-9', cvId: 'cv-b' } });
    expect(fetchCalls().some((c) => c.url.includes('program-applications'))).toBe(false);
  });

  it('a draft that cannot be submitted cannot be resumed, so no dialog opens and nothing is called', () => {
    setData([{ ...programDraft, draft: { ...programDraft.draft, blockReason: 'This opening is not accepting applications.' } }]);
    render(React.createElement(JobTrackerPage));
    openTab('Incomplete');
    expect(screen.getByText('This opening is not accepting applications.')).toBeTruthy();
    const resume = screen.getByRole('button', { name: 'Resume' });
    expect(resume.disabled).toBe(true);
    fireEvent.click(resume);
    expect(screen.queryByText('Apply to Open role')).toBeNull();
    expect(fetchCalls()).toHaveLength(0);
  });
});

describe('discard', () => {
  it('asks first, then calls the discard endpoint once and refreshes', async () => {
    setData([programDraft]);
    render(React.createElement(JobTrackerPage));
    openTab('Incomplete');
    fireEvent.click(screen.getByRole('button', { name: /discard/i }));

    await screen.findByText('Discard this draft?');
    expect(fetchCalls()).toHaveLength(0);
    expect(screen.getByText(/nothing is withdrawn/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard draft' }));

    await waitFor(() => expect(fetchCalls()).toHaveLength(1));
    expect(fetchCalls()[0]).toMatchObject({ url: '/api/student/application-drafts/d1', method: 'DELETE' });
    await waitFor(() => expect(mockMutate).toHaveBeenCalled());
  });

  it('cancelling the confirmation deletes nothing', async () => {
    setData([programDraft]);
    render(React.createElement(JobTrackerPage));
    openTab('Incomplete');
    fireEvent.click(screen.getByRole('button', { name: /discard/i }));
    await screen.findByText('Discard this draft?');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(fetchCalls()).toHaveLength(0);
  });
});
