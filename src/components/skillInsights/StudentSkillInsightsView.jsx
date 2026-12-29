'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, Info, TrendingUp } from 'lucide-react';
import StudentBrowsePrerequisitePanel from '@/components/student/StudentBrowsePrerequisitePanel';
import SkillInsightsFilters from '@/components/skillInsights/SkillInsightsFilters';
import {
  HowCalculated,
  InsufficientData,
  InsightsError,
  InsightsLoading,
  LimitedSample,
  Notice,
  NoticeBody,
  ShareBar,
  TestDataNotice,
  TooLarge,
  notCountedText,
} from '@/components/skillInsights/SkillInsightsStates';
import { useSkillInsights } from '@/components/skillInsights/useSkillInsights';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatShare, plural } from '@/lib/skillInsights/display';

const ENDPOINT = '/api/student/skill-insights';
const scopeOf = (body) => body.audience;

/** Skill Insights reuses the browse gate, but the page is not a listings screen. */
function skillInsightsGateCopy(gate = {}) {
  const missing = (Array.isArray(gate.profileMissingLabels) ? gate.profileMissingLabels : []).filter(Boolean);
  const needsProfile = gate.profileComplete === false;
  const needsCv = gate.hasResume === false;
  if (needsProfile && needsCv) {
    return {
      browseGateTitle: 'Complete your profile and upload your CV to see Skill Insights',
      browseGateMessage: missing.length
        ? `Add ${missing.join(', ')} in Profile and upload your primary CV before Skill Insights can be shown.`
        : 'Finish your academic profile and upload your primary CV before Skill Insights can be shown.',
    };
  }
  if (needsCv) {
    return {
      browseGateTitle: 'Upload your CV to see Skill Insights',
      browseGateMessage: 'Upload your primary CV in Profile before Skill Insights can be shown.',
    };
  }
  return {
    browseGateTitle: 'Complete your profile to see Skill Insights',
    browseGateMessage: missing.length === 1
      ? `Please add your ${missing[0].toLowerCase()} in Profile before Skill Insights can be shown.`
      : missing.length > 1
        ? `Please complete your profile — add ${missing.join(', ')} — before Skill Insights can be shown.`
        : 'Finish your academic profile before Skill Insights can be shown.',
  };
}

const VIEWS = [
  { value: 'all', label: 'All', keep: () => true },
  { value: 'recorded', label: 'Recorded', keep: (s) => s.recorded === true },
  { value: 'unrecorded', label: 'Not recorded', keep: (s) => s.recorded === false },
];

const RELEVANCE = {
  full: { label: 'Only openings for my branch and batch', help: 'Uses the same branch and batch rules as applications.' },
  batchOnly: {
    label: 'Only openings for my batch',
    help: 'Branch filtering can’t be applied because your profile has no academic eligibility group. Openings limited to other branches are still included.',
  },
};

function RecordedBadge({ recorded }) {
  return recorded ? (
    <StatusBadge tone="green">
      <Check className="size-3" aria-hidden />
      Recorded in your profile
    </StatusBadge>
  ) : (
    <StatusBadge tone="gray">Not recorded in your profile</StatusBadge>
  );
}

function ProfileLink({ variant = 'outline' }) {
  return (
    <Button variant={variant} size="sm" className="w-fit" render={<Link href="/dashboard/student/profile" />} nativeButton={false}>
      Go to My Profile
    </Button>
  );
}

