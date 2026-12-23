import { NOT_APPLIED_LABELS, applyCapabilities, getPageAdapter } from '@/lib/aiSearch/pageAdapters';
import { buildSearchSpec, createEmptySpec } from '@/lib/aiSearch/searchSpec';
import { PAGES, PAGE_TYPES } from '@/lib/aiSearch/intentSchema';

const student = { cgpa: 8, hasResume: true, isPlacementLocked: false, backlogsActive: 0, branch: 'CSE', department: 'B.Tech', batchYear: 2026 };

describe('getPageAdapter', () => {
  it('has an adapter and a type list for every page', () => {
    for (const page of PAGES) {
      const a = getPageAdapter(page);
      expect(a).not.toBeNull();
      expect(a.types).toEqual(PAGE_TYPES[page]);
    }
    expect(getPageAdapter('nope')).toBeNull();
  });

  it('declares only supportable criteria per page', () => {
    expect(getPageAdapter('internship').capabilities).toMatchObject({ stipendMonthly: true, startWindow: true, endWindow: true, location: false, workMode: false });
    expect(getPageAdapter('job').capabilities).toMatchObject({ location: true, workMode: true, seniority: true, experience: true, types: true, stipendMonthly: false });
    expect(getPageAdapter('drives').capabilities).toMatchObject({ driveMode: true, driveWindow: true, annualPay: true, stipendMonthly: false });
    // Only full_time, contract and ppo drives have a trusted annual unit.
    const a = getPageAdapter('drives');
    expect(['full_time', 'contract', 'ppo'].every((t) => a.payAnnualApplicable({ jobType: t }))).toBe(true);
    expect(a.payAnnualApplicable({ jobType: 'internship' })).toBe(false);
    expect(getPageAdapter('project').capabilities).toMatchObject({ annualPay: false, stipendMonthly: false, deadline: true });
    expect(getPageAdapter('hackathon').capabilities).toMatchObject({ annualPay: false, stipendMonthly: false, deadline: true });
  });

  it('alumni jobs always filter on annual pay; the old "pending" reason no longer exists', () => {
    expect(getPageAdapter('job').capabilities.annualPay).toBe(true);
    expect(NOT_APPLIED_LABELS).not.toHaveProperty('pay_filter_pending');
    // Alumni jobs carry annual CTC only; the stipend filter stays off there.
    expect(getPageAdapter('job').capabilities.stipendMonthly).toBe(false);
  });
});

describe('legacy predicates are the real existing ones', () => {
  it('internships: company + title + application status, one contiguous substring', () => {
    const a = getPageAdapter('internship');
    const row = { companyName: 'Acme', title: 'React Intern', applicationStatus: 'shortlisted' };
    expect(a.legacyMatch(row, 'acme react')).toBe(true);
    expect(a.legacyMatch(row, 'SHORTLISTED')).toBe(true);
    expect(a.legacyMatch(row, 'react acme')).toBe(false);
    expect(a.legacyMatch(row, '')).toBe(true); // empty search matches everything, as today
  });

  it('drives: company OR role, whole query, not status', () => {
    const a = getPageAdapter('drives');
    const d = { company: 'Acme', role: 'Software Engineer', applicationStatus: 'applied' };
    expect(a.legacyMatch(d, 'soft')).toBe(true);
    expect(a.legacyMatch(d, 'acme software')).toBe(false);
    expect(a.legacyMatch(d, 'applied')).toBe(false);
  });

  it('projects and hackathons have no legacy search', () => {
    expect(getPageAdapter('project').legacyMatch({ title: 'x', companyName: 'x' }, 'x')).toBe(false);
    expect(getPageAdapter('hackathon').legacyMatch({ title: 'x', companyName: 'x' }, 'x')).toBe(false);
  });
});

describe('canApplyNow matches the Apply control', () => {
  const ctx = { currentStudent: student, applyOptions: {}, globalBlockedReason: null };
  const a = getPageAdapter('internship');

  it('program rows: open and eligible', () => {
    expect(a.canApplyNow({ jobType: 'internship', minCgpa: 6, status: 'published' }, ctx)).toBe(true);
  });
  it('program rows: CGPA too low, already applied, closed status, global block', () => {
    expect(a.canApplyNow({ jobType: 'internship', minCgpa: 9.5, status: 'published' }, ctx)).toBe(false);
    expect(a.canApplyNow({ jobType: 'internship', minCgpa: 6, hasApplied: true }, ctx)).toBe(false);
    expect(a.canApplyNow({ jobType: 'internship', status: 'closed' }, ctx)).toBe(false);
    expect(a.canApplyNow({ jobType: 'internship', minCgpa: 6 }, { ...ctx, globalBlockedReason: 'Upload your CV' })).toBe(false);
  });
  it('program rows: an expired deadline blocks apply', () => {
    expect(a.canApplyNow({ jobType: 'internship', status: 'published', applicationDeadline: new Date(2020, 0, 1) }, ctx)).toBe(false);
  });

  it('drives follow the Drives page rules (expired, withdrawn, rejected, applied)', () => {
    const d = getPageAdapter('drives');
    const dctx = { ...ctx, driveApplyOptions: { openStatuses: ['approved', 'scheduled'] } };
    const base = { status: 'approved', jobType: 'full_time', deadline: null, applied: false, applicationStatus: null };
    expect(d.canApplyNow(base, dctx)).toBe(true);
    expect(d.canApplyNow({ ...base, deadline: new Date(2020, 0, 1).toISOString() }, dctx)).toBe(false);
    expect(d.canApplyNow({ ...base, applied: true, applicationStatus: 'applied' }, dctx)).toBe(false);
    expect(d.canApplyNow({ ...base, applicationStatus: 'withdrawn' }, dctx)).toBe(false);
    expect(d.canApplyNow({ ...base, applicationStatus: 'rejected' }, dctx)).toBe(false);
    expect(d.canApplyNow({ ...base, status: 'completed' }, dctx)).toBe(false);
  });
});

