/**
 * @jest-environment jsdom
 */
/** Alerts inbox: the link action and the email preference card (AC-10, AC-12, AC-17, AC-18). fetch is mocked. */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import AlertsPage from '@/app/dashboard/alerts/page';

const mockAddToast = jest.fn();
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: mockAddToast }) }));
jest.mock('@/components/AlertsInboxSkeleton', () => ({ __esModule: true, default: () => <div>loading</div> }));

// Base UI checkboxes dispatch pointer events, which jsdom lacks.
if (typeof window.PointerEvent === 'undefined') window.PointerEvent = window.MouseEvent;

const mk = (id, title, link) => ({ id, title, message: `${title} message`, type: 'info', link, is_read: false, is_starred: false, created_at: new Date().toISOString() });
let inbox;
let pref;
let patches;

beforeEach(() => {
  mockAddToast.mockClear();
  patches = [];
  inbox = [
    mk('n1', 'New internship: Data Intern', '/dashboard/student/internships'),
    mk('n2', 'Hostile link', 'https://evil.test/x'),
    mk('n3', 'Protocol relative', '//evil.test/x'),
    mk('n4', 'No link', null),
  ];
  pref = { status: 200, body: { pilotEligible: false } };
  global.fetch = jest.fn(async (url, opts = {}) => {
    if (String(url).startsWith('/api/student/alert-preferences')) {
      if (opts.method === 'PATCH') {
        const body = JSON.parse(opts.body);
        patches.push(body);
        pref.body = { ...pref.body, emailEnabled: body.emailEnabled };
        return { ok: true, status: 200, json: async () => ({ success: true, ...pref.body }) };
      }
      return { ok: pref.status < 400, status: pref.status, json: async () => pref.body };
    }
    if (String(url).startsWith('/api/notifications') && opts.method === 'PATCH') return { ok: true, json: async () => ({}) };
    const mailbox = new URL(url, 'http://x').searchParams.get('mailbox');
    return { ok: true, json: async () => ({ notifications: mailbox === 'inbox' ? inbox : [], unreadCount: inbox.length, inboxCount: inbox.length, starredCount: 0, trashCount: 0 }) };
  });
});

const view = () => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><AlertsPage /></SWRConfig>);
const openAlert = async (title) => { fireEvent.click(await screen.findByText(title)); };

describe('Alerts inbox link action (AC-17)', () => {
  test('a same-site link gets an Open action pointing at it, and opening marks the alert read', async () => {
    view();
    await openAlert('New internship: Data Intern');
    const link = await screen.findByTestId('alert-open-link');
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/dashboard/student/internships');
    await waitFor(() => expect(global.fetch.mock.calls.some(([, o]) => o?.method === 'PATCH' && /"ids":\["n1"\]/.test(o.body))).toBe(true));
  });

  test.each(['Hostile link', 'Protocol relative', 'No link'])('%s gets no Open action', async (title) => {
    view();
    await openAlert(title);
    await screen.findAllByText(`${title} message`);
    expect(screen.queryByTestId('alert-open-link')).toBeNull();
  });
});

describe('Email preference card (AC-10, AC-18)', () => {
  test('a user outside the pilot sees no email option and no promise of one', async () => {
    view();
    await screen.findByText('New internship: Data Intern');
    expect(screen.queryByTestId('job-alert-email-preference')).toBeNull();
    expect(screen.queryByText(/email me when new alerts arrive/i)).toBeNull();
  });

  test('a user the API refuses (employer, admin) also sees nothing', async () => {
    pref = { status: 401, body: { error: 'Unauthorized' } };
    view();
    await screen.findByText('New internship: Data Intern');
    expect(screen.queryByTestId('job-alert-email-preference')).toBeNull();
  });

  test('a pilot user sees their masked sign-in address and can turn email alerts on and off', async () => {
    pref = { status: 200, body: { pilotEligible: true, emailEnabled: false, maskedAddress: 'q***@gmail.com', communicationDiffers: false } };
    view();
    const card = await screen.findByTestId('job-alert-email-preference');
    expect(card).toHaveTextContent('q***@gmail.com');
    expect(card).not.toHaveTextContent(/zepto|zoho/i);
    const box = screen.getByRole('checkbox', { name: /email me when new alerts arrive/i });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    await waitFor(() => expect(patches).toEqual([{ emailEnabled: true }]));
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /email me when new alerts arrive/i })).toBeChecked());
    expect(screen.getByRole('status')).toHaveTextContent('Email alerts are on.');
    fireEvent.click(screen.getByRole('checkbox', { name: /email me when new alerts arrive/i }));
    await waitFor(() => expect(patches).toEqual([{ emailEnabled: true }, { emailEnabled: false }]));
  });

  test('a different contact email is explained, because alert email goes to the sign-in address only', async () => {
    pref = { status: 200, body: { pilotEligible: true, emailEnabled: true, maskedAddress: 'q***@gmail.com', communicationDiffers: true } };
    view();
    const card = await screen.findByTestId('job-alert-email-preference');
    expect(card).toHaveTextContent(/different contact email/i);
    expect(card).toHaveTextContent(/sign-in address only/i);
  });

  test('a failed save is reported and the box returns to the saved state', async () => {
    pref = { status: 200, body: { pilotEligible: true, emailEnabled: false, maskedAddress: 'q***@gmail.com', communicationDiffers: false } };
    view();
    await screen.findByTestId('job-alert-email-preference');
    const original = global.fetch;
    global.fetch = jest.fn(async (url, opts = {}) => (opts.method === 'PATCH' && String(url).includes('alert-preferences')
      ? { ok: false, status: 500, json: async () => ({ error: 'Could not save your preference.' }) }
      : original(url, opts)));
    fireEvent.click(screen.getByRole('checkbox', { name: /email me when new alerts arrive/i }));
    await waitFor(() => expect(mockAddToast).toHaveBeenCalledWith('Could not save your preference.', 'warning'));
    expect(screen.getByRole('checkbox', { name: /email me when new alerts arrive/i })).not.toBeChecked();
  });
});
