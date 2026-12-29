/**
 * @jest-environment jsdom
 */
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Page from '@/app/dashboard/admin/bulk-college-registration/page';
import { ToastProvider } from '@/components/ToastProvider';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

const capacity = { limit: 100, remaining: 100, reserve: 10, available: 90, resetsAt: '2026-12-30T00:00:00Z' };
const rows = Array.from({ length: 25 }, (_, i) => ({ rowNumber: i + 2, collegeName: `College ${i}`, contactName: 'Asha Rao', email: `c${i}@example.test`, phone: '', status: 'Interested', interested: true, category: 'eligible', message: '', warning: '', passwordStatus: 'valid', requiresConfirmation: false }));
const preview = { fileName: 'list.xlsx', sheetName: 'North', ignoredSheets: ['South'], ignoredColumns: [], counts: { total: 25, interested: 25, excluded: 0, categories: { eligible: 25 } }, previousAt: null, resumable: null, capacity, rows };
const record = { id: 'r1', batchId: 'b1', fileName: 'list.xlsx', sheetName: 'North', rowNumber: 2, collegeName: 'Tracked College', contactName: 'Asha Rao', email: 't@example.test', phone: '', sourceStatus: 'Interested', registrationStatus: 'failed', emailStatus: 'not_sent', verification: null, verificationNote: '', lastTriggeredAt: null, triggerCount: 1, error: 'Oops', requiresConfirmation: false, actions: ['retry'] };
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

function mock(over = {}) {
  global.fetch = jest.fn(async (url, init) => {
    const path = url.replace('/api/admin/bulk-college-registration', '');
    for (const [k, fn] of Object.entries(over)) if (path.startsWith(k)) return fn(init);
    if (path === '/preview') return reply(preview);
    if (path === '/batches') return init.method === 'POST' ? reply({ batch: { id: 'b1' }, recordIds: Object.fromEntries(rows.map((r) => [r.rowNumber, `id${r.rowNumber}`])) }) : reply({ batches: [], capacity });
    if (path.endsWith('/process')) return reply({ results: JSON.parse(init.body.get('recordIds')).map((id) => ({ id, outcome: 'initiated', emailStatus: 'sent', message: 'ok' })), unprocessed: [], stopReason: null, capacity });
    if (path.startsWith('/records?')) return reply({ records: [record], total: 1, page: 1, pages: 1 });
    return reply({ id: 'r1', outcome: 'initiated', emailStatus: 'sent', message: 'Done' });
  });
  render(<ToastProvider><Page /></ToastProvider>);
}
const calls = (s) => global.fetch.mock.calls.filter(([u]) => u.includes(s));
const upload = async () => fireEvent.change(await screen.findByLabelText('College list'), { target: { files: [new File(['x'], 'list.xlsx')] } });

beforeAll(() => { if (!global.crypto?.randomUUID) Object.defineProperty(global.crypto, 'randomUUID', { value: () => 'k' }); });

test('shows the unavailable state', async () => {
  mock({ '/batches': () => reply({ error: 'Not on this server.', code: 'unavailable' }, 503) });
  expect(await screen.findByText('Not available yet')).toBeInTheDocument();
});

test('shows a rejected file', async () => {
  mock({ '/preview': () => reply({ error: 'Missing column: Password.' }, 400) });
  await upload();
  expect(await screen.findByText('Missing column: Password.')).toBeInTheDocument();
});

test('25 colleges run in three requests after confirmation', async () => {
  mock();
  await upload();
  expect(await screen.findByText('Imported worksheet: North')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Register all eligible (25)' }));
  expect(calls('/process')).toHaveLength(0);
  fireEvent.click(await screen.findByRole('button', { name: 'Register 25 colleges' }));
  expect(await screen.findByText('25 of 25 processed, 25 registered.')).toBeInTheDocument();
  expect(calls('/process')).toHaveLength(3);
  expect(localStorage.length + sessionStorage.length).toBe(0);
});

test('retry after reload asks for the password', async () => {
  mock();
  fireEvent.click(await screen.findByRole('tab', { name: 'Tracking' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry: Tracked College' }));
  const dialog = await screen.findByRole('dialog');
  const go = within(dialog).getByRole('button', { name: 'Retry' });
  expect(go).toBeDisabled();
  const input = within(dialog).getByLabelText('Original password');
  expect(input).toHaveAttribute('type', 'password');
  fireEvent.change(input, { target: { value: 'Str0ng!Passw0rd' } });
  fireEvent.click(go);
  await waitFor(() => expect(calls('/records/r1/retry')).toHaveLength(1));
  expect(calls('/retry')[0][1].body.get('password')).toBe('Str0ng!Passw0rd');
});

async function openHistory(over, history = []) {
  const r = { ...record, triggerCount: 0, actions: [], ...over };
  mock({ '/records?': () => reply({ records: [r], total: 1, page: 1, pages: 1 }), '/records/r1': () => reply({ record: r, history }) });
  fireEvent.click(await screen.findByRole('tab', { name: 'Tracking' }));
  fireEvent.click(await screen.findByRole('button', { name: 'History: Tracked College' }));
  return within(await screen.findByRole('dialog'));
}

test.each([
  ['already_registered', 'Already Registered', 'This email is already registered in PlacementHub.'],
  ['excluded', 'Excluded', 'Same as row 3.'],
  ['excluded', 'Excluded', ''],
])('history explains a skipped %s row', async (registrationStatus, title, error) => {
  const dialog = await openHistory({ registrationStatus, error });
  expect(await dialog.findByText(title)).toBeInTheDocument();
  expect(dialog.getByText(`${error} No registration was attempted for this row.`.trim())).toBeInTheDocument();
  expect(dialog.queryByText('No attempts yet.')).not.toBeInTheDocument();
});

test('history keeps attempts under the reason', async () => {
  const dialog = await openHistory({ registrationStatus: 'already_registered', error: 'Taken.' },
    [{ id: 'h1', type: 'register', phase: 'finished', outcome: 'already_registered', actor: 'Admin', at: '2026-12-29T10:00:00Z' }]);
  expect(await dialog.findByText('Taken.')).toBeInTheDocument();
  expect(dialog.getByRole('listitem')).toHaveTextContent('Register · Already Registered');
});

test('history of a pending row still waits for attempts', async () => {
  const dialog = await openHistory({ registrationStatus: 'pending', error: 'Register this row on its own.', actions: ['register'] });
  expect(await dialog.findByText('No attempts yet.')).toBeInTheDocument();
  expect(dialog.queryByText(/Register this row/)).not.toBeInTheDocument();
});

test('empty tracking list', async () => {
  mock({ '/records?': () => reply({ records: [], total: 0, page: 1, pages: 1 }) });
  fireEvent.click(await screen.findByRole('tab', { name: 'Tracking' }));
  expect(await screen.findByText(/No uploads yet/)).toBeInTheDocument();
});
