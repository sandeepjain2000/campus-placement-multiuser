/**
 * @jest-environment jsdom
 */
/**
 * SuperAdmin CV review tab and its place on Platform Settings (task C2.3/C2.4). `fetch` is mocked;
 * no request leaves the test and nothing is written.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ResumeReviewSettingsTab from '@/components/admin/ResumeReviewSettingsTab';
import AdminSettingsPage from '@/app/dashboard/admin/settings/page';
import { ToastProvider } from '@/components/ToastProvider';
import { RESUME_REVIEW_REASON_TEXT } from '@/lib/resumeReview/adminSettings';

const SETTINGS = { enabled: false, aiEnabled: false, localPerHour: 10, localPerDay: 30, aiPerHour: 5, aiPerDay: 15, aiDailyTokenBudget: null };
const reason = (code) => ({ code, text: RESUME_REVIEW_REASON_TEXT[code] });
const VIEW_OFF = {
  settings: SETTINGS,
  saved: false,
  status: {
    local: { on: false, reasons: [reason('feature_admin_off')] },
    ai: { on: false, reasons: [reason('feature_off'), reason('ai_admin_off'), reason('ai_no_key'), reason('ai_notice_not_approved')] },
    restrictions: { featureEmergencyOff: false, aiEmergencyOff: false, keyPresent: false, currentNoticeVersion: 'cv-review-v2', currentNoticeApproved: false, approvedNoticeCount: 0 },
    settingsCacheSeconds: 30,
  },
};
const USAGE = (days) => ({
  days,
  perInstance: true,
  summary: {
    rows: 3, truncated: false, reviewsLocal: 12, reviewsAi: 2, reused: 4, aiRequests: 2, aiOutcomes: { ok: 2 },
    promptTokens: 4100, completionTokens: 1200, estimatedCostUsd: 0.0021, providerFailures: 0,
    refusals: { rateLimited: 1, budget: 0, inProgress: 0, aiBusy: 0, aiInvalidOutput: 0 }, extractionFailures: { scanned: 1 },
    firstHour: null, lastHour: null,
  },
});

const jsonRes = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

// Base UI checkboxes dispatch pointer events, which jsdom lacks.
if (typeof window.PointerEvent === 'undefined') window.PointerEvent = window.MouseEvent;

let fetchMock;
beforeEach(() => {
  fetchMock = jest.fn(async (url, init = {}) => {
    const u = String(url);
    if (u.startsWith('/api/admin/settings/resume-review') && (!init.method || init.method === 'GET')) return jsonRes(200, VIEW_OFF);
    if (u.startsWith('/api/admin/resume-review/usage')) return jsonRes(200, USAGE(Number(new URL(u, 'http://x').searchParams.get('days'))));
    if (u === '/api/admin/settings') return jsonRes(200, { platformName: 'PlacementHub', timezone: 'Asia/Kolkata' });
    return jsonRes(404, { error: 'unexpected' });
  });
  global.fetch = fetchMock;
});
afterEach(() => {
  delete global.fetch;
});

const urls = () => fetchMock.mock.calls.map(([u]) => String(u));

describe('ResumeReviewSettingsTab', () => {
  test('shows status with every reason, restrictions, controls and the 7-day activity', async () => {
    render(<ResumeReviewSettingsTab />);
    const local = await screen.findByTestId('rr-status-local');
    expect(within(local).getByText('Off')).toBeTruthy();
    expect(within(local).getByText(RESUME_REVIEW_REASON_TEXT.feature_admin_off)).toBeTruthy();
    const ai = screen.getByTestId('rr-status-ai');
    for (const code of ['feature_off', 'ai_admin_off', 'ai_no_key', 'ai_notice_not_approved']) {
      expect(within(ai).getByText(RESUME_REVIEW_REASON_TEXT[code])).toBeTruthy();
    }
    expect(within(screen.getByTestId('rr-restrictions')).getByText('Not configured')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'CV review for students' })).toBeTruthy();
    expect(screen.getByLabelText('Local reviews per hour').value).toBe('10');
    expect(screen.getByText(/No token budget cap configured/)).toBeTruthy();
    const table = await screen.findByTestId('rr-activity-table');
    expect(within(table).getByText('Last 7 days')).toBeTruthy();
    expect(within(table).getByText('12')).toBeTruthy();
    // Reviews have no expiry and no scheduled clean-up (approved 2026-12-16): no such rows.
    expect(within(table).queryByText(/Expired reviews|Last clean-up/)).toBeNull();
    expect(within(table).queryByText('Not available yet')).toBeNull();
    expect(screen.getByText(/each server keeps its own counts/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Error logs' }).getAttribute('href')).toBe('/dashboard/admin/error-logs');
    expect(urls()).toEqual(['/api/admin/settings/resume-review', '/api/admin/resume-review/usage?days=7']);
  });

  test('SuperAdmin can approve the current consent notice from this tab', async () => {
    const notice = {
      currentNoticeVersion: 'cvreview-v5-2026-12-23',
      currentNoticeApproved: false,
      approvedByAdmin: false,
      approvedByEnv: false,
      paragraphs: ['Your CV text is shared with DeepSeek.'],
    };
    fetchMock.mockImplementation(async (url, init = {}) => {
      const u = String(url);
      if (u.startsWith('/api/admin/settings/resume-review') && init.method === 'PATCH') {
        return jsonRes(200, { success: true, ...VIEW_OFF, notices: { resumeReview: { ...notice, currentNoticeApproved: true, approvedByAdmin: true } } });
      }
      if (u.startsWith('/api/admin/settings/resume-review')) {
        return jsonRes(200, { ...VIEW_OFF, notices: { resumeReview: notice } });
      }
      if (u.startsWith('/api/admin/resume-review/usage')) return jsonRes(200, USAGE(7));
      return jsonRes(404, { error: 'unexpected' });
    });
    render(<ResumeReviewSettingsTab />);
    const approve = await screen.findByRole('button', { name: 'Approve this notice' });
    fireEvent.click(approve);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm approval' }));
    });
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(patch[1].body)).toEqual({
      noticeApproval: { target: 'resumeReview', action: 'approve', noticeVersion: 'cvreview-v5-2026-12-23' },
    });
    expect(await screen.findByText(/Consent notice approved/)).toBeTruthy();
  });

  test('switching to 30 days refetches activity only', async () => {
    render(<ResumeReviewSettingsTab />);
    await screen.findByTestId('rr-activity-table');
    fireEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
    await waitFor(() => expect(within(screen.getByTestId('rr-activity-table')).getByText('Last 30 days')).toBeTruthy());
    expect(urls().filter((u) => u.includes('/usage'))).toEqual([
      '/api/admin/resume-review/usage?days=7',
      '/api/admin/resume-review/usage?days=30',
    ]);
    expect(screen.getByRole('button', { name: 'Last 30 days' }).getAttribute('aria-pressed')).toBe('true');
  });

  test('Save is disabled until something changes; invalid input is caught before any request', async () => {
    render(<ResumeReviewSettingsTab />);
    const save = await screen.findByRole('button', { name: 'Save CV review settings' });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('AI reviews per hour'), { target: { value: '20' } });
    expect(save.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(save);
    });
    expect(screen.getByText('AI reviews per day cannot be lower than per hour.')).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });

  test('a valid save sends PATCH with the full validated body and shows the 30-second note', async () => {
    render(<ResumeReviewSettingsTab />);
    await screen.findByRole('checkbox', { name: 'CV review for students' });
    fetchMock.mockImplementationOnce(async (_u, init) => {
      const body = JSON.parse(init.body);
      return jsonRes(200, { success: true, ...VIEW_OFF, saved: true, settings: body, status: { ...VIEW_OFF.status, local: { on: true, reasons: [] } } });
    });
    fireEvent.click(screen.getByRole('checkbox', { name: 'CV review for students' }));
    fireEvent.change(screen.getByLabelText('Daily AI token budget'), { target: { value: '250000' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save CV review settings' }));
    });
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(patch[0]).toBe('/api/admin/settings/resume-review');
    expect(JSON.parse(patch[1].body)).toEqual({ ...SETTINGS, enabled: true, aiDailyTokenBudget: 250000 });
    expect((await screen.findByTestId('rr-save-message')).textContent).toMatch(/within 30 seconds/);
    expect(within(screen.getByTestId('rr-status-local')).getByText('On')).toBeTruthy();
  });

  test('server field errors are shown next to the field', async () => {
    render(<ResumeReviewSettingsTab />);
    await screen.findByRole('checkbox', { name: 'CV review for students' });
    fetchMock.mockImplementationOnce(async () => jsonRes(400, { error: 'Please correct the highlighted fields.', fields: { localPerDay: 'Server says no.' } }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'CV review for students' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save CV review settings' }));
    });
    expect(screen.getByText('Server says no.')).toBeTruthy();
    expect(screen.getByTestId('rr-save-message').textContent).toMatch(/highlighted fields/);
  });

  test('load failure shows an error alert', async () => {
    fetchMock.mockImplementationOnce(async () => jsonRes(401, { error: 'Unauthorized' }));
    render(<ResumeReviewSettingsTab />);
    expect(await screen.findByText('Unauthorized')).toBeTruthy();
  });
});

describe('Platform Settings page', () => {
  test('General tab does not load CV review data; opening the CV review tab does and hides the page Save', async () => {
    render(
      <ToastProvider>
        <AdminSettingsPage />
      </ToastProvider>,
    );
    await screen.findByRole('tab', { name: 'CV review' });
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeTruthy();
    expect(urls()).toEqual(['/api/admin/settings']);

    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'CV review' }));
    });
    await screen.findByTestId('rr-status-local');
    expect(urls()).toContain('/api/admin/settings/resume-review');
    expect(screen.queryByRole('button', { name: 'Save settings' })).toBeNull();
  });
});
