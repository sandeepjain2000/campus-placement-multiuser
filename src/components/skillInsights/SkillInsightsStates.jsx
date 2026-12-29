'use client';

import { useId } from 'react';
import { ChevronDown, FlaskConical, Info } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { THRESHOLDS } from '@/lib/skillInsights/config';
import { plural } from '@/lib/skillInsights/display';
import { cn } from '@/lib/utils';

/** Informational callout. Preflight is off in this app, so borders need an explicit colour. */
export function Notice({ children, className, ...props }) {
  return (
    <Alert role="note" className={cn('border-border flex items-start gap-3 px-4 py-3.5 [&>svg]:shrink-0', className)} {...props}>
      {children}
    </Alert>
  );
}

export function NoticeBody({ title, children }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="text-pretty">{children}</AlertDescription>
    </div>
  );
}

export function TestDataNotice() {
  return (
    <Notice className="border-amber-500/40 bg-amber-500/5" data-testid="skill-insights-test-notice">
      <FlaskConical className="mt-0.5" aria-hidden />
      <NoticeBody title="Test environment: sample data">
        This site mostly contains synthetic and demonstration postings and profiles. The figures here are for
        testing and don&apos;t represent real employer or industry demand.
      </NoticeBody>
    </Notice>
  );
}

export function InsightsLoading({ label = 'Loading skill insights…' }) {
  return (
    <Card aria-busy="true" role="status">
      <CardContent className="flex flex-col gap-3">
        <p className="text-muted-foreground m-0">{label}</p>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </CardContent>
    </Card>
  );
}

export function InsightsError({ title, message, onRetry }) {
  return (
    <Alert variant="destructive" className="border-destructive/40 flex flex-col gap-1">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <span>{message}</span>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function MessageCard({ title, children, onReset }) {
  return (
    <Card className="gap-0 py-8 sm:py-10">
      <CardContent className="flex flex-col items-center gap-1 px-6 text-center">
        <CardTitle className="text-lg" role="heading" aria-level={2}>{title}</CardTitle>
        <CardDescription className="max-w-md">{children}</CardDescription>
        {onReset ? (
          <Button type="button" variant="outline" size="sm" className="mt-4" onClick={onReset}>
            Reset filters
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function notCountedText(n) {
  return n === 1
    ? '1 more posting listed no skills and isn’t counted.'
    : `${n} more postings listed no skills and aren’t counted.`;
}

export function InsufficientData({ sample, onReset, college = false }) {
  return (
    <MessageCard title="Not enough postings yet" onReset={onReset}>
      We found {plural(sample.counted, 'posting')} with skills from {plural(sample.employers, 'employer')} for these
      filters. Insights need at least {THRESHOLDS.minPostings} postings from {THRESHOLDS.minEmployers} or more
      employers.
      {!college && sample.withoutSkills ? ` ${notCountedText(sample.withoutSkills)}` : ''}
    </MessageCard>
  );
}

export function TooLarge({ reason, onReset }) {
  return reason === 'students' ? (
    <MessageCard title="Too much data to show">
      This college has more student records than the report can process at once.
    </MessageCard>
  ) : (
    <MessageCard title="Too many postings to show" onReset={onReset}>
      Choose a shorter period or fewer opportunity types.
    </MessageCard>
  );
}

export function LimitedSample({ sample }) {
  if (!sample?.limited) return null;
  return (
    <Notice>
      <Info className="mt-0.5" aria-hidden />
      <NoticeBody title="Limited sample">
        These figures are based on {sample.counted} postings, so a few postings can change the percentages a lot.
      </NoticeBody>
    </Notice>
  );
}

export function ShareBar({ part, total, className = '' }) {
  const pct = total ? Math.max(0, Math.min(100, (100 * part) / total)) : 0;
  return (
    <div className={cn('bg-muted h-2 overflow-hidden rounded-full', className)} aria-hidden>
      <div className="bg-primary h-full rounded-full" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function HowCalculated({ scope }) {
  const id = useId();
  const college = scope === 'college';
  return (
    <details className="group/how bg-card ring-foreground/10 rounded-xl text-sm ring-1">
      <summary
        id={id}
        className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-4 font-medium focus-visible:outline-2 md:px-6 [&::-webkit-details-marker]:hidden"
      >
        How this is calculated
        <ChevronDown className="text-muted-foreground size-4 transition-transform group-open/how:rotate-180" aria-hidden />
      </summary>
      <ul aria-labelledby={id} className="text-muted-foreground m-0 flex list-disc flex-col gap-2 pr-4 pb-5 pl-9 md:pr-6 md:pl-10">
        <li>
          We count {scope === 'alumni' ? 'alumni jobs' : 'opportunities'} published or approved in the chosen period
          that your campus approved and whose employer is still an approved partner. Closed and completed
          opportunities are included. Cancelled, rejected and withdrawn ones are not.
        </li>
        <li>Each opportunity counts once, whatever its number of openings. Each skill counts once per opportunity.</li>
        <li>
          Share is the number of postings asking for a skill divided by all counted postings. One posting can ask
          for several skills, so shares can add up to more than 100%. Up to {THRESHOLDS.topSkills} skills are listed.
        </li>
        <li>
          Different spellings of the same skill, such as Excel and MS Excel, are combined. Postings with no skills,
          or only placeholders such as &quot;General&quot;, aren&apos;t counted.
        </li>
        <li>
          Results appear when at least {THRESHOLDS.minPostings} postings from {THRESHOLDS.minEmployers} employers
          match your filters.
        </li>
        {scope !== 'alumni' ? (
          <li>
            Branch limits on postings are applied only for {college ? 'students who have' : 'you if you have'} an
            academic eligibility group on the profile.
            {college
              ? ' A department or batch filter always applies batch limits.'
              : ' With the filter on, batch limits are always applied.'}
          </li>
        ) : null}
        {college ? (
          <>
            <li>
              A department or batch filter keeps postings open to at least one student in that group. Only current
              students are included.
            </li>
            <li>
              Coverage is shown when at least {THRESHOLDS.minStudentsWithSkills} students in the selection have
              recorded skills. It reflects what is listed on profiles and is not a measure of ability.
            </li>
            <li>
              A possible priority is a skill asked for in at least {THRESHOLDS.priorityMinPostings} postings and 20%
              of them, by {THRESHOLDS.priorityMinEmployers} or more employers, and recorded by fewer than 20% of
              students with recorded skills. At least half of the students must have recorded skills.
            </li>
          </>
        ) : (
          <>
            <li>
              Opportunities you hid, and opportunities you can&apos;t currently apply to, still count toward these
              totals.
            </li>
            <li>&quot;Recorded&quot; only means the skill is listed on your profile. It doesn&apos;t measure ability.</li>
          </>
        )}
        <li>
          These figures cover only postings on PlacementHub approved for your campus. They don&apos;t measure demand
          across the industry.
        </li>
      </ul>
    </details>
  );
}