describe('applyCapabilities', () => {
  it('removes unsupported criteria and records why', () => {
    const spec = createEmptySpec();
    spec.locations = ['pune'];
    spec.workModes = ['remote'];
    spec.seniority = ['senior'];
    spec.windows.start = { preset: 'next_month' };
    spec.annualPayMin = 1_000_000;
    const out = applyCapabilities(spec, getPageAdapter('hackathon'));
    expect(out.locations).toEqual([]);
    expect(out.workModes).toEqual([]);
    expect(out.seniority).toEqual([]);
    expect(out.windows.start).toBeNull();
    expect(out.annualPayMin).toBeNull();
    expect(out.notApplied.map((n) => n.reason).sort()).toEqual(
      ['no_location_data', 'not_supported_here', 'not_supported_here', 'not_supported_here', 'pay_unit_ambiguous'].sort(),
    );
    // The input spec is not mutated.
    expect(spec.locations).toEqual(['pune']);
  });

  it('keeps what the page supports', () => {
    const spec = createEmptySpec();
    spec.stipendMonthlyMin = 10000;
    spec.windows.start = { preset: 'next_month' };
    const out = applyCapabilities(spec, getPageAdapter('internship'));
    expect(out.stipendMonthlyMin).toBe(10000);
    expect(out.windows.start).toEqual({ preset: 'next_month' });
    expect(out.notApplied).toEqual([]);
  });
});

describe('buildSearchSpec local constraint rules', () => {
  const build = (rawQuery, page = 'internship') => buildSearchSpec({ rawQuery, page, defaultDateField: getPageAdapter(page).defaultDateField });

  it('internship amounts are monthly stipends', () => {
    expect(build('internships paying over 15k').stipendMonthlyMin).toBe(15000);
    expect(build('internships under 20k').stipendMonthlyMax).toBe(20000);
  });

  it('on other pages a bare k figure is ambiguous and a lakh figure is annual', () => {
    expect(build('jobs paying over 15k', 'job').notApplied).toEqual([{ phrase: 'pay', reason: 'pay_unit_ambiguous' }]);
    expect(build('jobs paying over 12 lpa', 'job').annualPayMin).toBe(1_200_000);
  });

  it('a short keyword is never a filter; a sentence is', () => {
    expect(build('remote', 'job').workModes).toEqual([]);
    expect(build('remote', 'job').literalTokens).toEqual(['remote']);
    const s = build('remote react developer', 'job');
    expect(s.workModes).toEqual(['remote']);
    expect(s.literalTokens).toEqual(['react', 'developer']);
  });

  it('drive pages default dates to the drive date; program pages to the deadline', () => {
    expect(build('drives this week', 'drives').windows.drive).toEqual({ preset: 'this_week' });
    expect(build('internships this month').windows.deadline).toEqual({ preset: 'this_month' });
    expect(build('internships starting next month').windows.start).toEqual({ preset: 'next_month' });
  });

  it('the page word and filter words are not required text', () => {
    expect(build('internships closing this month').literalTokens).toEqual([]);
  });
});

describe('short queries are interpreted locally, whatever their length (task 3.4)', () => {
  const build = (rawQuery, page) => {
    const a = getPageAdapter(page);
    return applyCapabilities(buildSearchSpec({ rawQuery, page, defaultDateField: a.defaultDateField }), a);
  };

  it('"hybrid jobs" filters alumni jobs by work mode', () => {
    const s = build('hybrid jobs', 'job');
    expect(s.workModes).toEqual(['hybrid']);
    expect(s.literalTokens).toEqual([]);
  });

  it('"virtual drives" and "hybrid drives" filter by drive mode', () => {
    expect(build('virtual drives', 'drives').driveModes).toEqual(['virtual']);
    expect(build('hybrid drives', 'drives').driveModes).toEqual(['hybrid']);
    expect(build('on campus drives', 'drives').driveModes).toEqual(['on_campus']);
  });

  it('"remote internships" is reported as not applied, never turned into a keyword', () => {
    const s = build('remote internships', 'internship');
    expect(s.notApplied).toEqual([{ phrase: 'remote', reason: 'not_supported_here' }]);
    expect(s.literalTokens).toEqual([]);
    expect(s.workModes).toEqual([]);
  });

  it('a mode word the page cannot honour is reported, for example "virtual jobs" and "remote drives"', () => {
    expect(build('virtual jobs', 'job').notApplied.map((n) => n.reason)).toEqual(['not_supported_here']);
    expect(build('remote drives', 'drives').notApplied.map((n) => n.reason)).toEqual(['not_supported_here']);
  });

  it('a lone mode word stays a keyword so existing keyword matches are not turned into filters', () => {
    for (const [q, page] of [['remote', 'job'], ['hybrid', 'job'], ['virtual', 'drives']]) {
      const s = build(q, page);
      expect(s.workModes).toEqual([]);
      expect(s.driveModes).toEqual([]);
      expect(s.notApplied).toEqual([]);
      expect(s.literalTokens).toEqual([q]);
    }
  });

  it('the page word alone ("internships") adds no text requirement; it does not exclude anything', () => {
    expect(build('internships', 'internship').literalTokens).toEqual([]);
    expect(build('drives', 'drives').literalTokens).toEqual([]);
  });

  it('a non-filter word is kept as a keyword when no filter was applied ("start up engineer")', () => {
    expect(build('start up engineer', 'job').literalTokens).toEqual(['start', 'up', 'engineer']);
  });
});