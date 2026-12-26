'use client';

import { useMemo, useState } from 'react';
import useSWR from 'swr';
import OpportunitySearchBox from '@/components/student/OpportunitySearchBox';
import { useSearchableOpportunityList } from '@/hooks/useSearchableOpportunityList';
import { BookOpen, Calendar, FolderGit2, IndianRupee, Paperclip, FileText, Image as ImageIcon, ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';
import { formatCurrency, formatDate, formatStatus } from '@/lib/utils';
import { useToast } from '@/components/ToastProvider';
import CompanyNameLink from '@/components/CompanyNameLink';
import StudentApplyResumeBanner from '@/components/StudentApplyResumeBanner';
import StudentBrowsePrerequisitePanel from '@/components/student/StudentBrowsePrerequisitePanel';
import PostingEligibilitySection from '@/components/student/PostingEligibilitySection';
import StudentApplyEligibilityControls from '@/components/student/StudentApplyEligibilityControls';
import PageLoading from '@/components/PageLoading';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  globalApplyBlockedReason,
  resolveApplyBlockReason,
} from '@/lib/getApplyBlockReason';
import { buildStudentApplyContext, programOpportunityFromRow } from '@/lib/studentApplyContext';
import { useProgramApplicationWithCv } from '@/components/student/StudentCvApply';
import StudentNotInterestedButton from '@/components/student/StudentNotInterestedButton';
import StudentNotInterestedUndoBar from '@/components/student/StudentNotInterestedUndoBar';
import StudentHiddenOpportunitiesToggle from '@/components/student/StudentHiddenOpportunitiesToggle';
import { useHiddenOpportunities } from '@/hooks/useHiddenOpportunities';

function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function attachmentIcon(contentType) {
  if (contentType?.startsWith('image/')) return <ImageIcon className="size-4 shrink-0 text-violet-500" aria-hidden />;
  return <FileText className="size-4 shrink-0 text-red-500" aria-hidden />;
}

