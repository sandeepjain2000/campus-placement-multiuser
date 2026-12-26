/**
 * @jest-environment jsdom
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

let mockData;
const mockMutate = jest.fn();
jest.mock('swr', () => ({
  __esModule: true,
  default: () => ({ data: mockData, error: undefined, isLoading: false, mutate: mockMutate }),
  mutate: jest.fn(),
}));
jest.mock('next-auth/react', () => ({
  useSession: () => ({ status: 'authenticated', data: { user: { id: 'u1', email: 'student@example.test', role: 'student' } } }),
}));
jest.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: jest.fn() }) }));
jest.mock('@/components/student/StudentCvApply', () => ({
  useProgramApplicationWithCv: () => ({ startApply: jest.fn(), applyingId: null, pickerModal: null }),
  useStudentApplyWithCvModal: () => ({ openApplyModal: jest.fn(), applyModal: null }),
}));

import InternshipsPage from '@/app/dashboard/student/internships/page';
import ProjectsPage from '@/app/dashboard/student/projects/page';
import HackathonsPage from '@/app/dashboard/student/hackathons/page';
import DrivesPage from '@/app/dashboard/student/drives/page';

if (typeof window !== 'undefined' && !window.PointerEvent) window.PointerEvent = window.MouseEvent;

const internship = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Campus Intern',
  companyName: 'Acme',
  hasApplied: false,
  applicationStatus: null,
};

beforeEach(() => {
  mockMutate.mockReset();
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
});

describe('Not interested browse pages', () => {
  it('hides an internship, shows Undo, and restores from Hidden opportunities', async () => {
    mockData = {
      items: [internship],
      notInterestedItems: [],
      notInterestedAvailable: true,
      canApply: true,
      canBrowseListings: true,
      profileComplete: true,
      hasResume: true,
    };
    const { rerender } = render(<InternshipsPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Not interested' }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({
      kind: 'internship',
      opportunityId: internship.id,
    });

    mockData = {
      ...mockData,
      items: [],
      notInterestedItems: [internship],
    };
    rerender(<InternshipsPage />);
    expect(screen.getByText(/Removed from this list/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Hidden opportunities/ }));
    expect(screen.getByText('Campus Intern')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument();
  });

  it('shows the same Not interested control on projects, hackathons and drives', () => {
    mockData = {
      items: [{ ...internship, jobType: 'short_project' }],
      notInterestedAvailable: true,
      canBrowseListings: true,
      canApply: true,
      profileComplete: true,
      hasResume: true,
    };
    const projects = render(<ProjectsPage />);
    expect(screen.getByRole('button', { name: 'Not interested' })).toBeInTheDocument();
    projects.unmount();

    mockData = {
      items: [{ ...internship, jobType: 'hackathon', title: 'Campus Hack' }],
      notInterestedAvailable: true,
      canBrowseListings: true,
      canApply: true,
      profileComplete: true,
      hasResume: true,
    };
    const hacks = render(<HackathonsPage />);
    expect(screen.getByRole('button', { name: 'Not interested' })).toBeInTheDocument();
    hacks.unmount();

    mockData = {
      drives: [{
        id: 'drive-1',
        company: 'Acme',
        role: 'Analyst',
        date: '2099-01-01',
        type: 'on_campus',
        status: 'approved',
        applied: false,
        applicationStatus: null,
        deadline: '2099-01-01',
      }],
      notInterestedAvailable: true,
      canBrowseListings: true,
      canApply: true,
      profileComplete: true,
      hasResume: true,
    };
    render(<DrivesPage />);
    expect(screen.getByRole('button', { name: 'Not interested' })).toBeInTheDocument();
  });
});
