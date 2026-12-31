/**
 * @jest-environment jsdom
 */
/** The bell navigates only to same-site links (FR-38, AC-17). fetch and the router are mocked. */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import NotificationDropdown from '@/components/NotificationDropdown';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));

const alerts = [
  { id: 'a1', title: 'Safe link', message: 'm', type: 'drive', link: '/dashboard/student/drives', is_read: true, created_at: new Date().toISOString() },
  { id: 'a2', title: 'Other site', message: 'm', type: 'info', link: 'https://evil.test/steal', is_read: true, created_at: new Date().toISOString() },
  { id: 'a3', title: 'Protocol relative', message: 'm', type: 'info', link: '//evil.test/x', is_read: true, created_at: new Date().toISOString() },
  { id: 'a4', title: 'Script', message: 'm', type: 'info', link: 'javascript:alert(1)', is_read: true, created_at: new Date().toISOString() },
  { id: 'a5', title: 'No link', message: 'm', type: 'info', link: null, is_read: true, created_at: new Date().toISOString() },
  { id: 'a6', title: 'Traversal', message: 'm', type: 'info', link: '/dashboard/../admin', is_read: true, created_at: new Date().toISOString() },
];

const open = async () => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ notifications: alerts, unreadCount: 0 }) }));
  const view = render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><NotificationDropdown /></SWRConfig>);
  fireEvent.click(view.container.querySelector('.notification-bell'));
  await screen.findByText('Safe link');
};

describe('NotificationDropdown links', () => {
  beforeEach(() => mockPush.mockClear());

  test('a same-site link is followed', async () => {
    await open();
    fireEvent.click(screen.getByText('Safe link'));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/dashboard/student/drives');
  });

  test.each(['Other site', 'Protocol relative', 'Script', 'No link', 'Traversal'])('%s is never followed', async (title) => {
    await open();
    fireEvent.click(screen.getByText(title));
    expect(mockPush).not.toHaveBeenCalled();
  });

  test('the keyboard follows a same-site link', async () => {
    await open();
    fireEvent.keyDown(screen.getByText('Safe link').closest('[role="button"]'), { key: 'Enter' });
    expect(mockPush).toHaveBeenCalledWith('/dashboard/student/drives');
  });

  test('the keyboard never follows a hostile link (Enter or Space)', async () => {
    await open();
    fireEvent.keyDown(screen.getByText('Other site').closest('[role="button"]'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByText('Protocol relative').closest('[role="button"]'), { key: ' ' });
    await waitFor(() => expect(mockPush).not.toHaveBeenCalled());
  });
});
