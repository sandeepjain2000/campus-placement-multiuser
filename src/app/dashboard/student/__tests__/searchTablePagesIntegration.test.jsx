/**
 * @jest-environment jsdom
 */
/**
 * Phase 7 (task 7.6): the shared search box on the table pages (Internships, Alumni Jobs).
 * Data comes from a mocked SWR response built from the search fixtures. DeepSeek is unreachable:
 * global fetch is a jest.fn that must stay uncalled for local queries.
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

let mockData;
jest.mock('swr', () => ({
  __esModule: true,
  default: (key) => ({ data: key ? mockData : undefined, error: undefined, isLoading: false, mutate: jest.fn() }),
}));
jest.mock('next-auth/react', () => ({
  useSession: () => ({ status: 'authenticated', data: { user: { id: 'u1', email: 'alumnus@example.test', isAlumni: true, role: 'student' } } }),
}));
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: jest.fn(), push: jest.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
jest.mock('@/lib/studentAlumni', () => ({ isAlumniStudent: () => true }));
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: jest.fn() }) }));
jest.mock('@/components/student/StudentCvApply', () => ({
  useProgramApplicationWithCv: () => ({ startApply: jest.fn(), applyingId: null, pickerModal: null }),
}));
// Expose what the CSV control would export, without downloading anything.
const mockCsv = { current: null, full: null };
jest.mock('@/components/export/ExportCsvSplitButton', () => ({
  ExportCsvSplitButton: ({ getRows }) => {
    mockCsv.current = getRows('current');
    mockCsv.full = getRows('full');
    return <button type="button">Export CSV</button>;
  },
}));

import JobsPage from '@/app/dashboard/student/jobs/page';
import InternshipsPage from '@/app/dashboard/student/internships/page';
import { INTERNSHIPS, JOBS } from '@/lib/aiSearch/__fixtures__/opportunities';

const box = () => screen.getByRole('textbox', { name: 'Search or describe what you want' });
const typeText = async (text) => {
  await act(async () => {
    fireEvent.change(box(), { target: { value: text } });
  });
  await act(async () => {
    jest.advanceTimersByTime(250);
    await Promise.resolve();
  });
};
const clean = (rows) => rows.map((r) => ({ ...r, applicationDeadline: null }));

// Base UI checkboxes dispatch pointer events, which jsdom lacks.
if (typeof window !== 'undefined' && !window.PointerEvent) window.PointerEvent = window.MouseEvent;

let fetchSpy;
beforeEach(() => {
  jest.useFakeTimers();
  fetchSpy = jest.fn();
  global.fetch = fetchSpy;
  mockCsv.current = null;
  mockCsv.full = null;
});
afterEach(() => jest.useRealTimers());

describe('Alumni Jobs page', () => {
  beforeEach(() => {
    mockData = { items: JOBS, canApply: true, canBrowseListings: true, profileComplete: true, hasResume: true };
  });

  it('has the single search box with the legacy placeholder wording, and no second search input', () => {
    render(<JobsPage />);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(box()).toHaveAttribute('placeholder', expect.stringMatching(/Search company, role, or status/i));
    expect(box()).toHaveAttribute('placeholder', expect.stringMatching(/describe what you want…$/));
  });

  it('an empty box shows every job and the full counts', () => {
    render(<JobsPage />);
    expect(screen.getByText(`Showing ${JOBS.length} of ${JOBS.length}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: new RegExp(`Email view \\(${JOBS.length}\\)`) })).toBeInTheDocument();
    expect(mockCsv.current.rows).toHaveLength(JOBS.length);
  });

  it('a query narrows the table, and the email view and CSV act on the ranked rows', async () => {
    render(<JobsPage />);
    await typeText('devops');
    const shown = Number(/Showing (\d+) of/.exec(document.body.textContent)[1]);
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(JOBS.length);
    expect(screen.getByRole('button', { name: new RegExp(`Email view \\(${shown}\\)`) })).toBeInTheDocument();
    expect(mockCsv.current.rows).toHaveLength(shown);
    expect(mockCsv.full.rows).toHaveLength(JOBS.length); // "Export all" is still the whole list
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('selection works on the ranked rows, and Clear restores the full list', async () => {
    render(<JobsPage />);
    await typeText('devops');
    const boxes = screen.getAllByRole('checkbox', { name: /^Select .* at / });
    expect(boxes.length).toBeGreaterThan(0);
    await act(async () => {
      fireEvent.click(boxes[0]);
    });
    expect(screen.getByRole('button', { name: /Email selected jobs/i })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    });
    await act(async () => {
      jest.advanceTimersByTime(250);
    });
    expect(screen.getByText(`Showing ${JOBS.length} of ${JOBS.length}`)).toBeInTheDocument();
  });

  it('offers "Best match" in the sort only while a query is active', async () => {
    render(<JobsPage />);
    const sortHas = () => /Best match/.test(document.body.textContent);
    expect(sortHas()).toBe(false);
    await typeText('devops');
    expect(sortHas()).toBe(true);
  });
});

describe('Internships page', () => {
  beforeEach(() => {
    mockData = { items: clean(INTERNSHIPS), canApply: true, canBrowseListings: true, profileComplete: true, hasResume: true };
  });

  it('has the single search box with the legacy placeholder wording, and no second search input', () => {
    render(<InternshipsPage />);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(box()).toHaveAttribute('placeholder', expect.stringMatching(/Search company, role, or status/i));
  });

  it('an empty box shows every internship; a query narrows them locally', async () => {
    render(<InternshipsPage />);
    expect(screen.getByText(`Showing ${INTERNSHIPS.length} of ${INTERNSHIPS.length}`)).toBeInTheDocument();
    await typeText('react');
    const shown = Number(/Showing (\d+) of/.exec(document.body.textContent)[1]);
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(INTERNSHIPS.length);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('ranked rows keep their Apply controls', async () => {
    render(<InternshipsPage />);
    await typeText('react');
    const table = screen.getAllByRole('table')[0];
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.length).toBeGreaterThan(0);
    expect(within(table).getAllByRole('button', { name: /^Apply/ }).length).toBeGreaterThan(0);
  });
});
