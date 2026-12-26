/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from '@testing-library/react';
import StudentNotInterestedButton from '@/components/student/StudentNotInterestedButton';
import StudentNotInterestedUndoBar from '@/components/student/StudentNotInterestedUndoBar';

if (typeof window !== 'undefined' && !window.PointerEvent) window.PointerEvent = window.MouseEvent;

describe('Not interested controls', () => {
  it('offers Not interested only when there is no application or draft', () => {
    const { rerender } = render(
      <StudentNotInterestedButton row={{ id: '1' }} available onHide={() => {}} />,
    );
    expect(screen.getByRole('button', { name: 'Not interested' })).toBeInTheDocument();

    rerender(<StudentNotInterestedButton row={{ id: '1', hasApplied: true }} available onHide={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Not interested' })).not.toBeInTheDocument();

    rerender(<StudentNotInterestedButton row={{ id: '1', hasDraft: true }} available onHide={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Not interested' })).not.toBeInTheDocument();

    rerender(<StudentNotInterestedButton row={{ id: '1', hasApplicationRecord: true }} available onHide={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Not interested' })).not.toBeInTheDocument();
  });

  it('shows Restore in the hidden view', () => {
    const onRestore = jest.fn();
    render(
      <StudentNotInterestedButton
        row={{ id: '1' }}
        hidden
        available
        onRestore={onRestore}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(onRestore).toHaveBeenCalled();
  });

  it('tells the student that reminders and notifications are unchanged', () => {
    const onUndo = jest.fn();
    render(<StudentNotInterestedUndoBar pending={{ id: '1' }} onUndo={onUndo} />);
    expect(screen.getByText(/Reminders and notifications are not changed/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalled();
  });
});