function SkillList({ data }) {
  const [view, setView] = useState('all');
  const { skills, sample, hasProfileSkills, branchMatchingApplied, filters } = data;
  const total = sample.counted;
  const rows = hasProfileSkills ? skills.filter((VIEWS.find((v) => v.value === view) || VIEWS[0]).keep) : skills;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-border flex flex-col gap-3 border-b px-4 py-4 md:flex-row md:px-6 md:py-5 md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <CardTitle role="heading" aria-level={2}>Most requested skills</CardTitle>
          <CardDescription className="max-w-2xl">
            Based on {plural(total, 'posting')} from {plural(sample.employers, 'employer')} in the last {filters.days} days.
            {branchMatchingApplied === false && filters.relevant ? ' Filtered by batch only.' : ''}
            {sample.withoutSkills ? ` ${notCountedText(sample.withoutSkills)}` : ''}
          </CardDescription>
        </div>
        {hasProfileSkills ? (
          <Tabs value={view} onValueChange={setView}>
            <TabsList aria-label="Filter by profile status" className="h-auto w-fit max-w-full flex-wrap">
              {VIEWS.map((v) => (
                <TabsTrigger key={v.value} value={v.value} className="text-xs sm:text-sm">{v.label}</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        ) : null}
      </CardHeader>

      {!rows.length ? (
        <CardContent className="text-muted-foreground py-10 text-center">None of the listed skills are in this view.</CardContent>
      ) : (
        <>
          <div className="hidden md:block" data-testid="skills-table">
            <Table>
              <TableHeader>
                <TableRow className="border-border">
                  <TableHead className="pl-6">Skill</TableHead>
                  <TableHead className="text-right">Postings</TableHead>
                  <TableHead className="w-[32%] pl-8 last:pr-6">Share of postings</TableHead>
                  {hasProfileSkills ? <TableHead className="pr-6 pl-8">Your profile</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((s) => (
                  <TableRow key={s.name} className="border-border">
                    <TableCell className="py-3 pl-6 font-medium wrap-anywhere whitespace-normal">{s.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.postings} of {total}</TableCell>
                    <TableCell className="pl-8 last:pr-6">
                      <div className="flex items-center gap-3">
                        <span className="w-11 tabular-nums">{formatShare(s.postings, total)}</span>
                        <ShareBar part={s.postings} total={total} className="flex-1" />
                      </div>
                    </TableCell>
                    {hasProfileSkills ? (
                      <TableCell className="pr-6 pl-8"><RecordedBadge recorded={s.recorded} /></TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="divide-border m-0 list-none divide-y p-0 md:hidden" data-testid="skills-list">
            {rows.map((s) => (
              <li key={s.name} className="flex flex-col gap-2 px-4 py-4">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 font-medium wrap-anywhere">{s.name}</span>
                  <span className="font-medium tabular-nums">{formatShare(s.postings, total)}</span>
                </div>
                <ShareBar part={s.postings} total={total} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground tabular-nums">{s.postings} of {total} postings</span>
                  {hasProfileSkills ? <RecordedBadge recorded={s.recorded} /> : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <CardFooter className="border-border bg-muted/40 flex-col items-start gap-3 border-t px-4 py-4 sm:flex-row md:px-6 sm:items-center sm:justify-between">
        <p className="text-muted-foreground m-0 max-w-3xl">
          Not recorded means this skill isn&apos;t listed in your profile. It doesn&apos;t mean you don&apos;t have it.
          These figures describe postings on PlacementHub approved for your campus. Profile skills are
          self-reported and aren&apos;t a measure of ability.
        </p>
        <ProfileLink />
      </CardFooter>
    </Card>
  );
}

export default function StudentSkillInsightsView() {
  const { data, error, loading, latest, filters, dirty, setFilters, reset, retry } = useSkillInsights(ENDPOINT, scopeOf);
  const audience = latest?.audience;
  const gated = data?.state === 'gated';
  const open = Boolean(latest) && latest.state !== 'gated';
  const onReset = dirty ? reset : undefined;
  // The empty-state card carries its own reset button.
  const cardReset = data?.state === 'insufficient_data' || (data?.state === 'too_large' && data.tooLargeReason !== 'students');

  return (
    <div className="animate-fadeIn flex min-w-0 flex-col gap-4" data-testid="skill-insights">
      <div className="min-w-0">
        <h1 className="text-foreground m-0 flex items-center gap-3 text-2xl font-semibold tracking-tight">
          <TrendingUp className="text-muted-foreground size-7 shrink-0" strokeWidth={1.5} aria-hidden />
          Skill Insights
        </h1>
        <p className="text-muted-foreground mt-1 mb-0 text-sm">
          {audience === 'alumni'
            ? 'Skills requested in alumni jobs approved for your campus on PlacementHub.'
            : 'Skills requested in opportunities approved for your campus on PlacementHub.'}
        </p>
      </div>

      {open && latest.testDataNotice ? <TestDataNotice /> : null}
      {gated ? (
        <StudentBrowsePrerequisitePanel
          {...data.gate}
          {...skillInsightsGateCopy(data.gate)}
          footerNote="Skill Insights stays hidden until the requirements above are satisfied."
        />
      ) : null}

      {open && filters ? (
        <SkillInsightsFilters
          idPrefix="skill-insights"
          filters={filters}
          availableTypes={latest.availableTypes}
          onChange={setFilters}
          onReset={reset}
          dirty={dirty && !cardReset}
          relevance={audience === 'campus' ? RELEVANCE[latest.branchMatchingApplied === false ? 'batchOnly' : 'full'] : null}
        />
      ) : null}

      <p className="sr-only" aria-live="polite">
        {data?.sample ? `${plural(data.sample.counted, 'posting')} found.` : ''}
      </p>

      {loading ? <InsightsLoading /> : null}
      {error ? <InsightsError title="Could not load skill insights" message={error} onRetry={retry} /> : null}
      {data?.state === 'insufficient_data' ? <InsufficientData sample={data.sample} onReset={onReset} /> : null}
      {data?.state === 'too_large' ? <TooLarge reason={data.tooLargeReason} onReset={onReset} /> : null}
      {data?.state === 'ready' ? (
        <>
          <LimitedSample sample={data.sample} />
          {data.hasProfileSkills ? null : (
            <Notice>
              <Info className="mt-0.5" aria-hidden />
              <NoticeBody title="See which of these skills are on your profile">Add the skills you have in My Profile and they&apos;ll be marked here.</NoticeBody>
            </Notice>
          )}
          <SkillList data={data} />
        </>
      ) : null}
      {open ? <HowCalculated scope={audience} /> : null}
    </div>
  );
}
