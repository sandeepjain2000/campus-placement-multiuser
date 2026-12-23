import {
  dateInWindow,
  describeWindow,
  isDeadlineOpen,
  isValidDatePreset,
  normalizeWindow,
  parseYmd,
  resolveWindow,
  toLocalDate,
} from '@/lib/aiSearch/dates';
import { evaluateApplicationDeadlineEligibility } from '@/lib/postingEligibilityCriteria';

// Wednesday 2026-12-16, 15:30 local
const NOW = new Date(2026, 11, 16, 15, 30, 0, 0);
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const span = (preset) => {
  const r = resolveWindow({ preset }, NOW);
  return [ymd(r.start), ymd(r.end)];
};

describe('presets', () => {
  it('validates the grammar', () => {
    expect(isValidDatePreset('this_month')).toBe(true);
    expect(isValidDatePreset('within_days:30')).toBe(true);
    expect(isValidDatePreset('within_days:0')).toBe(false);
    expect(isValidDatePreset('within_days:366')).toBe(false);
    expect(isValidDatePreset('month:13')).toBe(false);
    expect(isValidDatePreset('yesterday')).toBe(false);
  });

  it('resolves fixed presets in local time', () => {
    expect(span('today')).toEqual(['2026-12-16', '2026-12-16']);
    expect(span('tomorrow')).toEqual(['2026-12-17', '2026-12-17']);
    expect(span('this_week')).toEqual(['2026-12-14', '2026-12-20']); // Mon to Sun
    expect(span('next_7_days')).toEqual(['2026-12-16', '2026-12-23']);
    expect(span('this_month')).toEqual(['2026-12-01', '2026-12-31']);
    expect(span('next_month')).toEqual(['2027-01-01', '2027-01-31']);
    expect(span('within_days:10')).toEqual(['2026-12-16', '2026-12-26']);
  });

  it('month:N is the next occurrence, counting the current month as now', () => {
    expect(span('month:12')).toEqual(['2026-12-01', '2026-12-31']);
    expect(span('month:6')).toEqual(['2027-06-01', '2027-06-30']);
    expect(span('month:2')).toEqual(['2027-02-01', '2027-02-28']);
  });

  it('window ends at the very end of the last day', () => {
    const r = resolveWindow({ preset: 'today' }, NOW);
    expect(r.end.getHours()).toBe(23);
    expect(r.end.getMilliseconds()).toBe(999);
  });
});

describe('explicit windows', () => {
  it('parses real calendar dates only', () => {
    expect(parseYmd('2027-02-28')).not.toBeNull();
    expect(parseYmd('2027-02-30')).toBeNull();
    expect(parseYmd('27-02-28')).toBeNull();
  });

  it('normalizes strings, presets and ranges; rejects reversed or invalid', () => {
    expect(normalizeWindow('this_week')).toEqual({ preset: 'this_week' });
    expect(normalizeWindow({ from: '2027-01-01', to: '2027-01-31' })).toEqual({ from: '2027-01-01', to: '2027-01-31' });
    expect(normalizeWindow({ from: '2027-02-01', to: '2027-01-01' })).toBeNull();
    expect(normalizeWindow({ from: 'x' })).toBeNull();
    expect(normalizeWindow(5)).toBeNull();
  });

  it('open-ended windows work', () => {
    const w = { from: '2026-12-20' };
    expect(dateInWindow('2026-12-19', w, NOW)).toBe(false);
    expect(dateInWindow('2026-12-20', w, NOW)).toBe(true);
    expect(dateInWindow('2030-01-01', w, NOW)).toBe(true);
  });
});

describe('dateInWindow', () => {
  it('uses the local calendar day, including a late-evening timestamp on the last day', () => {
    const w = { preset: 'this_month' };
    expect(dateInWindow(new Date(2026, 11, 31, 23, 59, 59), w, NOW)).toBe(true);
    expect(dateInWindow(new Date(2027, 0, 1, 0, 0, 1), w, NOW)).toBe(false);
  });

  it('reads date-only strings as local dates (no UTC shift)', () => {
    expect(toLocalDate('2026-12-31').getDate()).toBe(31);
    expect(dateInWindow('2026-12-31', { preset: 'this_month' }, NOW)).toBe(true);
  });

  it('returns null for missing or unreadable dates', () => {
    expect(dateInWindow(null, { preset: 'today' }, NOW)).toBeNull();
    expect(dateInWindow('', { preset: 'today' }, NOW)).toBeNull();
    expect(dateInWindow('not a date', { preset: 'today' }, NOW)).toBeNull();
  });
});

describe('isDeadlineOpen matches the existing apply rule', () => {
  afterEach(() => jest.useRealTimers());

  const cases = [
    ['earlier today', new Date(2026, 11, 16, 9, 0, 0)],
    ['end of today', new Date(2026, 11, 16, 23, 59, 59)],
    ['yesterday', new Date(2026, 11, 15, 12, 0, 0)],
    ['tomorrow', new Date(2026, 11, 17, 0, 0, 0)],
    ['date-only yesterday', '2026-12-15'],
    ['date-only today', '2026-12-16'],
    ['none', null],
  ];

  it.each(cases)('%s', (_label, deadline) => {
    jest.useFakeTimers().setSystemTime(NOW);
    expect(isDeadlineOpen(deadline, new Date())).toBe(evaluateApplicationDeadlineEligibility(deadline).eligible);
  });
});

describe('describeWindow', () => {
  it('gives short labels', () => {
    expect(describeWindow({ preset: 'this_month' })).toBe('this month');
    expect(describeWindow({ preset: 'within_days:10' })).toBe('within 10 days');
    expect(describeWindow({ preset: 'month:6' })).toBe('in June');
    expect(describeWindow({ from: '2027-01-01', to: '2027-01-31' })).toBe('2027-01-01 to 2027-01-31');
  });
});
