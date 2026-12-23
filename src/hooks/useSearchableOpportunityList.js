'use client';

/**
 * Glue between the shared search box and a page's existing table state.
 *
 *   items --(search: typed text, filters, "can apply now")--> ranked results
 *         --(page's existing status filter and sort)--------> rows to display
 *
 *  - With an empty box nothing changes: same list, same default sort, same counts.
 *  - While a query is active "Best match" is offered and becomes the sort. Choosing any existing sort
 *    orders the same result set with that sort. Clearing the query restores the default sort.
 *  - `totalCount` is always the full list the page loaded; `filteredCount` is what is shown.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useDataTableQuery } from '@/hooks/useDataTableQuery';
import { useOpportunitySearch } from '@/hooks/useOpportunitySearch';
import { BEST_MATCH_SORT_VALUE, withBestMatchSort } from '@/lib/aiSearch/sortOptions';

const NO_SORT = [];

/**
 * @param {{
 *   page: 'drives'|'internship'|'job'|'project'|'hackathon',
 *   items: object[],
 *   eligibility?: object | null,
 *   filterFn?: (row: object, filter: string) => boolean,
 *   sortOptions?: Array<{ value: string, label: string, compare: Function }>,
 *   defaultSort?: string,
 *   interpret?: Function,
 *   storage?: Storage | null,
 *   now?: Date,
 * }} options
 */
export function useSearchableOpportunityList({
  page,
  items,
  eligibility = null,
  filterFn,
  sortOptions = NO_SORT,
  defaultSort,
  interpret,
  storage,
  now,
}) {
  const search = useOpportunitySearch({ page, items, eligibility, interpret, storage, now });
  const options = useMemo(() => withBestMatchSort(sortOptions, search.active), [sortOptions, search.active]);
  const table = useDataTableQuery(search.results, { filterFn, sortOptions: options, defaultSort: defaultSort ?? sortOptions[0]?.value });

  const { setSort } = table;
  const restSort = defaultSort ?? sortOptions[0]?.value;
  const wasActive = useRef(false);

  // On the moment a query becomes active choose "Best match"; when it ends, undo that choice only if
  // it is still the selected sort (a sort the student picked meanwhile is kept).
  useEffect(() => {
    if (sortOptions.length === 0) return;
    if (search.active && !wasActive.current) setSort(BEST_MATCH_SORT_VALUE);
    if (!search.active) setSort((prev) => (prev === BEST_MATCH_SORT_VALUE ? restSort : prev));
    wasActive.current = search.active;
  }, [search.active, setSort, restSort, sortOptions.length]);

  const clearFilters = table.clearFilters;
  const clearAll = useMemo(
    () => () => {
      search.clear();
      clearFilters();
    },
    [search, clearFilters],
  );

  const items_ = Array.isArray(items) ? items : [];
  return {
    search,
    filter: table.filter,
    setFilter: table.setFilter,
    sort: table.sort,
    setSort: table.setSort,
    sortOptions: options,
    displayItems: table.filtered,
    totalCount: items_.length,
    filteredCount: table.filtered.length,
    hasActiveFilters: table.hasActiveFilters || search.active,
    clearAll,
  };
}
