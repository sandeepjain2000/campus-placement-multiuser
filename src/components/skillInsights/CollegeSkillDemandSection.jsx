'use client';

import { useMemo } from 'react';
import { BarChart3 } from 'lucide-react';
import { ExportCsvSplitButton } from '@/components/export/ExportCsvSplitButton';
import SkillInsightsFilters, { FilterSelect } from '@/components/skillInsights/SkillInsightsFilters';
import {
  HowCalculated,
  InsufficientData,
  InsightsError,
  InsightsLoading,
  LimitedSample,
  ShareBar,
  TestDataNotice,
  TooLarge,
} from '@/components/skillInsights/SkillInsightsStates';
import { useSkillInsights } from '@/components/skillInsights/useSkillInsights';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { THRESHOLDS } from '@/lib/skillInsights/config';
import { collegeCsv, formatShare, plural } from '@/lib/skillInsights/display';
import { cn } from '@/lib/utils';

const scopeOf = () => 'college';

const omitted = (n, what, all) =>
  n === 1
    ? `1 student has no ${what} recorded. They're included only when all ${all} are selected.`
    : `${n} students have no ${what} recorded. They're included only when all ${all} are selected.`;

const figure = (part, total) => `${part} of ${total} · ${formatShare(part, total)}`;

function Summary({ data, mobile, children }) {
  const { sample, students, filters } = data;
  const tiles = [
    ['Postings counted', sample.counted],
    ['Postings without skills', sample.withoutSkills],
    ['Employers', sample.employers],
    ['Current students', students.total],
    ['Students with recorded skills', `${students.withSkills} of ${students.total}`],
  ];
  const notes = [
    students.withoutDepartment ? omitted(students.withoutDepartment, 'department', 'departments') : null,
    students.withoutBatch ? omitted(students.withoutBatch, 'graduation batch', 'batches') : null,
  ].filter(Boolean);
  const ungrouped = (filters.department || filters.batch) && students.withoutEligibilityGroup;
  return (
    <Card size="sm">
      <CardContent>
        <dl className={cn('m-0 gap-4 [display:grid]', mobile ? 'grid-cols-2' : 'grid-cols-3 lg:grid-cols-5')}>
          {tiles.map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse justify-end gap-0.5">
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="m-0 text-xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {notes.length ? <p className="text-muted-foreground mt-4 mb-0 text-xs">{notes.join(' ')}</p> : null}
        {ungrouped ? (
          <p className="text-muted-foreground mt-4 mb-0 text-sm">
            <span className="text-foreground font-medium">
              {ungrouped === students.total ? 'Branch filtering can’t be applied' : 'Branch filtering is only partly applied'}
            </span>
            {'. '}
            {ungrouped} of {plural(students.total, 'student')} in this selection {ungrouped === 1 ? 'has' : 'have'} no
            academic eligibility group, so batch limits apply but postings limited to other branches are still included.
          </p>
        ) : null}
        {children ? <div className="text-muted-foreground mt-4 text-sm">{children}</div> : null}
      </CardContent>
    </Card>
  );
}

function Priorities({ data, mobile }) {
  const { priorities, sample, students } = data;
  return (
    <Card size="sm" data-testid="skill-priorities">
      <CardHeader className="flex flex-col">
        <CardTitle role="heading" aria-level={2} className="text-base">Possible training priorities</CardTitle>
        <CardDescription>
          Frequently requested skills that few students have recorded. Check with students before planning training;
          skills are self-reported.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {priorities.status === 'sparse_coverage' ? (
          <p className="m-0">Possible priorities are hidden because fewer than half of these students have recorded skills.</p>
        ) : priorities.status === 'none_found' ? (
          <p className="m-0">No skill meets the priority criteria for this selection.</p>
        ) : (
          <ul className={cn('m-0 list-none gap-3 [display:grid] p-0', mobile ? 'grid-cols-1' : 'grid-cols-2 xl:grid-cols-3')}>
            {priorities.items.map((p) => (
              <li key={p.name} className="border-border flex min-w-0 flex-col gap-1 rounded-lg border bg-muted/30 p-3">
                <span className="min-w-0 font-medium wrap-anywhere">{p.name}</span>
                <span className="text-muted-foreground tabular-nums">
                  Requested in {p.postings} of {sample.counted} postings ({formatShare(p.postings, sample.counted)}) by{' '}
                  {plural(p.employers, 'employer')}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  Recorded by {p.students} of {students.withSkills} students ({formatShare(p.students, students.withSkills)})
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function SkillName({ row }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="min-w-0 font-medium wrap-anywhere">{row.name}</span>
      {row.priority ? <StatusBadge tone="indigo">Possible priority</StatusBadge> : null}
    </span>
  );
}

function Measure({ part, total }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="tabular-nums">{figure(part, total)}</span>
      <ShareBar part={part} total={total} className="h-1.5 max-w-48" />
    </div>
  );
}

function DemandTable({ data, mobile }) {
  const { skills, sample, students, coverageShown, filters } = data;
  return (
    <Card className="gap-0 py-0">
      <CardHeader className={cn('border-border flex flex-col border-b', mobile ? 'px-4 py-4' : 'py-5')}>
        <CardTitle role="heading" aria-level={2}>Most requested skills</CardTitle>
        <CardDescription>Last {filters.days} days, ranked by number of postings.</CardDescription>
      </CardHeader>
      {mobile ? (
        <ul className="divide-border m-0 list-none divide-y p-0">
          {skills.map((s) => (
            <li key={s.name} className="flex flex-col gap-3 px-4 py-4">
              <SkillName row={s} />
              <dl className="m-0 grid-cols-2 gap-3 [display:grid]">
                <div className="flex flex-col gap-1">
                  <dt className="text-muted-foreground text-xs">Demand (postings)</dt>
                  <dd className="m-0"><Measure part={s.postings} total={sample.counted} /></dd>
                </div>
                <div className="flex flex-col gap-1">
                  <dt className="text-muted-foreground text-xs">Employers</dt>
                  <dd className="m-0 tabular-nums">{s.employers}</dd>
                </div>
                {coverageShown ? (
                  <div className="col-span-2 flex flex-col gap-1">
                    <dt className="text-muted-foreground text-xs">Recorded by students</dt>
                    <dd className="m-0"><Measure part={s.students} total={students.withSkills} /></dd>
                  </div>
                ) : null}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="border-border">
              <TableHead className="pl-6">Skill</TableHead>
              <TableHead>Demand (postings)</TableHead>
              <TableHead className="text-right last:pr-6">Employers</TableHead>
              {coverageShown ? <TableHead className="pr-6 pl-10">Recorded by students</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {skills.map((s) => (
              <TableRow key={s.name} className="border-border">
                <TableCell className="py-3 pl-6 whitespace-normal"><SkillName row={s} /></TableCell>
                <TableCell className="py-3"><Measure part={s.postings} total={sample.counted} /></TableCell>
                <TableCell className="text-right tabular-nums last:pr-6">{s.employers}</TableCell>
                {coverageShown ? (
                  <TableCell className="py-3 pr-6 pl-10"><Measure part={s.students} total={students.withSkills} /></TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <CardFooter className={cn('border-border bg-muted/40 border-t py-4', mobile && 'px-4')}>
        <p className="text-muted-foreground m-0">
          {coverageShown
            ? 'Coverage is the share of students with recorded skills who list this skill. Students with no recorded skills aren’t included, and an unrecorded skill doesn’t mean a student doesn’t have it. Recorded skills are self-reported, not a measure of demonstrated ability.'
            : 'These figures cover only postings on PlacementHub approved for your campus. They don’t measure demand across the industry.'}
        </p>
      </CardFooter>
    </Card>
  );
}

/** College Skill Demand page. Analytics load only while this view is mounted. */
export default function CollegeSkillDemandSection({ mobile = false }) {
  const { data, error, loading, latest, filters, dirty, setFilters, reset, retry } = useSkillInsights(
    '/api/college/reports/skills',
    scopeOf,
  );

  const exportMenus = useMemo(() => {
    const csv = data ? collegeCsv(data) : null;
    if (!csv?.rows.length) return null;
    return [{ id: 'skill_demand', label: 'Skill demand', filename: 'reports_skill_demand', rowCount: csv.rows.length, getRows: () => csv }];
  }, [data]);

  const onReset = dirty ? reset : undefined;
  // The empty-state card carries its own reset button.
  const cardReset = data?.state === 'insufficient_data' || (data?.state === 'too_large' && data.tooLargeReason !== 'students');

  return (
    <section aria-labelledby="skill-demand-heading" className="animate-fadeIn flex min-w-0 flex-col gap-4 pb-12" data-testid="skill-demand">
      <header className="border-border mb-2 flex flex-col gap-4 border-b pb-5 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h1 id="skill-demand-heading" className="font-heading m-0 flex items-center gap-2 text-2xl font-semibold tracking-tight md:text-3xl">
            <BarChart3 className="size-7 shrink-0" aria-hidden />
            Skill Demand
          </h1>
          <p className="text-muted-foreground mt-1 mb-0 max-w-3xl text-sm md:text-base">
            Skills employers requested in postings approved for your campus, compared with skills current students have
            recorded. This page uses its own period, not the academic year selector.
          </p>
        </div>
        {exportMenus ? (
          <ExportCsvSplitButton mode="multi" size={mobile ? 'sm' : 'md'} className="shrink-0 self-end" exportMenus={exportMenus} />
        ) : null}
      </header>

      {latest?.testDataNotice ? <TestDataNotice /> : null}

      {latest && filters ? (
        <SkillInsightsFilters
          idPrefix="skill-demand"
          filters={filters}
          availableTypes={latest.availableTypes}
          onChange={setFilters}
          onReset={reset}
          dirty={dirty && !cardReset}
        >
          <FilterSelect
            id="skill-demand-department"
            label="Department"
            value={filters.department ? `d:${filters.department}` : ''}
            onValueChange={(v) => setFilters({ ...filters, department: v ? v.slice(2) : null })}
            items={[
              { value: 'all', label: 'All departments' },
              ...latest.filterOptions.departments.map((d) => ({ value: `d:${d.value}`, label: d.label })),
            ]}
          />
          <FilterSelect
            id="skill-demand-batch"
            label="Graduation batch"
            value={filters.batch ? String(filters.batch) : ''}
            onValueChange={(v) => setFilters({ ...filters, batch: v ? Number(v) : null })}
            items={[
              { value: 'all', label: 'All batches' },
              ...latest.filterOptions.batches.map((b) => ({ value: String(b), label: String(b) })),
            ]}
          />
        </SkillInsightsFilters>
      ) : null}

      <p className="sr-only" aria-live="polite">
        {data?.sample ? `${plural(data.sample.counted, 'posting')} and ${plural(data.students.total, 'student')} found.` : ''}
      </p>

      {loading ? <InsightsLoading label="Loading skill demand…" /> : null}
      {error ? <InsightsError title="Skill demand could not be loaded" message={error} onRetry={retry} /> : null}
      {data?.state === 'too_large' ? <TooLarge reason={data.tooLargeReason} onReset={onReset} /> : null}
      {data?.sample ? (
        <Summary data={data} mobile={mobile}>
          {data.state === 'ready' && !data.coverageShown ? (
            <p className="m-0">
              <span className="text-foreground font-medium">Student coverage isn’t shown</span>
              {'. '}
              Student coverage needs at least {THRESHOLDS.minStudentsWithSkills} students with recorded skills.{' '}
              {data.students.withSkills} of {plural(data.students.total, 'student')} in this selection{' '}
              {data.students.withSkills === 1 ? 'has' : 'have'} recorded skills. Possible training priorities are
              hidden too.
            </p>
          ) : null}
        </Summary>
      ) : null}
      {data?.state === 'insufficient_data' ? <InsufficientData sample={data.sample} onReset={onReset} college /> : null}
      {data?.state === 'ready' ? (
        <>
          <LimitedSample sample={data.sample} />
          {data.coverageShown ? <Priorities data={data} mobile={mobile} /> : null}
          <DemandTable data={data} mobile={mobile} />
        </>
      ) : null}
      {latest ? <HowCalculated scope="college" /> : null}
    </section>
  );
}
