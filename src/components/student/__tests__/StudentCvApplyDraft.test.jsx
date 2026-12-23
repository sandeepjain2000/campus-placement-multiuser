/**
 * @jest-environment jsdom
 */
const React = require('react');
const { render, screen, fireEvent, waitFor, act } = require('@testing-library/react');

// jsdom has no PointerEvent; the radio group's click handling needs one.
if (typeof window.PointerEvent === 'undefined') window.PointerEvent = window.MouseEvent;

jest.mock('@/lib/studentCvLoadClient', () => {
  const actual = jest.requireActual('@/lib/studentCvLoadClient');
  return {
    ...actual,
    fetchStudentCvListClassified: jest.fn(async () => ({
      status: actual.STUDENT_CV_LOAD.OK ?? 'ok',
      legacy: false,
      items: [
        { id: 'cv-a', label: 'Default CV', isDefault: true, isVerified: false, archivedAt: null },
        { id: 'cv-b', label: 'Product CV', isDefault: false, isVerified: false, archivedAt: null },
      ],
      cvVerification: { required: false },
    })),
  };
});

const { StudentApplyWithCvModal, useStudentApplyWithCvModal } = require('../StudentCvApply');

function Modal(props) {
  return React.createElement(StudentApplyWithCvModal, {
    open: true,
    onClose: jest.fn(),
    title: 'Apply to Role',
    onConfirm: jest.fn(),
    onError: jest.fn(),
    ...props,
  });
}

const cvChecked = (label) => screen.getByRole('radio', { name: new RegExp(label, 'i') }).getAttribute('aria-checked');

describe('Save draft button', () => {
  it('is not shown when the caller does not support drafts (existing callers are unaffected)', async () => {
    render(React.createElement(Modal));
    await screen.findByText('Default CV');
    expect(screen.queryByRole('button', { name: /save draft/i })).toBeNull();
    expect(screen.getByRole('button', { name: /submit application/i })).toBeTruthy();
  });

  it('is shown beside Cancel and Submit when the caller supports drafts', async () => {
    render(React.createElement(Modal, { onSaveDraft: jest.fn() }));
    await screen.findByText('Default CV');
    expect(screen.getByRole('button', { name: /save draft/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /cancel/i })).toBeTruthy();
  });

  it('saves with the selected CV and never submits', async () => {
    const onSaveDraft = jest.fn(async () => {});
    const onConfirm = jest.fn();
    render(React.createElement(Modal, { onSaveDraft, onConfirm }));
    await screen.findByText('Default CV');

    fireEvent.click(screen.getByRole('radio', { name: /product cv/i }));
    expect(onSaveDraft).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    await waitFor(() => expect(onSaveDraft).toHaveBeenCalledTimes(1));
    expect(onSaveDraft).toHaveBeenCalledWith('cv-b');
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('is disabled while a block reason is shown, and does not save', async () => {
    const onSaveDraft = jest.fn();
    render(React.createElement(Modal, { onSaveDraft, blockReason: 'This opening is not accepting applications.' }));
    await screen.findByText('Default CV');
    const button = screen.getByRole('button', { name: /save draft/i });
    expect(button.disabled || button.getAttribute('aria-disabled') === 'true').toBe(true);
    fireEvent.click(button);
    expect(onSaveDraft).not.toHaveBeenCalled();
  });

  it('keeps the dialog usable when saving fails (the caller reports the reason)', async () => {
    const onSaveDraft = jest.fn(async () => {
      throw new Error('nope');
    });
    const onError = jest.fn();
    render(React.createElement(Modal, { onSaveDraft, onError }));
    await screen.findByText('Default CV');
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));
    await waitFor(() => expect(onSaveDraft).toHaveBeenCalled());
    expect(onError).not.toHaveBeenCalled(); // no second, generic message
    expect(screen.getByRole('button', { name: /save draft/i })).toBeTruthy();
  });

  it('a resumed draft pre-selects its saved CV when still available, else the default', async () => {
    const { unmount } = render(React.createElement(Modal, { onSaveDraft: jest.fn(), initialCvId: 'cv-b' }));
    await screen.findByText('Default CV');
    await waitFor(() => expect(cvChecked('product cv')).toBe('true'));
    unmount();

    render(React.createElement(Modal, { onSaveDraft: jest.fn(), initialCvId: 'cv-gone' }));
    await screen.findByText('Default CV');
    await waitFor(() => expect(cvChecked('default cv')).toBe('true'));
  });
});

describe('opening and closing the dialog never saves anything', () => {
  it('no draft call on open, on cancel or on close', async () => {
    const onSaveDraft = jest.fn();
    const onApply = jest.fn();
    const holder = { current: null };
    function Harness() {
      const hook = useStudentApplyWithCvModal({ onApply, onSaveDraft });
      React.useEffect(() => {
        holder.current = hook;
      });
      return hook.applyModal;
    }
    render(React.createElement(Harness));

    act(() => holder.current.openApplyModal({ title: 'Apply to Role', metadata: { jobId: 'job-1' } }));
    await screen.findByText('Default CV');
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    await waitFor(() => expect(holder.current.applyModalOpen).toBe(false));

    expect(onSaveDraft).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('Save draft closes the dialog after success and passes the CV and the opening', async () => {
    const onSaveDraft = jest.fn(async () => {});
    const onApply = jest.fn();
    const holder = { current: null };
    function Harness() {
      const hook = useStudentApplyWithCvModal({ onApply, onSaveDraft });
      React.useEffect(() => {
        holder.current = hook;
      });
      return hook.applyModal;
    }
    render(React.createElement(Harness));

    act(() => holder.current.openApplyModal({ title: 'Apply to Role', metadata: { jobId: 'job-1' }, initialCvId: 'cv-b' }));
    await screen.findByText('Default CV');
    await waitFor(() => expect(cvChecked('product cv')).toBe('true'));
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));

    await waitFor(() => expect(onSaveDraft).toHaveBeenCalledWith('cv-b', { jobId: 'job-1' }));
    await waitFor(() => expect(holder.current.applyModalOpen).toBe(false));
    expect(onApply).not.toHaveBeenCalled();
  });

  it('submit from a resumed dialog still goes through onApply, not the draft path', async () => {
    const onSaveDraft = jest.fn();
    const onApply = jest.fn(async () => {});
    const holder = { current: null };
    function Harness() {
      const hook = useStudentApplyWithCvModal({ onApply, onSaveDraft });
      React.useEffect(() => {
        holder.current = hook;
      });
      return hook.applyModal;
    }
    render(React.createElement(Harness));

    act(() => holder.current.openApplyModal({ title: 'Apply to Role', metadata: { jobId: 'job-1' }, initialCvId: 'cv-b' }));
    await screen.findByText('Default CV');
    await waitFor(() => expect(cvChecked('product cv')).toBe('true'));
    fireEvent.click(screen.getByRole('button', { name: /submit application/i }));

    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply).toHaveBeenCalledWith('cv-b', { jobId: 'job-1' });
    expect(onSaveDraft).not.toHaveBeenCalled();
  });
});
