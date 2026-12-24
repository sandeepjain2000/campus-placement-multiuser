'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { AlertCircle, ListChecks } from 'lucide-react';
import ConfirmDialog from '@/components/ConfirmDialog';
import DataTableToolbar from '@/components/DataTableToolbar';
import PageLoading from '@/components/PageLoading';
import { useToast } from '@/components/ToastProvider';
import JobTrackerTable from '@/components/student/tracker/JobTrackerTable';
import { useProgramApplicationWithCv, useStudentApplyWithCvModal } from '@/components/student/StudentCvApply';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { rowMatchesSearch } from '@/lib/dataTableQuery';
import { formatFilterBadgeLabelParen } from '@/lib/filterBadgeLabel';
import {
  discardApplicationDraft,
  saveApplicationDraft,
  submitDriveApplication,
} from '@/lib/studentApplyClient';
import {
  TRACKER_TABS,
  emptyStateFor,
  filterTrackerItems,
  tabCounts,
  tabForNeedsAction,
  trackerSearchText,
  trackerTypeOptions,
} from '@/lib/studentJobTrackerLabels';

const TRACKER_KEY = '/api/student/job-tracker';

const fetcher = async (url) => {
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Failed to load your applications');
  return body;
};

const SORT_OPTIONS = [
  { value: 'recommended', label: 'Recommended', compare: () => 0 }, // keeps the server order
  { value: 'recent', label: 'Newest first', compare: (a, b) => String(b.appliedAt || '').localeCompare(String(a.appliedAt || '')) },
  { value: 'company', label: 'Company (A to Z)', compare: (a, b) => String(a.company || '').localeCompare(String(b.company || ''), undefined, { sensitivity: 'base' }) },
];