function ProjectAttachmentsList({ projectId }) {
  const { data, isLoading, error } = useSWR(
    projectId ? `/api/student/projects/${projectId}/attachments` : null,
    fetcher,
    { revalidateOnFocus: false },
  );
  const attachments = Array.isArray(data?.attachments) ? data.attachments : [];

  if (isLoading) return <p className="text-muted-foreground text-xs">Loading attachments…</p>;
  if (error) return <p className="text-muted-foreground text-xs">Could not load attachments.</p>;
  if (!attachments.length) return <p className="text-muted-foreground text-xs">No attachments for this project.</p>;

  return (
    <ul className="flex flex-col gap-1.5">
      {attachments.map((a) => (
        <li key={a.id} className="bg-muted/40 flex items-center gap-2.5 rounded-lg border px-3 py-2">
          {attachmentIcon(a.content_type)}
          <div className="min-w-0 flex-1">
            <p className="text-foreground m-0 truncate text-sm font-medium">{a.original_filename}</p>
            <p className="text-muted-foreground m-0 text-xs">{formatFileSize(a.file_size_bytes)}</p>
          </div>
          <a
            href={`/api/s3/view?url=${encodeURIComponent(a.file_url)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:text-primary/80 shrink-0 text-xs font-medium"
            aria-label={`Open ${a.original_filename}`}
          >
            <ExternalLink className="size-4" />
          </a>
        </li>
      ))}
    </ul>
  );
}

async function fetcher(url) {
  const res = await fetch(url, { cache: 'no-store', credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function typeMeta(t) {
  if (t === 'hackathon') return { label: 'Hackathon', tone: 'amber' };
  if (t === 'short_project') return { label: 'Short project', tone: 'indigo' };
  return { label: t || 'Program', tone: 'gray' };
}

export default function StudentProjectsPage() {
  const { addToast } = useToast();
  const { data, error, isLoading, mutate } = useSWR('/api/student/program-opportunities?kind=project', fetcher, {
    revalidateOnFocus: true,
    dedupingInterval: 0,
  });

  const visibleItems = useMemo(() => data?.items ?? [], [data]);
  const hiddenItems = useMemo(() => data?.notInterestedItems ?? [], [data]);
  const hidden = useHiddenOpportunities({
    kind: 'project',
    visibleItems,
    hiddenItems,
    available: data?.notInterestedAvailable === true,
    mutate,
    addToast,
  });
  const items = hidden.activeItems;
  const totalCount = items.length;
  const placementLocked = data?.placementLocked === true;
  const applyBlockedReason = data?.applyBlockedReason || '';
  const currentStudent = useMemo(() => buildStudentApplyContext(data), [data]);
  const canApply = data?.canApply !== false;
  const globalBlockedReason = globalApplyBlockedReason(canApply, applyBlockedReason);
  // "Can apply now" in search means the same rules the Apply buttons use.
  const searchEligibility = useMemo(
    () => ({ currentStudent, applyOptions: {}, globalBlockedReason }),
    [currentStudent, globalBlockedReason],
  );
  const { search: oppSearch, displayItems } = useSearchableOpportunityList({
    page: 'project',
    items,
    eligibility: searchEligibility,
  });
  const canBrowseListings = data?.canBrowseListings !== false;
  const browseGateProps = {
    canBrowseListings,
    browseGateTitle: data?.browseGateTitle,
    browseGateMessage: data?.browseGateMessage,
    profileComplete: data?.profileComplete !== false,
    hasResume: data?.hasResume !== false,
    profileMissingLabels: data?.profileMissingLabels || [],
  };

  const { startApply, applyingId, pickerModal } = useProgramApplicationWithCv({ addToast, mutate });
  const [openAttachments, setOpenAttachments] = useState({});

  const toggleAttachments = (id) =>
    setOpenAttachments((prev) => ({ ...prev, [id]: !prev[id] }));

  const apply = async (jobId, title) => {
    const row = items.find((i) => i.id === jobId);
    const blockReason = row
      ? resolveApplyBlockReason(programOpportunityFromRow(row), currentStudent, { globalBlockedReason })
      : null;
    if (blockReason) return;
    startApply(jobId, title);
  };

  return (
    <div className="animate-fadeIn flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-foreground m-0 flex items-center gap-3 text-2xl font-semibold tracking-tight">
            <FolderGit2 className="text-muted-foreground size-7 shrink-0" strokeWidth={1.5} />
            Browse Projects
          </h1>
          <p className="text-muted-foreground mt-1 mb-0 text-sm">
            Short projects published for your campus. Apply when you meet the criteria — listings are real DB data only.
          </p>
        </div>
        {!isLoading && !error && canBrowseListings && totalCount > 0 ? (
          <StatusBadge tone="blue" className="px-3 py-1 text-sm">
            {totalCount} project{totalCount !== 1 ? 's' : ''} available
          </StatusBadge>
        ) : null}
      </div>

      {isLoading && <PageLoading message="Loading projects…" inline />}
      {error && (
        <Alert variant="destructive">
          <AlertTitle>Could not load projects</AlertTitle>
          <AlertDescription>
            {error.message}
            {/job_posting_visibility|program_applications|member_tenant_id|does not exist/i.test(error.message) ? (
              <>
                {' '}
                Run <code className="text-xs">006_job_visibility_program_applications.sql</code> (adds{' '}
                <code className="text-xs">member_tenant_id</code> + visibility tables) or{' '}
                <code className="text-xs">004_group_tenants_student_affiliation.sql</code>, then reload.
              </>
            ) : null}
          </AlertDescription>
        </Alert>
      )}

      {!isLoading && !error ? (
        <StudentBrowsePrerequisitePanel {...browseGateProps}>
          <div className="flex flex-col gap-4">
            <StudentApplyResumeBanner
              canApply={canApply}
              placementLocked={placementLocked}
              applyBlockedReason={applyBlockedReason}
            />

            {canBrowseListings ? (
              <>
                <StudentNotInterestedUndoBar pending={hidden.pending} busy={Boolean(hidden.busyId)} onUndo={hidden.undo} />
                <StudentHiddenOpportunitiesToggle
                  available={hidden.available}
                  showHidden={hidden.showHidden}
                  hiddenCount={hidden.hiddenCount}
                  onToggle={hidden.setShowHidden}
                />
              </>
            ) : null}

            {canBrowseListings && totalCount === 0 ? (
              <Card className="gap-0 py-10">
                <CardContent className="flex flex-col items-center px-6 text-center">
                  <div className="bg-primary/10 text-primary mb-4 flex size-16 items-center justify-center rounded-full">
                    <FolderGit2 className="size-7" />
                  </div>
                  <CardTitle className="mb-1 text-lg">
                    {hidden.showHidden ? 'No hidden opportunities' : 'No projects available'}
                  </CardTitle>
                  <CardDescription className="max-w-md text-sm">
                    {hidden.showHidden
                      ? 'No opportunities marked Not interested.'
                      : 'No published short projects for your campus yet. Employers post these from Projects and select your college. For hackathons, use Browse Hackathons in the Placements menu.'}
                  </CardDescription>
                </CardContent>
              </Card>
            ) : null}

            {canBrowseListings && totalCount > 0 ? (
        <div className="flex flex-col gap-3">
          <OpportunitySearchBox search={oppSearch} />
          {displayItems.map((row) => {
            const jobType = typeMeta(row.jobType);
            return (
              <Card key={row.id} size="sm" className="gap-3">
                <CardHeader className="gap-2 px-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{row.title}</CardTitle>
                    <StatusBadge tone={jobType.tone} showDot>
                      {jobType.label}
                    </StatusBadge>
                    {row.hasApplied ? (
                      <StatusBadge status={row.applicationStatus || 'applied'} showDot>
                        {row.outcomeLabel || formatStatus(row.applicationStatus) || 'Applied'}
                      </StatusBadge>
                    ) : (
                      <StatusBadge tone="gray" showDot>
                        Open
                      </StatusBadge>
                    )}
                  </div>
                  <CardDescription>
                    <CompanyNameLink name={row.companyName} website={row.website} />
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 px-4">
                  {row.description ? (
                    <p className="text-muted-foreground m-0 text-sm leading-relaxed whitespace-pre-wrap">
                      {row.description}
                    </p>
                  ) : null}
                  <div className="text-muted-foreground flex flex-wrap gap-4 text-sm">
                    {row.salaryMin != null || row.salaryMax != null ? (
                      <span className="inline-flex items-center gap-1">
                        <IndianRupee className="size-3.5" aria-hidden />
                        Comp / stipend: {formatCurrency(row.salaryMin || row.salaryMax)}
                        {row.salaryMax != null &&
                        row.salaryMin != null &&
                        Number(row.salaryMax) !== Number(row.salaryMin)
                          ? ` – ${formatCurrency(row.salaryMax)}`
                          : ''}
                      </span>
                    ) : null}
                    {row.minCgpa != null ? (
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="size-3.5" aria-hidden />
                        Min CGPA: {row.minCgpa}
                      </span>
                    ) : null}
                    {row.vacancies != null ? <span>Openings: {row.vacancies}</span> : null}
                    {row.applicationDeadline ? (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="size-3.5" aria-hidden />
                        Deadline: {formatDate(row.applicationDeadline)}
                      </span>
                    ) : null}
                  </div>
                  {row.skillsRequired?.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {row.skillsRequired.map((s) => (
                        <StatusBadge key={s} tone="gray">
                          {s}
                        </StatusBadge>
                      ))}
                    </div>
                  ) : null}
                  {/* Attachments toggle */}
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleAttachments(row.id)}
                      className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
                      aria-expanded={Boolean(openAttachments[row.id])}
                    >
                      <Paperclip className="size-3.5" aria-hidden />
                      Attachments
                      {openAttachments[row.id]
                        ? <ChevronUp className="size-3.5" aria-hidden />
                        : <ChevronDown className="size-3.5" aria-hidden />}
                    </button>
                    {openAttachments[row.id] ? (
                      <div className="mt-2">
                        <ProjectAttachmentsList projectId={row.id} />
                      </div>
                    ) : null}
                  </div>
                  {!row.hasApplied || row.canReapply ? (
                    <PostingEligibilitySection
                      opportunity={programOpportunityFromRow(row)}
                      student={currentStudent}
                      audience="student"
                    />
                  ) : null}
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                    <StudentNotInterestedButton
                      row={row}
                      hidden={hidden.showHidden}
                      available={hidden.available}
                      busy={hidden.busyId === row.id}
                      onHide={hidden.hide}
                      onRestore={hidden.restore}
                    />
                    {row.hasApplied && !row.canReapply ? (
                      <StatusBadge status={row.applicationStatus || 'applied'} showDot>
                        {row.outcomeLabel || formatStatus(row.applicationStatus) || 'Applied'}
                      </StatusBadge>
                    ) : hidden.showHidden ? null : (
                      <StudentApplyEligibilityControls
                        opportunity={programOpportunityFromRow(row)}
                        student={currentStudent}
                        applyLabel={row.canReapply ? 'Apply again' : 'Apply'}
                        globalBlockedReason={globalBlockedReason}
                        applying={applyingId === row.id}
                        onApply={() => apply(row.id, row.title)}
                      />
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
            ) : null}
          </div>
        </StudentBrowsePrerequisitePanel>
      ) : null}
      {pickerModal}
    </div>
  );
}
