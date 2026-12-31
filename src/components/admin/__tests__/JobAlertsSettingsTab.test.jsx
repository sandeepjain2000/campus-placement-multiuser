/**
 * @jest-environment jsdom
 */
/** Super Admin Job alerts tab (D15, AC-25, FR-26, FR-37). fetch is mocked. */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import JobAlertsSettingsTab, { skipReasonLabel } from '@/components/admin/JobAlertsSettingsTab';

const mockAddToast = jest.fn();
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: mockAddToast }) }));
// The Base UI popup is not practical in jsdom; a plain select stands in, as in skillInsightsViews.test.jsx.
jest.mock('@/components/AdminFilterSelect', () => ({
  __esModule: true,
  default: ({ items, value, onValueChange, disabled, 'aria-label': label }) => (
    <select aria-label={label} value={value} disabled={disabled} onChange={(e) => onValueChange(e.target.value)}>
      {items.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
    </select>
  ),
}));
if (typeof window.PointerEvent === 'undefined') window.PointerEvent = window.MouseEvent;

const base = () => ({
  readiness: { migration133: true, migration134: true, providerConfigured: true, runtimeEmailAllowed: false },
  platformEmailEnabled: false,
  maxPilotRecipients: 3,
  campuses: [
    { tenantId: 't1', name: 'Alpha College', mode: 'off', activatedAt: null, events30d: {} },
    { tenantId: 't2', name: 'Beta Institute', mode: 'in_app', activatedAt: '2026-12-01T00:00:00Z', events30d: { done: 3, skipped: 1, error: 0 } },
  ],
  pilot: [],
  recentSkipped: [{ tenantId: 't2', campus: 'Beta Institute', kind: 'internship', opportunityId: 'o1', title: 'Old Internship', reason: 'predates_activation', at: '2026-12-10T00:00:00Z' }],
});
let state;
let patches;

beforeEach(() => {
  mockAddToast.mockClear();
  patches = [];
  state = base();
  global.fetch = jest.fn(async (url, opts = {}) => {
    if (opts.method === 'PATCH') {
      const body = JSON.parse(opts.body);
      patches.push(body);
      if (body.action === 'confirm_pilot' && body.email === 'bad@example.test') return { ok: false, json: async () => ({ error: 'Test and reserved domains cannot be confirmed as pilot recipients.' }) };
      if (body.action === 'set_mode') state.campuses.find((c) => c.tenantId === body.tenantId).mode = body.mode;
      if (body.action === 'set_email_switch') state.platformEmailEnabled = body.enabled;
      if (body.action === 'confirm_pilot') state.pilot.push({ userId: 'u9', name: 'Asha', maskedEmail: 'q***@gmail.com', campus: 'Alpha College', confirmedAt: '2026-12-30T00:00:00Z', optedIn: false, addressStillMatches: true });
      if (body.action === 'remove_pilot') state.pilot = [];
      return { ok: true, json: async () => ({ success: true, ...state }) };
    }
    return { ok: true, json: async () => state };
  });
  window.confirm = jest.fn(() => true);
});

const view = () => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><JobAlertsSettingsTab /></SWRConfig>);

