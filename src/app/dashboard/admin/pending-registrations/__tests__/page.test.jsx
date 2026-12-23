/**
 * @jest-environment jsdom
 */
/** Pending registrations: setup-pending college accounts are labelled. `fetch` is mocked. */
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import AdminPendingRegistrationsPage from '@/app/dashboard/admin/pending-registrations/page';
import { ToastProvider } from '@/components/ToastProvider';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/dashboard/admin/pending-registrations',
  useSearchParams: () => new URLSearchParams(),
}));

const row = (over) => ({
  firstName: 'Asha', lastName: 'Rao', role: 'college_admin', createdAt: '2026-12-22T08:00:00Z',
  tenantId: 't', tenantName: null, companyName: null, emailVerified: false, setupPending: false, ...over,
});

test('setup-pending rows show "Password setup pending"; others keep their existing label', async () => {
  global.fetch = jest.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      pending: [
        row({ id: '1', email: 'placementhubsupport+bz1@gmail.com', label: 'Setup College', setupPending: true }),
        row({ id: '2', email: 'placementhubsupport+ord@gmail.com', label: 'Ordinary College' }),
        row({ id: '3', email: 'placementhubsupport+ver@gmail.com', label: 'Verified College', emailVerified: true }),
      ],
    }),
  }));

  render(<ToastProvider><AdminPendingRegistrationsPage /></ToastProvider>);

  const setupRow = (await screen.findByText('Setup College')).closest('tr');
  expect(within(setupRow).getByText('Password setup pending')).toBeInTheDocument();
  expect(within(screen.getByText('Ordinary College').closest('tr')).getByText('Pending')).toBeInTheDocument();
  expect(within(screen.getByText('Verified College').closest('tr')).getByText('Yes')).toBeInTheDocument();
  expect(screen.getAllByText('Password setup pending')).toHaveLength(1);
});
