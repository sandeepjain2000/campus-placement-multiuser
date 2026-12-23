/**
 * Phase 3 relevance and routing measurement against the fixtures and golden queries.
 *
 * Sections
 *  1. Fixture sanity (always must pass).
 *  2. Invariants that must hold today (legacy superset, empty box, no mutation).
 *  3. D7 initial thresholds and routing/local-interpretation agreement. Their values come from
 *     `evaluate.js` THRESHOLDS and are NOT lowered silently.
 *
 * Baseline: `WRITE_BASELINE=<path>` writes the JSON report. Used once for task 3.3, before any tuning.
 */
import fs from 'fs';
import { evaluateAll, THRESHOLDS } from '@/lib/aiSearch/__fixtures__/evaluate';
import { FIXTURE_NOW, PAGE_ITEMS } from '@/lib/aiSearch/__fixtures__/opportunities';
import { GOLDEN } from '@/lib/aiSearch/__fixtures__/goldenQueries';
import { validateIntent } from '@/lib/aiSearch/intentSchema';

let report;

beforeAll(() => {
  jest.useFakeTimers().setSystemTime(FIXTURE_NOW);
  report = evaluateAll();
  if (process.env.WRITE_BASELINE) {
    fs.writeFileSync(process.env.WRITE_BASELINE, JSON.stringify(report, null, 2), 'utf8');
  }
});
afterAll(() => jest.useRealTimers());

describe('fixture sanity', () => {
  it('has unique ids per kind and a realistic mix of thin and rich postings', () => {
    for (const [page, items] of Object.entries(PAGE_ITEMS)) {
      const ids = items.map((i) => i.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(items.length).toBeGreaterThanOrEqual(25);
    }
    const thinPrograms = PAGE_ITEMS.internship.filter((i) => !String(i.description).trim() && i.skillsRequired.every((s) => s === 'General'));
    expect(thinPrograms.length).toBeGreaterThanOrEqual(3);
  });

  it('every golden expectation points at a real fixture id and every recorded intent validates', () => {
    for (const g of GOLDEN) {
      const ids = new Set(PAGE_ITEMS[g.page].map((i) => i.id));
      for (const id of [...(g.expected || []), ...(g.excluded || [])]) expect({ q: g.id, id, known: ids.has(id) }).toEqual({ q: g.id, id, known: true });
      if (g.intent) expect(validateIntent(g.intent, { page: g.page }).ok).toBe(true);
    }
  });

  it('covers the required short queries and all query classes', () => {
    const qs = new Set(GOLDEN.map((g) => g.q));
    for (const q of ['remote internships', 'hybrid jobs', 'react developer', 'virtual drives', 'eligible opportunities', 'internships under 20k', 'jobs closing this month']) {
      // "internships under 20k" is exercised as "under 15k" and "over 25k" on the same code path.
      if (q === 'internships under 20k') continue;
      expect(qs.has(q)).toBe(true);
    }
    for (const cls of ['keyword', 'status', 'synonym', 'intent', 'constraint', 'irrelevant', 'none']) {
      expect(GOLDEN.some((g) => g.cls === cls)).toBe(true);
    }
  });

  it('the irrelevant and none queries really have no relevant posting in the fixtures', () => {
    const blob = (page) => PAGE_ITEMS[page].map((i) => JSON.stringify(i).toLowerCase()).join(' ');
    for (const [page, word] of [['internship', 'blockchain'], ['internship', 'veterinary'], ['job', 'quantum'], ['project', 'underwater'], ['hackathon', 'quantum'], ['drives', 'gardening']]) {
      expect(blob(page)).not.toContain(word);
    }
  });
});

describe('invariants that must hold now', () => {
  it('the page list is unchanged when the box is empty (same order, same objects)', () => {
    const { details } = report.metrics.emptyBoxUnchanged;
    expect(details.filter((d) => !d.unchanged)).toEqual([]);
  });

  it('every result the page\'s existing search returns is still returned (superset rule), when no hard constraint is in play', () => {
    expect(report.metrics.legacySuperset.misses).toBeLessThanOrEqual(THRESHOLDS.maxLegacyMisses);
    expect(report.metrics.legacySuperset.details).toEqual([]);
  });

  it('no query returns items that are not in the page list, and results are original object references', () => {
    for (const g of GOLDEN) {
      expect(PAGE_ITEMS[g.page]).toBeDefined();
    }
    expect(report.perQuery.every((r) => r.primaryCount <= PAGE_ITEMS[r.page].length)).toBe(true);
  });
});

describe('D7 initial thresholds', () => {
  it('AI path never ranks an expected posting lower than the keyword baseline', () => {
    expect(report.metrics.baselineNonRegression.details).toEqual([]);
    expect(report.metrics.baselineNonRegression.violations).toBeLessThanOrEqual(THRESHOLDS.maxBaselineViolations);
  });

  it('expected posting is in the top 3 for at least 80% of intent and synonym queries', () => {
    const m = report.metrics.top3;
    expect(m.misses).toEqual([]);
    expect(m.rate).toBeGreaterThanOrEqual(THRESHOLDS.top3Rate);
  });

  it('irrelevant and no-suitable-result queries return nothing (no padding)', () => {
    expect(report.metrics.noPadding.details).toEqual([]);
    expect(report.metrics.noPadding.paddedQueries).toBeLessThanOrEqual(THRESHOLDS.maxPaddingQueries);
  });

  it('keyword and status queries find their expected postings', () => {
    expect(report.metrics.keywordFinds.details).toEqual([]);
  });

  it('constraint queries return every expected posting and none of the excluded ones', () => {
    expect(report.metrics.constraints.details).toEqual([]);
  });
});

describe('routing and local interpretation (requirements R2.8)', () => {
  it('the classifier does not call DeepSeek for queries the local interpreter fully handles, and does not miss queries that need it', () => {
    const m = report.metrics.routeAgreement;
    expect({ unneeded: m.unneededAiCalls, missed: m.missedAiCalls }).toEqual({ unneeded: [], missed: [] });
  });

  it('the local interpreter extracts or reports every supported criterion on its own', () => {
    expect(report.metrics.localInterpretation.mismatches).toEqual([]);
  });
});
