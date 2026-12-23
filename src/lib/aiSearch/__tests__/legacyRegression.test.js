/**
 * Task 3.2c. Regression against the REAL existing keyword search (requirements R8a):
 *  - Internships and Alumni Jobs: `rowMatchesSearch(row, opportunitySearchText, q)`.
 *  - Drives: `driveMatchesLegacySearch` (company or role substring), extracted unchanged.
 * New search must return a SUPERSET of those results for any plain keyword query, leave the page
 * list untouched when the box is empty, and leave the page's existing filters and sorts working on
 * the result set.
 */
import { rowMatchesSearch, sortRows } from '@/lib/dataTableQuery';
import { opportunityFilterFn, opportunitySearchText } from '@/lib/tableQueryPresets';
import { driveMatchesLegacySearch } from '@/lib/studentDriveListRules';
import { searchOpportunities } from '@/lib/aiSearch/scorer';
import { FIXTURE_NOW, PAGE_ITEMS } from '@/lib/aiSearch/__fixtures__/opportunities';
import { eligibilityFor } from '@/lib/aiSearch/__fixtures__/evaluate';

beforeAll(() => jest.useFakeTimers().setSystemTime(FIXTURE_NOW));
afterAll(() => jest.useRealTimers());

const search = (page, q, extra = {}) =>
  searchOpportunities({ page, items: PAGE_ITEMS[page], rawQuery: q, now: FIXTURE_NOW, eligibility: eligibilityFor(page), useLocalConstraints: false, ...extra });
const ids = (r) => r.results.map((x) => x.item.id);

/** A spread of plain keyword queries derived from the fixtures themselves. */
function keywordBattery(items, textOf) {
  const qs = new Set();
  for (const item of items) {
    const text = textOf(item);
    const words = text.split(/\s+/).filter(Boolean);
    for (const w of words) qs.add(w);
    if (words.length >= 2) qs.add(`${words[0]} ${words[1]}`);
    if (text.length > 6) qs.add(text.slice(2, 7)); // mid-word fragment
  }
  qs.add('INTERN');
  qs.add('  react ');
  qs.add('zzzz');
  return [...qs];
}

describe('Internships and Alumni Jobs: legacy results are a subset of the new results', () => {
  for (const page of ['internship', 'job']) {
    it(`${page}: every legacy match is still returned for ${page === 'job' ? 'every' : 'every'} fixture-derived keyword query`, () => {
      const items = PAGE_ITEMS[page];
      const battery = keywordBattery(items, opportunitySearchText);
      expect(battery.length).toBeGreaterThan(60);
      const misses = [];
      for (const q of battery) {
        const legacy = items.filter((row) => rowMatchesSearch(row, opportunitySearchText, q)).map((r) => r.id);
        const got = new Set(ids(search(page, q)));
        for (const id of legacy) if (!got.has(id)) misses.push({ q, id });
      }
      expect(misses).toEqual([]);
    });
  }

  it('application status words still match (the search box covers status on these pages)', () => {
    expect(ids(search('internship', 'shortlisted'))).toEqual(['int-applied']);
    expect(ids(search('job', 'applied'))).toContain('job-applied');
  });

  it('cross-field phrases that the legacy contiguous search finds are still found', () => {
    expect(ids(search('internship', 'nimbus apps react'))).toContain('int-react-thin');
    expect(ids(search('internship', 'orbit web frontend'))).toContain('int-react-rich');
  });
});

describe('Drives: company or role substring results are preserved', () => {
  it('every legacy match is still returned for fixture-derived queries', () => {
    const drives = PAGE_ITEMS.drives;
    const battery = keywordBattery(drives, (d) => `${d.company} ${d.role}`);
    const misses = [];
    for (const q of battery) {
      const legacy = drives.filter((d) => driveMatchesLegacySearch(d, q)).map((d) => d.id);
      const got = new Set(ids(search('drives', q)));
      for (const id of legacy) if (!got.has(id)) misses.push({ q, id });
    }
    expect(misses).toEqual([]);
  });

  it('status words are NOT part of the Drives search today and are not invented here', () => {
    expect(PAGE_ITEMS.drives.filter((d) => driveMatchesLegacySearch(d, 'applied'))).toEqual([]);
  });
});

describe('empty box and existing page controls', () => {
  it.each(Object.keys(PAGE_ITEMS))('%s: an empty or blank box returns the page list unchanged, same order and objects', (page) => {
    for (const q of ['', '   ']) {
      const r = search(page, q);
      expect(r.results.map((x) => x.item)).toEqual(PAGE_ITEMS[page]);
      r.results.forEach((x, i) => expect(x.item).toBe(PAGE_ITEMS[page][i]));
    }
  });

  it('results never mutate the page list or its items', () => {
    const before = JSON.stringify(PAGE_ITEMS.internship);
    search('internship', 'react developer');
    search('internship', 'internships paying over 15k');
    expect(JSON.stringify(PAGE_ITEMS.internship)).toBe(before);
  });

  it('an existing sort on the result set behaves exactly as on any list (the page owns sorting)', () => {
    const r = search('internship', 'developer');
    const rows = r.results.map((x) => x.item);
    const comparators = { company: (a, b) => String(a.companyName).localeCompare(String(b.companyName)) };
    const sorted = sortRows(rows, 'company', comparators);
    expect(sorted).toHaveLength(rows.length);
    expect(new Set(sorted.map((x) => x.id))).toEqual(new Set(rows.map((x) => x.id)));
    for (let i = 1; i < sorted.length; i += 1) {
      expect(String(sorted[i - 1].companyName).localeCompare(String(sorted[i].companyName))).toBeLessThanOrEqual(0);
    }
    // sortRows copies: the ranked list itself is not reordered.
    expect(r.results.map((x) => x.item)).toEqual(rows);
  });

  it('the existing status filter applies to the result set as before', () => {
    const r = search('internship', 'intern');
    const open = r.results.map((x) => x.item).filter((row) => opportunityFilterFn(row, 'open'));
    expect(open.every((row) => !row.hasApplied)).toBe(true);
    expect(open.length).toBeLessThan(r.results.length);
  });
});
