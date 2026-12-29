'use client';

import { useCallback, useEffect, useState } from 'react';
import { defaultFilters, filtersToQuery } from '@/lib/skillInsights/display';

/**
 * Loads one insights endpoint. Results live only in this component's state and a newer
 * selection aborts the older request. Before the first answer the server picks the defaults.
 * @param {string} endpoint
 * @param {(body: object) => 'campus'|'alumni'|'college'} scopeOf
 */
export function useSkillInsights(endpoint, scopeOf) {
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ key: null, data: null, error: null, last: null });
  const key = `${attempt}:${query}`;

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`${endpoint}${query}`, { signal: controller.signal, cache: 'no-store' });
        const body = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!res.ok || !body) {
          setResult((r) => ({ key, data: null, error: body?.error || 'Something went wrong. Please try again.', last: r.last }));
          return;
        }
        setResult({ key, data: body, error: null, last: body });
      } catch {
        if (controller.signal.aborted) return;
        setResult((r) => ({ key, data: null, error: 'Check your connection and try again.', last: r.last }));
      }
    })();
    return () => controller.abort();
  }, [endpoint, query, key]);

  const scope = result.last ? scopeOf(result.last) : null;
  const update = useCallback(
    (next) => {
      if (!scope) return;
      setChosen(next);
      setQuery(filtersToQuery(next, scope));
    },
    [scope],
  );

  const current = result.key === key;
  return {
    data: current ? result.data : null,
    error: current ? result.error : null,
    loading: !current,
    /** Latest successful answer, used only to keep filters and the notice in place. */
    latest: result.last,
    filters: chosen || result.last?.filters || null,
    dirty: query !== '',
    setFilters: update,
    reset: () => scope && update(defaultFilters(scope)),
    retry: () => setAttempt((n) => n + 1),
  };
}