export default function JobTrackerPage() {
  const { addToast } = useToast();
  const { data, error, isLoading, mutate } = useSWR(TRACKER_KEY, fetcher, { dedupingInterval: 0 });

  const [tab, setTab] = useState('active');
  const [needsAction, setNeedsAction] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sort, setSort] = useState('recommended');
  const [discardTarget, setDiscardTarget] = useState(null);
  const [discardingId, setDiscardingId] = useState(null);
  const [driveLocation, setDriveLocation] = useState('');

  const items = useMemo(() => data?.items ?? [], [data]);
  const audience = data?.audience ?? 'student';
  const counts = data?.counts ?? { active: 0, incomplete: 0, outcomes: 0, withdrawn: 0, needsAction: 0 };

  const tabTotals = useMemo(() => tabCounts(items, { needsAction }), [items, needsAction]);
  const typeOptions = useMemo(() => trackerTypeOptions(items), [items]);

  const inTab = useMemo(
    () => filterTrackerItems(items, { view: tab, needsAction, type: typeFilter === 'all' ? '' : typeFilter }),
    [items, tab, needsAction, typeFilter],
  );
  const visible = useMemo(() => {
    const searched = inTab.filter((row) => rowMatchesSearch(row, trackerSearchText, search));
    const cmp = SORT_OPTIONS.find((o) => o.value === sort)?.compare;
    return cmp ? [...searched].sort(cmp) : searched;
  }, [inTab, search, sort]);

  const hasActiveFilters = Boolean(search.trim()) || typeFilter !== 'all' || sort !== 'recommended';
  const clearFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setSort('recommended');
  };

  // Resume reopens the existing apply dialog. Submitting goes through the existing apply routes,
  // which remove the draft after they succeed; nothing here converts a draft into an application.
  const { startApply, pickerModal } = useProgramApplicationWithCv({ addToast, mutate: () => mutate() });

  const { openApplyModal: openDriveModal, applyModal: driveModal } = useStudentApplyWithCvModal({
    onApply: async (cvId, metadata) => {
      const draft = metadata?.draft;
      if (!draft?.draft?.driveId) return;
      const res = await submitDriveApplication({
        driveId: draft.draft.driveId,
        cvId,
        locationPreference: driveLocation,
      });
      if (!res.ok) {
        addToast(res.error, 'warning');
        throw new Error(res.error);
      }
      addToast(`Applied to ${draft.company}. Good luck!`, 'info');
      await mutate();
    },
    onSaveDraft: async (cvId, metadata) => {
      const draft = metadata?.draft;
      if (!draft?.draft?.driveId) return;
      const saved = await saveApplicationDraft({
        driveId: draft.draft.driveId,
        cvId,
        locationPreference: driveLocation,
      });
      if (!saved.ok) {
        addToast(saved.error || 'Could not save draft.', 'warning');
        throw new Error(saved.error || 'draft failed');
      }
      addToast('Draft saved.', 'info');
      await mutate();
    },
    onError: (msg) => addToast(msg, 'warning'),
    renderExtras: (_metadata, { submitting = false } = {}) => (
      <Field>
        <FieldLabel htmlFor="tracker-drive-location">Preferred location (optional)</FieldLabel>
        <Input
          id="tracker-drive-location"
          type="text"
          placeholder="E.g. Bangalore, Remote, Any"
          value={driveLocation}
          onChange={(e) => setDriveLocation(e.target.value)}
          disabled={submitting}
        />
      </Field>
    ),
  });

  const onResume = (item) => {
    if (item.draft?.blockReason) return;
    if (item.draft?.driveId) {
      setDriveLocation(item.draft.locationPreference || '');
      openDriveModal({
        title: `Apply to ${item.company}`,
        description: `Confirm application for ${item.title}. Choose a CV, then submit.`,
        metadata: { draft: item },
        initialCvId: item.draft.cvId || '',
      });
      return;
    }
    startApply(item.draft.jobId, item.title, { initialCvId: item.draft.cvId || '' });
  };

  const confirmDiscard = async () => {
    if (!discardTarget) return;
    setDiscardingId(discardTarget.id);
    const res = await discardApplicationDraft(discardTarget.id);
    setDiscardingId(null);
    setDiscardTarget(null);
    if (!res.ok) {
      addToast(res.error || 'Could not discard draft.', 'error');
      return;
    }
    addToast('Draft discarded.', 'success');
    await mutate();
  };

  const empty = emptyStateFor(tab, audience);
  const summary = [
    `${counts.active} active`,
    counts.needsAction ? `${counts.needsAction} need${counts.needsAction === 1 ? 's' : ''} your action` : null,
    counts.incomplete ? `${counts.incomplete} incomplete` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="animate-fadeIn flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-foreground m-0 flex items-center gap-3 text-2xl font-semibold tracking-tight">
            <ListChecks className="text-muted-foreground size-7 shrink-0" strokeWidth={1.5} aria-hidden />
            Job Tracker
          </h1>
          <p className="text-muted-foreground mt-1 mb-0 text-sm">
            {isLoading || error ? 'Everything you have applied for, in one place.' : summary || 'Everything you have applied for, in one place.'}
          </p>
        </div>
        <Button
          type="button"
          variant={needsAction ? 'default' : 'outline'}
          size="sm"
          className="w-fit shrink-0"
          aria-pressed={needsAction}
          onClick={() => {
            if (needsAction) {
              setNeedsAction(false);
              return;
            }
            setNeedsAction(true);
            setTab(tabForNeedsAction(items, tab, typeFilter === 'all' ? '' : typeFilter));
          }}
          disabled={!counts.needsAction && !needsAction}
        >
          <AlertCircle data-icon="inline-start" aria-hidden />
          Needs your action{counts.needsAction ? ` (${counts.needsAction})` : ''}
        </Button>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v)}>
        <TabsList className="h-auto w-fit max-w-full flex-wrap">
          {TRACKER_TABS.map(({ value, label }) => (
            <TabsTrigger key={value} value={value} className="text-xs sm:text-sm">
              {formatFilterBadgeLabelParen(label, tabTotals[value])}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {isLoading ? <PageLoading message="Loading your applications…" inline /> : null}

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not load your applications</AlertTitle>
          <AlertDescription>{error.message}</AlertDescription>
        </Alert>
      ) : null}

      {data?.offersUnavailable ? (
        <Alert>
          <AlertTitle>Offer details are unavailable right now</AlertTitle>
          <AlertDescription>
            Your applications are shown, but offer status is missing. Check{' '}
            <Link href="/dashboard/student/offers" className="text-primary font-semibold hover:underline">
              My Offers
            </Link>{' '}
            for any offer waiting on you.
          </AlertDescription>
        </Alert>
      ) : null}

      {!isLoading && !error && inTab.length > 0 ? (
        <Card className="gap-0 overflow-hidden py-0">
          <CardHeader className="border-border gap-3 border-b px-4 py-3">
            <div className="flex flex-col gap-1">
              <CardTitle className="text-base">{TRACKER_TABS.find((t) => t.value === tab)?.label}</CardTitle>
              <CardDescription>
                Showing {visible.length} of {inTab.length}
              </CardDescription>
            </div>
            <DataTableToolbar
              search={search}
              onSearchChange={setSearch}
              searchPlaceholder="Search company, role, type or status…"
              filter={typeFilter}
              onFilterChange={setTypeFilter}
              filterOptions={typeOptions}
              filterLabel="Type"
              sort={sort}
              onSortChange={setSort}
              sortOptions={SORT_OPTIONS}
              filteredCount={visible.length}
              totalCount={inTab.length}
              hasActiveFilters={hasActiveFilters}
              onClear={clearFilters}
            />
          </CardHeader>
          <CardContent className="p-0">
            {visible.length === 0 ? (
              <p className="text-muted-foreground m-0 h-24 content-center text-center text-sm">
                Nothing matches your search or filters.
              </p>
            ) : (
              <JobTrackerTable
                items={visible}
                view={tab}
                onResume={onResume}
                onDiscard={setDiscardTarget}
                discardingId={discardingId}
              />
            )}
          </CardContent>
        </Card>
      ) : null}

      {!isLoading && !error && inTab.length === 0 ? (
        <Card className="gap-0 py-10">
          <CardContent className="flex flex-col items-center px-6 text-center">
            <CardTitle className="mb-1 text-lg">{needsAction ? 'Nothing needs your action here' : empty.title}</CardTitle>
            <CardDescription className="max-w-md text-sm">
              {needsAction ? 'Turn off the Needs your action filter to see everything in this tab.' : empty.body}
            </CardDescription>
            {!needsAction && empty.cta ? (
              <div className="mt-6 flex justify-center">
                <Button variant="outline" size="sm" render={<Link href={empty.cta.href} />} nativeButton={false}>
                  {empty.cta.label}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {discardTarget ? (
        <ConfirmDialog
          open
          title="Discard this draft?"
          message={`Your saved draft for ${discardTarget.title} at ${discardTarget.company} will be deleted. You have not applied, so nothing is withdrawn. You can start a new application at any time.`}
          confirmLabel="Discard draft"
          confirmTone="danger"
          loading={discardingId === discardTarget.id}
          onConfirm={confirmDiscard}
          onCancel={() => setDiscardTarget(null)}
        />
      ) : null}

      {pickerModal}
      {driveModal}
    </div>
  );
}
