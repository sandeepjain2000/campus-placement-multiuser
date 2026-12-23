'use client';

import Link from 'next/link';
import {
  AlertCircle,
  Ban,
  CalendarClock,
  CircleCheck,
  CirclePause,
  CirclePlay,
  CircleX,
  Clock,
  FilePen,
  ListChecks,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import CompanyNameLink from '@/components/CompanyNameLink';
import EntityLogo from '@/components/EntityLogo';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate } from '@/lib/utils';
import {
  offerStateLabel,
  openingTypeLabel,
  ppoLabel,
  trackerStageLabel,
} from '@/lib/studentJobTrackerLabels';

/** Status is always colour plus an icon plus text (never colour alone). */
const STATUS_ICON = {
  applied: Clock,
  shortlisted: ListChecks,
  in_progress: CirclePlay,
  on_hold: CirclePause,
  selected: CircleCheck,
  rejected: CircleX,
  withdrawn: Ban,
  draft: FilePen,
};

const STATUS_TONE = {
  applied: 'blue',
  shortlisted: 'indigo',
  in_progress: 'amber',
  on_hold: 'amber',
  selected: 'green',
  rejected: 'red',
  withdrawn: 'gray',
  draft: 'gray',
};

function statusKey(item) {
  return item.kind === 'draft' ? 'draft' : String(item.status || 'applied').toLowerCase();
}

function StatusCell({ item }) {
  const key = statusKey(item);
  const Icon = STATUS_ICON[key] || Clock;
  const offer = item.offer ? offerStateLabel(item.offer.state) : null;
  const ppo = item.ppo ? ppoLabel(item.ppo.status) : null;
  const closedOpening =
    item.view === 'active' && ['cancelled', 'closed'].includes(String(item.openingStatus || '').toLowerCase());
  const interview = item.interview;

  return (
    <div className="flex min-w-0 flex-col items-start gap-1.5">
      <StatusBadge tone={STATUS_TONE[key] || 'gray'} className="min-w-fit">
        <Icon className="size-3.5" aria-hidden />
        {trackerStageLabel(item) || 'Applied'}
      </StatusBadge>
      {item.outcomeAlert ? (
        <p className="text-muted-foreground m-0 max-w-[16rem] text-xs">{item.outcomeAlert}</p>
      ) : null}
      {offer ? (
        <StatusBadge tone={offer.tone} className="min-w-fit">
          {offer.label}
        </StatusBadge>
      ) : null}
      {ppo ? (
        <StatusBadge tone={ppo.tone} className="min-w-fit">
          {ppo.label}
        </StatusBadge>
      ) : null}
      {closedOpening ? (
        <span className="text-muted-foreground text-xs">
          {String(item.openingStatus).toLowerCase() === 'cancelled' ? 'This opening was cancelled' : 'This opening is closed'}
        </span>
      ) : null}
      {interview ? (
        <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
          <CalendarClock className="size-3.5" aria-hidden />
          Drive schedule: {formatDate(interview.date)}
          {interview.time ? ` · ${interview.time}` : ''}
          {interview.venue ? ` · ${interview.venue}` : ''}
        </span>
      ) : null}
    </div>
  );
}

function ActionsCell({ item, onResume, onDiscard, discardingId }) {
  if (item.kind === 'draft') {
    const blocked = Boolean(item.draft?.blockReason);
    return (
      <div className="flex flex-col items-end gap-2">
        {blocked ? (
          <p className="text-amber-700 dark:text-amber-400 m-0 flex max-w-[16rem] items-start gap-1.5 text-right text-xs">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>{item.draft.blockReason}</span>
          </p>
        ) : null}
        <div className="inline-flex items-center justify-end gap-1.5">
          <Button
            type="button"
            size="sm"
            onClick={() => onResume(item)}
            disabled={blocked}
            aria-disabled={blocked ? 'true' : undefined}
            title={blocked ? item.draft.blockReason : 'Open the application and finish it'}
          >
            Resume
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => onDiscard(item)}
            disabled={discardingId === item.id}
          >
            <Trash2 data-icon="inline-start" aria-hidden />
            Discard
          </Button>
        </div>
      </div>
    );
  }

  const offerDeadline = item.offer?.state === 'offer_pending' ? item.offer.deadline : null;
  return (
    <div className="flex flex-col items-end gap-2">
      {item.actionRequired ? (
        <div className="flex flex-col items-end gap-1">
          <StatusBadge tone="amber" className="min-w-fit">
            <AlertCircle className="size-3.5" aria-hidden />
            Needs your action
          </StatusBadge>
          {offerDeadline ? (
            <span className="text-muted-foreground text-xs">Respond by {formatDate(offerDeadline)}</span>
          ) : null}
        </div>
      ) : null}
      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
        {item.canReapply ? (
          <Button size="sm" render={<Link href={item.links.myApplications} />} nativeButton={false}>
            Apply again
          </Button>
        ) : null}
        {item.offer?.actionRequired ? (
          <Button size="sm" render={<Link href={item.links.offers} />} nativeButton={false}>
            Respond to offer
          </Button>
        ) : null}
        {item.ppo?.actionRequired ? (
          <Button size="sm" render={<Link href={item.links.ppo} />} nativeButton={false}>
            Respond to PPO
          </Button>
        ) : null}
        <Button size="sm" variant="outline" render={<Link href={item.links.myApplications} />} nativeButton={false}>
          My Applications
        </Button>
      </div>
    </div>
  );
}

/**
 * One tab's rows. Withdrawing is not offered here; it stays in My Applications.
 * @param {{ items: any[], view: string, onResume: (item: any) => void, onDiscard: (item: any) => void, discardingId?: string | null }} props
 */
export default function JobTrackerTable({ items, view, onResume, onDiscard, discardingId = null }) {
  const dateHeading = view === 'incomplete' ? 'Saved' : 'Submitted';
  return (
    <Table className="student-opportunities-table">
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Company</TableHead>
          <TableHead>Role</TableHead>
          <TableHead>Type</TableHead>
          <TableHead className="min-w-[6.5rem]">Status</TableHead>
          <TableHead>{dateHeading}</TableHead>
          <TableHead className="pr-4 text-right">Next step</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TableRow key={item.key} data-state={item.actionRequired ? 'selected' : undefined}>
            <TableCell data-label="Company" className="pl-4">
              <div className="flex min-w-0 items-center gap-2">
                <EntityLogo name={item.company} size="sm" shape="rounded" />
                <span className="truncate font-medium" title={item.company || undefined}>
                  <CompanyNameLink name={item.company} website={item.website} />
                </span>
              </div>
            </TableCell>
            <TableCell data-label="Role" className="max-w-[12rem] text-sm">
              <span className="block truncate" title={item.title || undefined}>
                {item.title}
              </span>
            </TableCell>
            <TableCell data-label="Type" className="text-sm">
              {openingTypeLabel(item.openingType)}
            </TableCell>
            <TableCell data-label="Status" className="min-w-[6.5rem]">
              <StatusCell item={item} />
            </TableCell>
            <TableCell data-label={dateHeading} className="text-sm whitespace-nowrap">
              {formatDate(item.appliedAt)}
            </TableCell>
            <TableCell data-label="Next step" className="pr-4 text-right">
              <ActionsCell item={item} onResume={onResume} onDiscard={onDiscard} discardingId={discardingId} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
