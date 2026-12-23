import { searchOpportunities, rankOpportunities } from '@/lib/aiSearch/scorer';
import { applyRefinementChip, buildRefinementChips, buildUnderstoodChips, removeChip, REFINEMENT_LIMIT } from '@/lib/aiSearch/chips';
import { validateIntent } from '@/lib/aiSearch/intentSchema';
import { applyCapabilities, getPageAdapter } from '@/lib/aiSearch/pageAdapters';
import { buildSearchSpec } from '@/lib/aiSearch/searchSpec';

const NOW = new Date(2026, 11, 16, 12, 0, 0);
const prog = (over) => ({
  id: 'x', title: '', description: '', jobType: 'internship', skillsRequired: ['General'], companyName: 'Co',
  salaryMin: null, salaryMax: null, applicationDeadline: null, hasApplied: false, applicationStatus: null, status: 'published', ...over,
});

const items = [
  prog({ id: '1', title: 'React Developer Intern', companyName: 'Acme', skillsRequired: ['React', 'TypeScript'] }),
  prog({ id: '2', title: 'React Native Developer Intern', companyName: 'Beta', skillsRequired: ['React Native', 'Kotlin'] }),
  prog({ id: '3', title: 'Frontend Developer Intern', companyName: 'Acme', skillsRequired: ['React', 'CSS'] }),
  prog({ id: '4', title: 'Backend Developer Intern', companyName: 'Gamma', skillsRequired: ['Java', 'General'] }),
];

describe('buildUnderstoodChips / removeChip', () => {
  it('describes accepted criteria with plain-text labels and flags unsupported ones', () => {
    const { intent } = validateIntent(
      {
        mustGroups: [['react', 'reactjs']],
        stipendMonthlyMinInr: 15000,
        deadline: { preset: 'this_month' },
        eligibleOnly: true,
        locations: ['pune'],
      },
      { page: 'internship' },
    );
    const r = searchOpportunities({ page: 'internship', items, rawQuery: 'react internships', intent, now: NOW, eligibility: { currentStudent: { hasResume: true } } });
    const chips = buildUnderstoodChips(r.spec);
    const labels = chips.map((c) => c.label);
    expect(labels).toContain('React / Reactjs');
    expect(labels).toContain('Stipend from ₹15,000/month');
    expect(labels).toContain('Closing this month');
    expect(labels).toContain('Can apply now');
    expect(labels).toContain('Not applied: location');
    const na = chips.find((c) => c.kind === 'not_applied');
    expect(na.remove).toBeNull();
    expect(na.reason).toMatch(/location/i);
  });

  it('removing a chip drops only that criterion', () => {
    const { intent } = validateIntent({ mustGroups: [['react'], ['developer']], stipendMonthlyMinInr: 10000 }, { page: 'internship' });
    const spec = applyCapabilities(buildSearchSpec({ rawQuery: 'react developer', page: 'internship', intent }), getPageAdapter('internship'));
    const chips = buildUnderstoodChips(spec);
    const stipend = chips.find((c) => c.id === 'stipendMin');
    const next = removeChip(spec, stipend);
    expect(next.stipendMonthlyMin).toBeNull();
    expect(next.mustGroups).toEqual([['react'], ['developer']]);
    const first = removeChip(spec, chips.find((c) => c.id === 'must:0'));
    expect(first.mustGroups).toEqual([['developer']]);
    expect(spec.mustGroups).toHaveLength(2); // input not mutated
  });
});

describe('buildRefinementChips', () => {
  const adapter = getPageAdapter('internship');
  const make = (q) => {
    const spec = applyCapabilities(buildSearchSpec({ rawQuery: q, page: 'internship' }), adapter);
    const ranked = rankOpportunities({ items, adapter, spec, now: NOW });
    const rankArgs = { items, now: NOW };
    return { spec, ranked, rankArgs, chips: buildRefinementChips({ results: ranked.results, adapter, spec, rankArgs }) };
  };

  it('suggests only terms that narrow the result set and leave at least one result', () => {
    const { ranked, chips, spec, rankArgs } = make('developer');
    expect(ranked.results).toHaveLength(4);
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      expect(chip.count).toBeGreaterThanOrEqual(1);
      expect(chip.count).toBeLessThan(ranked.results.length);
      const after = rankOpportunities({ ...rankArgs, adapter, spec: applyRefinementChip(spec, chip) });
      expect(after.results).toHaveLength(chip.count);
    }
  });

  it('never offers the General placeholder or a term already in the query', () => {
    const { chips } = make('developer');
    const labels = chips.map((c) => c.label.toLowerCase());
    expect(labels).not.toContain('general');
    expect(labels).not.toContain('developer');
  });

  it('is capped at six, and stays quiet for a single result', () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      prog({ id: `m${i}`, title: `Developer ${i}`, companyName: `Co${i}`, skillsRequired: [`Skill${i}`, `Other${i}`] }),
    );
    const spec = applyCapabilities(buildSearchSpec({ rawQuery: 'developer', page: 'internship' }), adapter);
    const ranked = rankOpportunities({ items: many, adapter, spec, now: NOW });
    const chips = buildRefinementChips({ results: ranked.results, adapter, spec, rankArgs: { items: many, now: NOW } });
    expect(chips.length).toBeLessThanOrEqual(REFINEMENT_LIMIT);
    expect(chips.length).toBe(REFINEMENT_LIMIT);

    const one = rankOpportunities({ items: [items[0]], adapter, spec, now: NOW });
    expect(buildRefinementChips({ results: one.results, adapter, spec, rankArgs: { items: [items[0]], now: NOW } })).toEqual([]);
  });

  it('chip text is plain text', () => {
    const { chips } = make('developer');
    for (const c of chips) expect(c.label).not.toMatch(/[<>]/);
  });
});
