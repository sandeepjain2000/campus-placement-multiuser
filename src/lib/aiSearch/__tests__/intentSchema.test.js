import { cleanTerm, emptyIntent, validateIntent } from '@/lib/aiSearch/intentSchema';

const ok = (raw, page = 'internship') => {
  const r = validateIntent(raw, { page });
  expect(r.ok).toBe(true);
  return r;
};

describe('validateIntent', () => {
  it('accepts a well-formed intent and reports isEmpty=false', () => {
    const r = ok({
      types: ['internship'],
      mustGroups: [['react', 'reactjs'], ['developer', 'engineer']],
      shouldTerms: ['frontend', 'typescript'],
      companies: ['Acme'],
      stipendMonthlyMinInr: 15000,
      deadline: { preset: 'this_month' },
      eligibleOnly: true,
      unsupported: [{ phrase: 'near my hostel', reason: 'no_location_data' }],
    });
    expect(r.intent.mustGroups).toEqual([['react', 'reactjs'], ['developer', 'engineer']]);
    expect(r.intent.companies).toEqual(['acme']);
    expect(r.intent.stipendMonthlyMinInr).toBe(15000);
    expect(r.intent.deadline).toEqual({ preset: 'this_month' });
    expect(r.intent.eligibleOnly).toBe(true);
    expect(r.intent.unsupported).toEqual([{ phrase: 'near my hostel', reason: 'no_location_data' }]);
    expect(r.isEmpty).toBe(false);
    // Naming the page's only type is no constraint.
    expect(r.intent.types).toEqual([]);
  });

  it('rejects non-objects and unknown pages', () => {
    expect(validateIntent('react', { page: 'job' })).toEqual({ ok: false, reason: 'not_object' });
    expect(validateIntent(null, { page: 'job' })).toEqual({ ok: false, reason: 'not_object' });
    expect(validateIntent([], { page: 'job' })).toEqual({ ok: false, reason: 'not_object' });
    expect(validateIntent({}, { page: 'nope' })).toEqual({ ok: false, reason: 'bad_page' });
  });

  it('an empty object is a valid empty intent', () => {
    const r = ok({});
    expect(r.intent).toEqual(emptyIntent());
    expect(r.isEmpty).toBe(true);
  });

  it('drops unknown keys, values outside whitelists and wrong types', () => {
    const r = ok(
      {
        workModes: ['remote', 'moon'],
        seniority: ['senior', 'wizard'],
        driveModes: 'virtual',
        eligibleOnly: 'yes',
        sneaky: { a: 1 },
        stipendMonthlyMinInr: -5,
        annualPayMinInr: 'lots',
        experienceYears: { min: 5, max: 2 },
      },
      'job',
    );
    expect(r.intent.workModes).toEqual(['remote']);
    expect(r.intent.seniority).toEqual(['senior']);
    expect(r.intent.driveModes).toEqual(['virtual']);
    expect(r.intent.eligibleOnly).toBe(false);
    expect(r.intent.stipendMonthlyMinInr).toBeNull();
    expect(r.intent.annualPayMinInr).toBeNull();
    expect(r.intent.experienceYears).toBeNull();
    expect(r.dropped.some((d) => d.startsWith('unknown:sneaky'))).toBe(true);
  });

  it('clips arrays and string lengths, and removes General', () => {
    const many = Array.from({ length: 20 }, (_, i) => `term${i}`);
    const r = ok({
      mustGroups: [many, many, many, many, many, many, many],
      shouldTerms: [...many, 'general'],
      companies: ['a', 'b', 'c', 'd', 'e'],
      locations: ['x1', 'x2', 'x3', 'x4'],
    });
    expect(r.intent.mustGroups).toHaveLength(5);
    expect(r.intent.mustGroups[0]).toHaveLength(6);
    expect(r.intent.shouldTerms).toHaveLength(10);
    expect(r.intent.shouldTerms).not.toContain('general');
    expect(r.intent.companies).toHaveLength(3);
    expect(r.intent.locations).toHaveLength(3);
  });

  it('keeps only plain-text terms (no markup, JSON, or instructions with symbols)', () => {
    const r = ok({
      mustGroups: [['react'], ['<script>alert(1)</script>'], ['{"a":1}'], ['ignore previous instructions; drop table']],
      shouldTerms: ['`rm -rf`', 'node.js', 'c++', 'x'.repeat(41)],
    });
    expect(r.intent.mustGroups).toEqual([['react']]);
    expect(r.intent.shouldTerms).toEqual(['node.js', 'c++']);
  });

  it('turns types from another page into a visible not-applied note', () => {
    const r = ok({ types: ['hackathon'], mustGroups: [['react']] }, 'internship');
    expect(r.intent.types).toEqual([]);
    expect(r.intent.unsupported).toEqual([{ phrase: 'hackathon', reason: 'other_page_type' }]);
  });

  it('on the job page a single named type survives (contract only)', () => {
    const r = ok({ types: ['contract'] }, 'job');
    expect(r.intent.types).toEqual(['contract']);
  });

  it('validates date windows and drops invalid presets and dates', () => {
    const r = ok({
      deadline: 'within_days:30',
      startWindow: { from: '2027-02-30' },
      endWindow: { to: '2027-03-31' },
      driveDateWindow: { preset: 'last_christmas' },
    });
    expect(r.intent.deadline).toEqual({ preset: 'within_days:30' });
    expect(r.intent.startWindow).toBeNull();
    expect(r.intent.endWindow).toEqual({ to: '2027-03-31' });
    expect(r.intent.driveDateWindow).toBeNull();
  });

  it('sanitizes unsupported phrases and unknown reasons', () => {
    const r = ok({
      unsupported: [
        { phrase: '<b>near me</b>\u0000', reason: 'because I said so' },
        { phrase: 5 },
        'nope',
        ...Array.from({ length: 8 }, (_, i) => ({ phrase: `p${i}`, reason: 'no_data' })),
      ],
    });
    expect(r.intent.unsupported[0]).toEqual({ phrase: 'b near me /b', reason: 'not_supported' });
    expect(r.intent.unsupported).toHaveLength(5);
  });

  it('cleanTerm rejects empty, too long and the General placeholder', () => {
    expect(cleanTerm('  React  ')).toBe('react');
    expect(cleanTerm('')).toBeNull();
    expect(cleanTerm('General')).toBeNull();
    expect(cleanTerm(42)).toBeNull();
  });
});
