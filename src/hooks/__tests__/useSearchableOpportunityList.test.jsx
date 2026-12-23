/**
 * @jest-environment jsdom
 */
/**
 * Phase 7: the glue between the search box and a page's existing table state. DeepSeek is never
 * reachable (interpret is a jest.fn that must not be called for these local queries).
 */
import { act, renderHook } from '@testing-library/react';
import { useSearchableOpportunityList } from '@/hooks/useSearchableOpportunityList';
import { BEST_MATCH_SORT_VALUE } from '@/lib/aiSearch/sortOptions';
import { FIXTURE_NOW, FIXTURE_STUDENT, INTERNSHIPS } from '@/lib/aiSearch/__fixtures__/opportunities';

const ELIG = { currentStudent: FIXTURE_STUDENT, applyOptions: {}, driveApplyOptions: { openStatuses: ['approved', 'scheduled'] }, globalBlockedReason: null, now: FIXTURE_NOW };
const SORTS = [
  { value: 'newest', label: 'Newest', compare: () => 0 },
  { value: 'id_desc', label: 'ID Z-A', compare: (a, b) => String(b.id).localeCompare(String(a.id)) },
];
const storage = { getItem: () => null, setItem: () => {} };

function setup(extra = {}) {
  const interpret = jest.fn();
  const hook = renderHook(() =>
    useSearchableOpportunityList({
      page: 'internship',
      items: INTERNSHIPS,
      eligibility: ELIG,
      sortOptions: SORTS,
      defaultSort: 'newest',
      filterFn: (row, f) => String(row.id) !== f,
      interpret,
      storage,
      now: FIXTURE_NOW,
      ...extra,
    }),
  );
  return { ...hook, interpret };
}

const type = async (result, text) => {
  // Two acts: the debounce timer is only armed after the render with the new query has committed.
  await act(async () => {
    result.current.search.setQuery(text);
  });
  await act(async () => {
    jest.advanceTimersByTime(150);
    await Promise.resolve();
  });
};

beforeEach(() => jest.useFakeTimers().setSystemTime(FIXTURE_NOW));
afterEach(() => jest.useRealTimers());

describe('useSearchableOpportunityList', () => {
  it('an empty box keeps the page list, default sort and counts', () => {
    const { result } = setup();
    expect(result.current.search.active).toBe(false);
    expect(result.current.sort).toBe('newest');
    expect(result.current.sortOptions.map((o) => o.value)).toEqual(['newest', 'id_desc']);
    expect(result.current.displayItems.map((i) => i.id)).toEqual(INTERNSHIPS.map((i) => i.id));
    expect(result.current.totalCount).toBe(INTERNSHIPS.length);
    expect(result.current.filteredCount).toBe(INTERNSHIPS.length);
  });

  it('offers "Best match" only while a query is active and selects it on activation', async () => {
    const { result } = setup();
    await type(result, 'react');
    expect(result.current.search.active).toBe(true);
    expect(result.current.sortOptions[0].value).toBe(BEST_MATCH_SORT_VALUE);
    expect(result.current.sort).toBe(BEST_MATCH_SORT_VALUE);
    expect(result.current.totalCount).toBe(INTERNSHIPS.length);
  });

  it('clearing the query restores the default sort and removes "Best match"', async () => {
    const { result } = setup();
    await type(result, 'react');
    await act(async () => {
      result.current.clearAll();
      await Promise.resolve();
    });
    expect(result.current.search.active).toBe(false);
    expect(result.current.sort).toBe('newest');
    expect(result.current.sortOptions.map((o) => o.value)).toEqual(['newest', 'id_desc']);
  });

  it('a sort the student picked meanwhile survives the query ending', async () => {
    const { result } = setup();
    await type(result, 'react');
    await act(async () => {
      result.current.setSort('id_desc');
    });
    expect(result.current.sort).toBe('id_desc');
    await type(result, '');
    expect(result.current.sort).toBe('id_desc');
  });

  it('the status filter composes with the search results', async () => {
    const { result } = setup();
    await type(result, 'react');
    const before = result.current.displayItems.map((i) => i.id);
    expect(before.length).toBeGreaterThan(0);
    await act(async () => {
      result.current.setFilter(String(before[0]));
    });
    expect(result.current.displayItems.map((i) => i.id)).not.toContain(before[0]);
    expect(result.current.hasActiveFilters).toBe(true);
  });

  it('a local query never calls the AI transport', async () => {
    const { result, interpret } = setup();
    await type(result, 'react');
    expect(interpret).not.toHaveBeenCalled();
  });
});
