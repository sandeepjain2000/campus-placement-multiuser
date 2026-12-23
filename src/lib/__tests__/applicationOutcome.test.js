const {
  EMPLOYER_CANDIDATE_DECLINE_MARKER,
  EMPLOYER_CANDIDATE_WITHDRAW_MARKER,
  OFFER_DECLINED_APP_MARKER,
  isEmployerCandidateWithdrawal,
  normalizeApplicationNotes,
  studentApplicationOutcome,
  studentVisibleApplicationNotes,
} = require('@/lib/applicationOutcome');
const { studentApplicationStageLabel } = require('@/lib/studentApplicationListTabs');

describe('student application outcomes', () => {
  test('employer Decline is labelled Declined by the employer', () => {
    const item = { kind: 'drive', status: 'rejected', hiringResult: 'Decline' };
    expect(studentApplicationOutcome(item).label).toBe('Declined by the employer');
    expect(studentApplicationStageLabel(item)).toBe('Declined by the employer');
    expect(studentApplicationStageLabel({ status: 'rejected', notes: EMPLOYER_CANDIDATE_DECLINE_MARKER })).toBe(
      'Declined by the employer',
    );
    expect(studentApplicationStageLabel({ status: 'rejected', hiringResult: 'Reject' })).toBe('Not qualified');
  });

  test('employer Withdraw can be reapplied; student withdrawal cannot', () => {
    expect(
      isEmployerCandidateWithdrawal({
        kind: 'drive',
        status: 'withdrawn',
        notes: EMPLOYER_CANDIDATE_WITHDRAW_MARKER,
        withdrawalReason: null,
      }),
    ).toBe(true);
    expect(
      isEmployerCandidateWithdrawal({
        kind: 'drive',
        status: 'withdrawn',
        withdrawalReason: 'Student cancelled',
        hiringResult: 'Withdraw',
      }),
    ).toBe(false);
    expect(
      studentApplicationOutcome({
        kind: 'program',
        status: 'withdrawn',
        notes: '\nWithdrawal Reason: Student cancelled',
        hiringResult: 'Withdraw',
      }).canReapply,
    ).toBe(false);
  });

  test('a closed offer is not shown as selected', () => {
    const outcome = studentApplicationOutcome({
      kind: 'drive',
      status: 'withdrawn',
      notes: OFFER_DECLINED_APP_MARKER,
    });
    expect(outcome.label).toBe('Offer declined');
    expect(outcome.canReapply).toBe(false);
    expect(outcome.alert).toMatch(/no longer selected/);
  });

  test('literal backslash-n notes become a line break and markers are hidden', () => {
    expect(normalizeApplicationNotes('Preferred Location: Pune\\nWithdrawal Reason: Busy')).toBe(
      'Preferred Location: Pune\nWithdrawal Reason: Busy',
    );
    expect(studentVisibleApplicationNotes(`Preferred Location: Pune\n${EMPLOYER_CANDIDATE_WITHDRAW_MARKER}`)).toBe(
      'Preferred Location: Pune',
    );
  });
});
