/**
 * Offline measurement harness for search (Phase 3). No network, no DeepSeek: recorded intents
 * stand in for the model. Run with the clock pinned to FIXTURE_NOW (jest fake timers) because the
 * existing apply rule reads Date.now().
 */

import { searchOpportunities } from '@/lib/aiSearch/scorer';
import { getPageAdapter } from '@/lib/aiSearch/pageAdapters';
import { validateIntent } from '@/lib/aiSearch/intentSchema';
import { hasHardConstraints } from '@/lib/aiSearch/searchSpec';
import { decideSearchRoute } from '@/lib/aiSearch/routing';
import { FIXTURE_NOW, FIXTURE_STUDENT, PAGE_ITEMS } from '@/lib/aiSearch/__fixtures__/opportunities';
import { EMPTY_CLASSES, GOLDEN, TOP3_CLASSES } from '@/lib/aiSearch/__fixtures__/goldenQueries';

/** Initial benchmarks (decision D7). Thresholds are NOT lowered silently. */
export const THRESHOLDS = {
  top3Rate: 0.8,
  maxBaselineViolations: 0,
  maxPaddingQueries: 0,
  maxLegacyMisses: 0,
};

export function eligibilityFor(page) {
  return {
    currentStudent: FIXTURE_STUDENT,
    applyOptions: {},
    driveApplyOptions: { openStatuses: ['approved', 'scheduled'] },
    globalBlockedReason: null,
    now: FIXTURE_NOW,
  };
}

function run(g, intentRaw) {
  const items = PAGE_ITEMS[g.page];
  let intent = null;
  if (intentRaw) {
    const v = validateIntent(intentRaw, { page: g.page });
    if (!v.ok) throw new Error(`Golden ${g.id}: recorded intent is invalid (${v.reason})`);
    intent = v.intent;
  }
  return searchOpportunities({ page: g.page, items, rawQuery: g.q, intent, now: FIXTURE_NOW, eligibility: eligibilityFor(g.page) });
}

const idsOf = (r) => r.results.map((x) => x.item.id);

/** What the page's existing search returns today, in page order. Projects and hackathons have none. */
export function baselineIds(g) {
  const adapter = getPageAdapter(g.page);
  const items = PAGE_ITEMS[g.page];
  if (g.page === 'project' || g.page === 'hackathon') return items.map((i) => i.id);
  return items.filter((item) => adapter.legacyMatch(item, g.q)).map((i) => i.id);
}

/** Compare the expected local interpretation with what the local interpreter produced. */
export function checkLocal(expectLocal = {}, spec) {
  const diffs = [];
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const actual = {
    workModes: spec.workModes,
    driveModes: spec.driveModes,
    stipendMonthlyMin: spec.stipendMonthlyMin,
    stipendMonthlyMax: spec.stipendMonthlyMax,
    annualPayMin: spec.annualPayMin,
    annualPayMax: spec.annualPayMax,
    deadline: spec.windows.deadline?.preset ?? null,
    start: spec.windows.start?.preset ?? null,
    drive: spec.windows.drive?.preset ?? null,
    eligibleOnly: spec.eligibleOnly,
    notApplied: spec.notApplied.map((n) => n.reason),
  };
  if (expectLocal.noConstraints) {
    if (hasHardConstraints(spec) || spec.notApplied.length) diffs.push('expected a plain keyword query, but constraints or notes were produced');
  }
  for (const [key, want] of Object.entries(expectLocal)) {
    if (key === 'noConstraints') continue;
    if (!eq(actual[key], want)) diffs.push(`${key}: expected ${JSON.stringify(want)}, got ${JSON.stringify(actual[key])}`);
  }
  return { ok: diffs.length === 0, diffs };
}

