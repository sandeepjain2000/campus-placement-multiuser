const mockQuery = jest.fn();

jest.mock('@/lib/db', () => ({ query: (...args) => mockQuery(...args) }));

const {
  clearExclusionAfterSuccess,
  resetExclusionTableCache,
  studentHasApplication,
} = require('@/lib/studentOpportunityExclusions');

describe('exclusion cleanup after apply or draft', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetExclusionTableCache();
  });

  it('never throws when the table probe or delete fails', async () => {
    mockQuery.mockRejectedValue(new Error('db down'));
    await expect(clearExclusionAfterSuccess({ studentId: 's1', jobId: 'job-1' })).resolves.toBeUndefined();
  });

  it('deletes only this student and posting after a successful save', async () => {
    mockQuery.mockImplementation(async (sql) => {
      if (String(sql).includes('to_regclass')) return { rows: [{ present: true }] };
      return { rows: [] };
    });
    await clearExclusionAfterSuccess({ studentId: 's1', driveId: 'drive-1' });
    const del = mockQuery.mock.calls.find(([sql]) => String(sql).includes('DELETE FROM student_opportunity_exclusions'));
    expect(del[1]).toEqual(['s1', 'drive-1']);
  });

  it('treats a withdrawn application as present even when the row is soft-deleted', async () => {
    mockQuery.mockImplementation(async (sql) => {
      const text = String(sql);
      if (text.includes('information_schema.columns')) return { rows: [{ '?column?': 1 }] };
      if (text.includes('FROM applications a')) {
        expect(text).toMatch(/withdrawn/);
        return { rows: [{ '?column?': 1 }] };
      }
      return { rows: [] };
    });
    await expect(studentHasApplication({ studentId: 's1', driveId: 'drive-1' })).resolves.toBe(true);
  });
});
