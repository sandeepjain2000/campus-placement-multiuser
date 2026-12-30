/**
 * @jest-environment jsdom
 */
/** Manage Colleges pages, searches and exports through the server. `fetch` is mocked. */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminCollegesPage from '@/app/dashboard/admin/colleges/page';

let mockExport;
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('@/components/export/ExportCsvSplitButton', () => ({
  ExportCsvSplitButton: (props) => { mockExport = props; return null; },
}));

const ALL = Array.from({ length: 130 }, (_, i) => ({
  id: `c${i}`, name: `College ${String(i).padStart(3, '0')}`, adminEmail: `tpo${i}@x.test`,
  city: 'Pune', naac: 'A', students: 0, placed: 0, active: true, platformStatus: 'active', hasActiveCollegeAdmin: true,
}));

beforeEach(() => {
  global.fetch = jest.fn(async (url) => {
    const p = new URL(url, 'http://x').searchParams;
    const page = Number(p.get('page'));
    const limit = Number(p.get('limit'));
    const q = p.get('q') || '';
    const hits = ALL.filter((c) => `${c.name} ${c.adminEmail}`.includes(q));
    return { ok: true, json: async () => ({ colleges: hits.slice((page - 1) * limit, page * limit), total: hits.length, totalAll: ALL.length }) };
  });
});

test('shows the real total and moves between pages', async () => {
  render(<AdminCollegesPage />);
  expect(await screen.findByText('Showing 1–25 of 130 colleges')).toBeInTheDocument();
  expect(screen.getByText('130 of 130')).toBeInTheDocument();
  expect(screen.getByText('Page 1 of 6')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByText('Showing 26–50 of 130 colleges')).toBeInTheDocument();
  expect(screen.getByText('College 025')).toBeInTheDocument();
});

test('search from a later page finds any college and returns to page 1', async () => {
  render(<AdminCollegesPage />);
  await screen.findByText('Page 1 of 6');
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByText('College 025');
  fireEvent.change(screen.getByLabelText('Search table'), { target: { value: 'tpo129@x.test' } });
  expect(await screen.findByText('Showing 1–1 of 1 college')).toBeInTheDocument();
  expect(screen.getByText('tpo129@x.test')).toBeInTheDocument();
  expect(mockExport.currentCount).toBe(1);
  expect((await mockExport.getRows('current')).rows).toHaveLength(1);
  expect((await mockExport.getRows('full')).rows).toHaveLength(130);

  fireEvent.change(screen.getByLabelText('Search table'), { target: { value: 'nothing here' } });
  expect(await screen.findByText('No colleges match your search or filters.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Clear/ }));
  expect(await screen.findByText('Showing 1–25 of 130 colleges')).toBeInTheDocument();
});

test('a failed load can be retried', async () => {
  global.fetch.mockImplementationOnce(async () => ({ ok: false, json: async () => ({ error: 'Failed to load colleges' }) }));
  render(<AdminCollegesPage />);
  expect(await screen.findByText('Failed to load colleges')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.getByText('College 000')).toBeInTheDocument());
});
