/**
 * @jest-environment jsdom
 */
/**
 * Phase 7: the shared search box on the Projects and Hackathons pages. Data comes from a mocked SWR
 * response; DeepSeek is unreachable (global fetch is replaced with a jest.fn that must stay uncalled).
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

let mockData;
jest.mock('swr', () => ({
  __esModule: true,
  default: (key) => ({ data: key && String(key).startsWith('/api/student/program-opportunities') ? mockData : undefined, error: undefined, isLoading: false, mutate: jest.fn() }),
}));
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: jest.fn() }) }));
jest.mock('@/components/student/StudentCvApply', () => ({ useProgramApplicationWithCv: () => ({ startApply: jest.fn(), applyingId: null, pickerModal: null }) }));

import ProjectsPage from '@/app/dashboard/student/projects/page';
import HackathonsPage from '@/app/dashboard/student/hackathons/page';

const row = (id, title, description, jobType) => ({
  id,
  title,
  description,
  jobType,
  companyName: `Company ${id}`,
  website: null,
  hasApplied: false,
  applicationStatus: null,
  salaryMin: null,
  salaryMax: null,
  minCgpa: null,
  vacancies: null,
  deadline: null,
});
const PROJECTS = [
  row(1, 'Dashboard analytics project', 'Build charts for a sales dashboard', 'project'),
  row(2, 'Mobile app prototype', 'Flutter prototype for a clinic', 'project'),
  row(3, 'Data cleaning sprint', 'Clean and label survey data', 'project'),
];
const HACKS = [
  row(11, 'AI hackathon weekend', 'Build an AI tool in 48 hours', 'hackathon'),
  row(12, 'Green energy hackathon', 'Solar and storage ideas', 'hackathon'),
];

const box = () => screen.getByRole('textbox', { name: 'Search or describe what you want' });
const titles = (list) => list.filter((r) => screen.queryByText(r.title)).map((r) => r.id);
const typeText = async (text) => {
  await act(async () => {
    fireEvent.change(box(), { target: { value: text } });
  });
  await act(async () => {
    jest.advanceTimersByTime(200);
    await Promise.resolve();
  });
};

let fetchSpy;
beforeEach(() => {
  jest.useFakeTimers();
  fetchSpy = jest.fn();
  global.fetch = fetchSpy;
});
afterEach(() => jest.useRealTimers());

describe.each([
  ['Projects', ProjectsPage, PROJECTS, /dashboard project/, 'dashboard', [1]],
  ['Hackathons', HackathonsPage, HACKS, /AI hackathon/, 'solar', [12]],
])('%s page', (_name, Page, list, placeholder, query, expectedIds) => {
  beforeEach(() => {
    mockData = { items: list, canApply: true, canBrowseListings: true, profileComplete: true, hasResume: true };
  });

  it('has exactly one search box with the example placeholder, and an empty box shows every listing', () => {
    render(<Page />);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(box()).toHaveAttribute('placeholder', expect.stringMatching(placeholder));
    expect(titles(list)).toEqual(list.map((r) => r.id));
  });

  it('a typed query narrows the listings locally, and Clear brings them all back', async () => {
    render(<Page />);
    await typeText(query);
    expect(titles(list)).toEqual(expectedIds);
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(titles(list)).toEqual(list.map((r) => r.id));
  });

  it('a local query makes no network call', async () => {
    render(<Page />);
    await typeText(query);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