describe('Job alerts settings tab', () => {
  test('shows readiness with words and not colour alone, campuses, and what was left out', async () => {
    view();
    expect(await screen.findByText('Alpha College')).toBeInTheDocument();
    const ready = screen.getByText('Job alert tables (migration 134)').nextElementSibling;
    expect(ready).toHaveTextContent('Ready');
    expect(screen.getByText('This server is allowed to send job alert email').nextElementSibling).toHaveTextContent('No, only the live site sends');
    expect(screen.getByText('3 alerted, 1 left out, 0 failed')).toBeInTheDocument();
    expect(screen.getByText('Old Internship')).toBeInTheDocument();
    expect(screen.getByText('Published before alerts were switched on for this campus')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/zepto|zoho/i);
  });

  test('the email switch starts off, and turning it on asks first and then calls the API', async () => {
    view();
    expect(await screen.findByText('Email is off')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on email' }));
    expect(window.confirm).toHaveBeenCalled();
    await waitFor(() => expect(patches).toEqual([{ action: 'set_email_switch', enabled: true }]));
    expect(await screen.findByText('Email is on')).toBeInTheDocument();
  });

  test('declining the confirmation sends nothing', async () => {
    window.confirm = jest.fn(() => false);
    view();
    await screen.findByText('Email is off');
    fireEvent.click(screen.getByRole('button', { name: 'Turn on email' }));
    expect(patches).toEqual([]);
  });

  test('the emergency stop turns email off immediately, with no confirmation step', async () => {
    state.platformEmailEnabled = true;
    view();
    await screen.findByText('Email is on');
    fireEvent.click(screen.getByRole('button', { name: 'Turn off email now' }));
    await waitFor(() => expect(patches).toEqual([{ action: 'set_email_switch', enabled: false }]));
    expect(window.confirm).not.toHaveBeenCalled();
    expect(await screen.findByText('Email is off')).toBeInTheDocument();
  });

  test('email cannot be turned on while the tables or the provider are not ready, and the reason is stated', async () => {
    state.readiness = { ...state.readiness, migration133: false, providerConfigured: false };
    view();
    await screen.findByText('Email is off');
    expect(screen.getByRole('button', { name: 'Turn on email' })).toBeDisabled();
    expect(screen.getByText(/cannot be turned on until the tables and the provider above are ready/i)).toBeInTheDocument();
  });

  test('a campus mode can be changed from the table', async () => {
    view();
    const select = await screen.findByLabelText('Job alert mode for Alpha College');
    expect(select).toHaveValue('off');
    fireEvent.change(select, { target: { value: 'in_app' } });
    await waitFor(() => expect(patches).toEqual([{ action: 'set_mode', tenantId: 't1', mode: 'in_app' }]));
    await waitFor(() => expect(screen.getByLabelText('Job alert mode for Alpha College')).toHaveValue('in_app'));
  });

  test('pilot: a recipient is confirmed by sign-in email, shown masked, and can be removed', async () => {
    view();
    const input = await screen.findByLabelText('Sign-in email of a student or alumnus');
    fireEvent.change(input, { target: { value: 'qa.alias+1@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm recipient' }));
    await waitFor(() => expect(patches).toEqual([{ action: 'confirm_pilot', email: 'qa.alias+1@gmail.com' }]));
    expect(await screen.findByText('q***@gmail.com')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('qa.alias+1@gmail.com');
    expect(input).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(patches[1]).toEqual({ action: 'remove_pilot', userId: 'u9' }));
  });

  test('a refused confirmation shows the reason and keeps what was typed', async () => {
    view();
    const input = await screen.findByLabelText('Sign-in email of a student or alumnus');
    fireEvent.change(input, { target: { value: 'bad@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm recipient' }));
    await waitFor(() => expect(mockAddToast).toHaveBeenCalledWith('Test and reserved domains cannot be confirmed as pilot recipients.', 'warning'));
    expect(input).toHaveValue('bad@example.test');
  });

  test('a loading failure is shown as an error, not an empty screen', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, json: async () => ({ error: 'Unauthorized' }) }));
    view();
    expect(await screen.findByText('Unauthorized')).toBeInTheDocument();
  });

  test('skip reasons read as plain language', () => {
    expect(skipReasonLabel('approved_before_activation')).toBe('Approved before alerts were switched on');
    expect(skipReasonLabel('prior_visibility_evidence:application')).toBe('Students had already seen or acted on it');
    expect(skipReasonLabel('not_open')).toBe('No longer open when it was approved');
    expect(skipReasonLabel('something new')).toBe('Left out to avoid repeating an old alert');
    expect(within(document.body).queryByText(/predates_activation/)).toBeNull();
  });
});
