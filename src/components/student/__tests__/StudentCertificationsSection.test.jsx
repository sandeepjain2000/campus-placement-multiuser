/**
 * @jest-environment jsdom
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import StudentCertificationsSection from '@/components/student/StudentCertificationsSection';

const jsonRes = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => {
  global.fetch = jest.fn(async (url) => {
    if (String(url).includes('/api/student/certifications')) {
      return jsonRes(200, { available: true, revision: 'empty', certifications: [] });
    }
    if (String(url).includes('/api/student/certification-catalogue')) {
      return jsonRes(200, {
        entries: [
          {
            id: 'azure-fundamentals',
            name: 'Microsoft Certified: Azure Fundamentals',
            issuer: 'Microsoft',
            aliases: ['AZ-900'],
            description: 'Foundational Azure certification.',
          },
          {
            id: 'google-data-analytics',
            name: 'Google Data Analytics Professional Certificate',
            issuer: 'Google',
            aliases: ['Google Data Analytics'],
            description: 'Data analytics certificate.',
          },
        ],
      });
    }
    throw new Error(url);
  });
});

test('loads certifications and shows the unverified notice', async () => {
  render(<StudentCertificationsSection editing={false} />);
  expect(await screen.findByText(/not independently verified/i)).toBeInTheDocument();
  await waitFor(() => expect(screen.getByText('No certifications added yet.')).toBeInTheDocument());
  expect(global.fetch).toHaveBeenCalledWith('/api/student/certifications', expect.any(Object));
  expect(global.fetch.mock.calls.some(([url]) => String(url).includes('certification-catalogue'))).toBe(false);
});

test('editing loads the catalogue', async () => {
  render(<StudentCertificationsSection editing />);
  await waitFor(() => expect(global.fetch.mock.calls.some(([url]) => String(url).includes('certification-catalogue'))).toBe(true));
  expect(await screen.findByRole('button', { name: '+ Add certification' })).toBeInTheDocument();
});

test('editing uses one certification name combobox and fills issuer from the catalogue', async () => {
  render(<StudentCertificationsSection editing />);
  fireEvent.click(await screen.findByRole('button', { name: '+ Add certification' }));
  expect(screen.queryByLabelText('Search certifications')).not.toBeInTheDocument();
  const name = await screen.findByLabelText('Certification name');
  fireEvent.change(name, { target: { value: 'Da' } });
  expect(await screen.findByRole('option', { name: /Google Data Analytics Professional Certificate/i })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: /Azure Fundamentals/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('option', { name: /Google Data Analytics Professional Certificate/i }));
  expect(screen.getByLabelText('Certification name')).toHaveValue('Google Data Analytics Professional Certificate');
  expect(screen.getByLabelText('Issuing organisation')).toHaveValue('Google');
  expect(screen.getByLabelText('Description')).toHaveValue('Data analytics certificate.');
});

test('catalogue failure still allows a custom certification name', async () => {
  global.fetch = jest.fn(async (url) => {
    if (String(url).includes('/api/student/certifications')) {
      return jsonRes(200, { available: true, revision: 'empty', certifications: [] });
    }
    if (String(url).includes('/api/student/certification-catalogue')) {
      return jsonRes(500, { error: 'Could not load catalogue.' });
    }
    throw new Error(url);
  });
  render(<StudentCertificationsSection editing />);
  fireEvent.click(await screen.findByRole('button', { name: '+ Add certification' }));
  const name = await screen.findByLabelText('Certification name');
  fireEvent.change(name, { target: { value: 'Campus workshop' } });
  expect(await screen.findByText(/No matching catalogue entries/i)).toBeInTheDocument();
  expect(screen.queryByText(/Loading catalogue/i)).not.toBeInTheDocument();
});

test('unavailable state hides editing controls', async () => {
  global.fetch = jest.fn(async () => jsonRes(200, { available: false, revision: 'empty', certifications: [] }));
  render(<StudentCertificationsSection editing={false} />);
  expect(await screen.findByText(/not available yet/i)).toBeInTheDocument();
});
