/** Client-safe formatting and CSV rows for Skill Insights. */
import { AUDIENCE_TYPES, DEFAULT_PERIOD_DAYS, TEST_DATA_NOTE, TYPE_LABELS } from '@/lib/skillInsights/config';

export function formatShare(part, total) {
  if (!total) return '0%';
  const rounded = Math.round((100 * part) / total);
  if (part > 0 && rounded === 0) return '<1%';
  if (part < total && rounded === 100) return '>99%';
  return `${rounded}%`;
}

export function plural(count, one, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

export function typesLabel(types) {
  return (types || []).map((t) => TYPE_LABELS[t] || t).join(', ');
}

export function defaultFilters(scope) {
  const audience = scope === 'alumni' ? 'alumni' : 'campus';
  const base = { days: DEFAULT_PERIOD_DAYS, types: [...AUDIENCE_TYPES[audience].defaults] };
  if (scope === 'campus') return { ...base, relevant: true };
  if (scope === 'college') return { ...base, department: null, batch: null };
  return base;
}

/** Query string holding only the values that differ from the defaults. */
export function filtersToQuery(filters, scope) {
  const d = defaultFilters(scope);
  const q = new URLSearchParams();
  if (filters.days !== d.days) q.set('days', String(filters.days));
  if (filters.types.length !== d.types.length || d.types.some((t) => !filters.types.includes(t))) {
    q.set('types', filters.types.join(','));
  }
  if (scope === 'campus' && filters.relevant === false) q.set('relevant', '0');
  if (scope === 'college') {
    if (filters.department) q.set('department', filters.department);
    if (filters.batch) q.set('batch', String(filters.batch));
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Stop spreadsheet apps from running a cell as a formula. */
export function safeCsvCell(value) {
  const s = String(value ?? '');
  return /^[\t\r]/.test(s) || /^\s*[=+\-@]/.test(s) ? `'${s}` : s;
}

export function collegeCsv(data) {
  const headers = [
    'Skill', 'Postings', 'Postings_counted', 'Demand_pct', 'Employers',
    'Students_recorded', 'Students_with_skills', 'Coverage_pct', 'Possible_priority',
    'Period_days', 'Opportunity_types', 'Department', 'Graduation_batch',
  ];
  if (!data || data.state !== 'ready') return { headers, rows: [] };
  if (data.testDataNotice) headers.push('Data_note');

  const { sample, students, filters } = data;
  const shown = data.coverageShown === true;
  const status = data.priorities?.status;
  const assessed = shown && (status === 'shown' || status === 'none_found');
  const department = filters.department
    ? data.filterOptions.departments.find((d) => d.value === filters.department)?.label || filters.department
    : 'All';

  const rows = data.skills.map((r) => {
    const covered = shown && r.students != null;
    const row = [
      safeCsvCell(r.name),
      String(r.postings),
      String(sample.counted),
      formatShare(r.postings, sample.counted).replace('%', ''),
      String(r.employers),
      covered ? String(r.students) : '',
      covered ? String(students.withSkills) : '',
      covered ? formatShare(r.students, students.withSkills).replace('%', '') : '',
      assessed ? (r.priority ? 'Yes' : 'No') : '',
      String(filters.days),
      typesLabel(filters.types),
      safeCsvCell(department),
      filters.batch ? String(filters.batch) : 'All',
    ];
    if (data.testDataNotice) row.push(TEST_DATA_NOTE);
    return row;
  });
  return { headers, rows };
}
