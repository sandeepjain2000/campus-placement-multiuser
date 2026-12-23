/**
 * @jest-environment jsdom
 */
/**
 * Phase 7 (task 7.6): the shared search box on the Drives page. Data is a mocked SWR response built from
 * the search fixtures. DeepSeek is unreachable: global fetch is a jest.fn that must stay uncalled.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

let mockData;
jest.mock('swr', () => ({
  __esModule: true,
  default: () => ({ data: mockData, error: undefined, isLoading: false, mutate: jest.fn() }),
  mutate: jest.fn(),
}));
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: jest.fn() }) }));
jest.mock('@/components/student/StudentCvApply', () => ({
  useStudentApplyWithCvModal: () => ({ openApplyModal: jest.fn(), applyModal: null }),
}));

import DrivesPage from '@/app/dashboard/student/drives/page';
import { DRIVES, FIXTURE_NOW } from '@/lib/aiSearch/__fixtures__/opportunities';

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
const shows = (company) => Boolean(screen.queryAllByText(company).length);

if (typeof window !== 'undefined' && !window.PointerEvent) window.PointerEvent = window.MouseEvent;

let fetchSpy;
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(FIXTURE_NOW);
  fetchSpy = jest.fn();
  global.fetch = fetchSpy;
  mockData = { drives: DRIVES, canApply: true, canBrowseListings: true, profileComplete: true, hasResume: true };
});
afterEach(() => jest.useRealTimers());

describe('Drives page', () => {
  it('keeps the drive-search id, has one search box, and keeps the legacy placeholder wording first', () => {
    render(<DrivesPage />);
    expect(box()).toHaveAttribute('id', 'drive-search');
    expect(document.querySelectorAll('#drive-search')).toHaveLength(1);
    expect(box()).toHaveAttribute('placeholder', expect.stringMatching(/Search company or role/i));
    expect(box()).toHaveAttribute('placeholder', expect.stringMatching(/describe what you want…$/));
  });

  it('keeps the existing type, status and date filters beside the box', () => {
    render(<DrivesPage />);
    for (const id of ['drive-filter-type', 'drive-filter-status', 'drive-when-preset']) {
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it('an empty box lists drives as before; a query narrows them locally; Clear restores them', async () => {
    render(<DrivesPage />);
    expect(shows('Acme Labs')).toBe(true);
    expect(shows('Beta Systems')).toBe(true);
    await typeText('Acme');
    expect(shows('Acme Labs')).toBe(true);
    expect(shows('Beta Systems')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    await act(async () => {
      jest.advanceTimersByTime(250);
    });
    expect(shows('Acme Labs')).toBe(true);
    expect(shows('Beta Systems')).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('an unmatched typed word that the old search would also miss shows no drives and no error', async () => {
    render(<DrivesPage />);
    await typeText('zzzqqq');
    expect(shows('Acme Labs')).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
