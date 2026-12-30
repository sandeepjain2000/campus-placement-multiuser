/**
 * @jest-environment jsdom
 */
/** Manage Employers pages, searches and exports through the server. `fetch` is mocked. */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminEmployersPage from '@/app/dashboard/admin/employers/page';

let mockExport;
let mockQuery = '';
jest.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(mockQuery) }));
jest.mock('@/components/export/ExportCsvSplitButton', () => ({
  ExportCsvSplitButton: (props) => { mockExport = props; return null; },
}));
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: jest.fn() }) }));
jest.mock('@/components/admin/AdminRecordModal', () => ({
  __esModule: true,
  default: ({ mode, title, onSave, footer }) => (mode ? (
    <div role="dialog" aria-label={title}>{footer}<button type="button" onClick={onSave}>Save</button></div>
  ) : null),
}));

let ALL;
beforeEach(() => {
  mockQuery = '';
  ALL = Array.from({ length: 130 }, (_, i) => ({
    id: `e${i}`, userId: `u${i}`, name: `Company ${String(i).padStart(3, '0')}`, accountEmail: `hr${i}@x.test`,
    industry: 'IT', hires: 0, verified: true, blacklisted: false, active: true, platformStatus: 'active',
  }));
  global.fetch = jest.fn(async (url, opts = {}) => {
    const u = new URL(url, 'http://x');
    const id = u.pathname.split('/')[4];
    if (id) {
      const row = ALL.find((e) => e.id === id);
      if (opts.method === 'PATCH') row.name = 'Renamed';
      return { ok: true, json: async () => ({ employer: { ...row, accountActive: true } }) };
    }
    const page = Number(u.searchParams.get('page'));
    const limit = Number(u.searchParams.get('limit'));
    const q = u.searchParams.get('q') || '';
    const hits = ALL.filter((e) => `${e.name} ${e.accountEmail}`.includes(q));
    return { ok: true, json: async () => ({ employers: hits.slice((page - 1) * limit, page * limit), total: hits.length, totalAll: ALL.length }) };
  });
});

test('shows the real total and moves between pages', async () => {
  render(<AdminEmployersPage />);
  expect(await screen.findByText('Showing 1–25 of 130 employers')).toBeInTheDocument();
  expect(screen.getByText('130 of 130')).toBeInTheDocument();
  expect(screen.getByText('Page 1 of 6')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByText('Showing 26–50 of 130 employers')).toBeInTheDocument();
  expect(screen.getByText('Company 025')).toBeInTheDocument();
});

test('search from a later page finds any employer and export covers every page', async () => {
  render(<AdminEmployersPage />);
  await screen.findByText('Page 1 of 6');
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByText('Company 025');
  fireEvent.change(screen.getByLabelText('Search table'), { target: { value: 'hr129@x.test' } });
  expect(await screen.findByText('Showing 1–1 of 1 employer')).toBeInTheDocument();
  expect(screen.getByText('hr129@x.test')).toBeInTheDocument();
  expect(mockExport.currentCount).toBe(1);
  expect((await mockExport.getRows('current')).rows).toHaveLength(1);
  expect((await mockExport.getRows('full')).rows).toHaveLength(130);

  fireEvent.change(screen.getByLabelText('Search table'), { target: { value: 'nothing here' } });
  expect(await screen.findByText('No employers match your search or filters.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Clear/ }));
  expect(await screen.findByText('Showing 1–25 of 130 employers')).toBeInTheDocument();
});

test('a ?view= link opens an employer that is not on the first page', async () => {
  mockQuery = 'view=e120';
  render(<AdminEmployersPage />);
  expect(await screen.findByRole('dialog', { name: 'Company 120' })).toBeInTheDocument();
});

test('saving reloads the list so it matches the search', async () => {
  render(<AdminEmployersPage />);
  await screen.findByText('Company 000');
  fireEvent.change(screen.getByLabelText('Search table'), { target: { value: 'Company 100' } });
  fireEvent.click(await screen.findByText('Company 100'));
  await screen.findByRole('button', { name: 'Edit employer' });
  fireEvent.click(screen.getByRole('button', { name: 'Edit employer' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('No employers match your search or filters.')).toBeInTheDocument();
});

test('a failed load can be retried', async () => {
  global.fetch.mockImplementationOnce(async () => ({ ok: false, json: async () => ({ error: 'Failed to load employers' }) }));
  render(<AdminEmployersPage />);
  expect(await screen.findByText('Failed to load employers')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.getByText('Company 000')).toBeInTheDocument());
});