/** Measure everything and return a plain-object report. */
export function evaluateAll() {
  const perQuery = [];
  for (const g of GOLDEN) {
    const local = run(g, null);
    const ai = g.intent ? run(g, g.intent) : null;
    const primary = ai || local;
    const primaryIds = idsOf(primary);
    const localIds = idsOf(local);
    const base = baselineIds(g);
    const expected = g.expected || [];
    const excluded = g.excluded || [];
    const classifier = decideSearchRoute({ text: g.q, page: g.page, items: PAGE_ITEMS[g.page] }).route;

    const violations = [];
    let pairs = 0;
    for (const e of expected) {
      const pb = base.indexOf(e) + 1;
      if (pb > 0) {
        pairs += 1;
        const pn = primaryIds.indexOf(e) + 1;
        if (pn === 0 || pn > pb) violations.push({ id: e, baselinePosition: pb, newPosition: pn || null });
      }
    }

    const legacyMisses = [];
    if (g.page !== 'project' && g.page !== 'hackathon' && !hasHardConstraints(local.spec)) {
      for (const id of base) if (!localIds.includes(id)) legacyMisses.push(id);
    }

    perQuery.push({
      id: g.id, page: g.page, q: g.q, cls: g.cls,
      expectedRoute: g.route, classifierRoute: classifier,
      localInterpretation: checkLocal(g.expectLocal, local.spec),
      primaryTop: primaryIds.slice(0, 5),
      primaryCount: primaryIds.length,
      localCount: localIds.length,
      baselineCount: base.length,
      top3Hit: expected.length ? expected.some((e) => primaryIds.slice(0, 3).includes(e)) : null,
      localTop3Hit: expected.length ? expected.some((e) => localIds.slice(0, 3).includes(e)) : null,
      presentAll: expected.every((e) => primaryIds.includes(e)),
      missingExpected: expected.filter((e) => !primaryIds.includes(e)),
      wronglyReturned: excluded.filter((e) => primaryIds.includes(e)),
      violations,
      pairs,
      legacyMisses,
      excludedForMissingData: primary.excludedForMissingData,
      notApplied: primary.spec.notApplied.map((n) => n.reason),
    });
  }

  const by = (fn) => perQuery.filter(fn);
  const top3Set = by((r) => TOP3_CLASSES.has(r.cls));
  const top3Hits = top3Set.filter((r) => r.top3Hit).length;
  const localTop3Hits = top3Set.filter((r) => r.localTop3Hit).length;
  const emptySet = by((r) => EMPTY_CLASSES.has(r.cls));
  const padded = emptySet.filter((r) => r.primaryCount > 0 || r.localCount > 0);
  const constraintSet = by((r) => r.cls === 'constraint');
  const constraintFail = constraintSet.filter((r) => !r.presentAll || r.wronglyReturned.length);
  const keywordSet = by((r) => r.cls === 'keyword' || r.cls === 'status');
  const keywordMiss = keywordSet.filter((r) => !r.presentAll);
  const allViolations = perQuery.flatMap((r) => r.violations.map((v) => ({ query: r.id, ...v })));
  const legacyMisses = perQuery.filter((r) => r.legacyMisses.length).map((r) => ({ query: r.id, missing: r.legacyMisses }));
  const unneededAi = perQuery.filter((r) => r.expectedRoute === 'local' && r.classifierRoute === 'ai');
  const missedAi = perQuery.filter((r) => r.expectedRoute === 'ai' && r.classifierRoute === 'local');
  const localMismatch = perQuery.filter((r) => !r.localInterpretation.ok);

  // Empty box: same ids, same order, same object references, on every page.
  const emptyBox = Object.keys(PAGE_ITEMS).map((page) => {
    const items = PAGE_ITEMS[page];
    const r = searchOpportunities({ page, items, rawQuery: '', now: FIXTURE_NOW, eligibility: eligibilityFor(page) });
    const same = r.results.length === items.length && r.results.every((x, i) => x.item === items[i]);
    return { page, unchanged: same };
  });

  return {
    fixtureCounts: Object.fromEntries(Object.entries(PAGE_ITEMS).map(([k, v]) => [k, v.length])),
    queryCounts: {
      total: perQuery.length,
      byClass: perQuery.reduce((a, r) => ({ ...a, [r.cls]: (a[r.cls] || 0) + 1 }), {}),
    },
    metrics: {
      baselineNonRegression: { violations: allViolations.length, pairsChecked: perQuery.reduce((n, r) => n + r.pairs, 0), details: allViolations },
      top3: { queries: top3Set.length, hits: top3Hits, rate: top3Set.length ? top3Hits / top3Set.length : null, localOnlyHits: localTop3Hits, localOnlyRate: top3Set.length ? localTop3Hits / top3Set.length : null, misses: top3Set.filter((r) => !r.top3Hit).map((r) => ({ id: r.id, q: r.q, got: r.primaryTop })) },
      noPadding: { queries: emptySet.length, paddedQueries: padded.length, details: padded.map((r) => ({ id: r.id, q: r.q, count: r.primaryCount })) },
      constraints: { queries: constraintSet.length, failing: constraintFail.length, details: constraintFail.map((r) => ({ id: r.id, q: r.q, missingExpected: r.missingExpected, wronglyReturned: r.wronglyReturned })) },
      keywordFinds: { queries: keywordSet.length, missing: keywordMiss.length, details: keywordMiss.map((r) => ({ id: r.id, q: r.q, missingExpected: r.missingExpected, got: r.primaryTop })) },
      legacySuperset: { misses: legacyMisses.length, details: legacyMisses },
      emptyBoxUnchanged: { pages: emptyBox.length, unchangedPages: emptyBox.filter((e) => e.unchanged).length, details: emptyBox },
      routeAgreement: {
        queries: perQuery.length,
        agree: perQuery.filter((r) => r.expectedRoute === r.classifierRoute).length,
        unneededAiCalls: unneededAi.map((r) => ({ id: r.id, q: r.q })),
        missedAiCalls: missedAi.map((r) => ({ id: r.id, q: r.q })),
      },
      localInterpretation: { queries: perQuery.length, agree: perQuery.length - localMismatch.length, mismatches: localMismatch.map((r) => ({ id: r.id, page: r.page, q: r.q, diffs: r.localInterpretation.diffs })) },
    },
    perQuery,
  };
}
