/**
 * "Best match" is an extra sort option offered ONLY while a search query is active. It keeps the
 * relevance order the search produced (a comparator that always returns 0 over an already ranked list,
 * relying on the stable sort). Every existing sort option is untouched and, when chosen, orders the
 * same result set with the page's own comparators.
 */

export const BEST_MATCH_SORT_VALUE = 'best_match';

export const BEST_MATCH_SORT = { value: BEST_MATCH_SORT_VALUE, label: 'Best match', compare: () => 0 };

/** Existing options, with "Best match" first when a query is active. */
export function withBestMatchSort(baseOptions, active) {
  const base = Array.isArray(baseOptions) ? baseOptions : [];
  return active && base.length ? [BEST_MATCH_SORT, ...base] : base;
}
