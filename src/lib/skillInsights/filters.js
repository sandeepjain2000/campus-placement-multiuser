import { AUDIENCE_TYPES, DEFAULT_PERIOD_DAYS, LIMITS, PERIOD_DAYS } from '@/lib/skillInsights/config';

export function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function departmentKey(value) {
  return cleanText(value).toLowerCase();
}

const invalid = (error) => ({ ok: false, status: 400, error });

/**
 * Validate insights query parameters. Unknown parameters are ignored, so ids sent by a client do nothing.
 * @param {URLSearchParams} params
 * @param {'campus'|'alumni'|'college'} scope
 * @returns {{ ok: true, filters: object } | { ok: false, status: 400, error: string } | { ok: false, status: 403, forbidden: 'alumni'|'campus' }}
 */
export function parseSkillInsightsFilters(params, scope) {
  const audience = scope === 'alumni' ? 'alumni' : 'campus';
  const other = audience === 'alumni' ? 'campus' : 'alumni';
  const { available, defaults } = AUDIENCE_TYPES[audience];

  const filters = { days: DEFAULT_PERIOD_DAYS, types: [...defaults] };

  if (params.has('days')) {
    const days = PERIOD_DAYS.find((d) => String(d) === params.get('days'));
    if (!days) return invalid('Choose a period of 90, 180 or 365 days.');
    filters.days = days;
  }

  if (params.has('types')) {
    const requested = [...new Set(String(params.get('types')).split(',').map((t) => t.trim()))];
    if (requested.some((t) => AUDIENCE_TYPES[other].available.includes(t))) {
      return { ok: false, status: 403, forbidden: other };
    }
    if (requested.some((t) => !available.includes(t))) return invalid('Choose at least one valid opportunity type.');
    filters.types = available.filter((t) => requested.includes(t));
  }

  if (scope === 'campus') {
    const relevant = params.has('relevant') ? params.get('relevant') : '1';
    if (relevant !== '1' && relevant !== '0') return invalid('Invalid branch and batch filter.');
    filters.relevant = relevant === '1';
  }

  if (scope === 'college') {
    filters.department = null;
    filters.batch = null;
    if (params.has('department')) {
      const raw = String(params.get('department'));
      const key = departmentKey(raw);
      if (!key || raw.length > LIMITS.maxDepartmentLength) return invalid('Invalid department filter.');
      filters.department = key;
    }
    if (params.has('batch')) {
      const raw = String(params.get('batch'));
      if (!/^\d{4}$/.test(raw)) return invalid('Invalid graduation batch filter.');
      filters.batch = Number(raw);
    }
  }

  return { ok: true, filters };
}
