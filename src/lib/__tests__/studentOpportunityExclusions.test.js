const {
  exclusionIsActive,
  splitExcludedRows,
  takeDiscoveryRows,
  jobTypesForKind,
} = require('@/lib/studentOpportunityExclusions');

describe('student opportunity exclusions', () => {
  const rows = [
    { id: 'a', title: 'Analyst', companyName: 'Acme' },
    { id: 'b', title: 'Analyst', companyName: 'Beta' },
    { id: 'c', title: 'Engineer', companyName: 'Acme', hasApplied: true, applicationStatus: 'rejected' },
  ];

  it('hides only the selected posting, not another row with the same title', () => {
    const { visible, hidden } = splitExcludedRows(rows, {
      excludedIds: ['a'],
      appliedIds: [],
      draftIds: [],
    });
    expect(hidden.map((row) => row.id)).toEqual(['a']);
    expect(visible.map((row) => row.id)).toEqual(['b', 'c']);
  });

  it('keeps a row visible when an application or draft exists, including rejected applications', () => {
    expect(exclusionIsActive({ excluded: true, hasApplication: true, hasDraft: false })).toBe(false);
    expect(exclusionIsActive({ excluded: true, hasApplication: false, hasDraft: true })).toBe(false);
    const applied = splitExcludedRows(rows, { excludedIds: ['c'], appliedIds: ['c'], draftIds: [] });
    expect(applied.visible.map((row) => row.id)).toContain('c');
    const drafted = splitExcludedRows(rows, { excludedIds: ['b'], appliedIds: [], draftIds: ['b'] });
    expect(drafted.visible.find((row) => row.id === 'b')?.hasDraft).toBe(true);
    expect(drafted.hidden).toEqual([]);
  });

  it('hides nothing when there are no exclusions', () => {
    const { visible, hidden } = splitExcludedRows(rows, { excludedIds: [], appliedIds: [], draftIds: [] });
    expect(hidden).toEqual([]);
    expect(visible).toHaveLength(3);
  });

  it('takes three Home rows after dropping a hidden first row', () => {
    const discovery = [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }];
    expect(takeDiscoveryRows(discovery, ['1']).map((row) => row.id)).toEqual(['2', '3', '4']);
  });

  it('maps kinds to the existing posting types', () => {
    expect(jobTypesForKind('project')).toEqual(['short_project']);
    expect(jobTypesForKind('job')).toEqual(['full_time', 'contract']);
  });
});
