'use client';

import { useId, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, CircleAlert, CircleMinus, FileWarning, Info, Lightbulb, ScanText, Sparkles } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { CV_REVIEW_AI_RESULT_LINE, CV_REVIEW_LOCAL_ONLY_LINE } from '@/lib/resumeReview/notice';
import { CV_REVIEW_UNREADABLE_MESSAGES, categoryStatusLine } from '@/lib/resumeReview/messages';

/**
 * Results of one CV review (requirements R7, R10, AC14.2–14.4; design §11, §15.6).
 * Plain text only: every value from the review is rendered as a React text node, never as HTML.
 * No score, no total, no percentage. Status is always text plus an icon.
 *
 * Collapsible findings use an AdminCN Button with `aria-expanded` / `aria-controls` (no accordion exists).
 */

export const CATEGORY_ORDER = Object.freeze([
  ['best_practices', 'Best practices'],
  ['spelling_grammar', 'Spelling and grammar'],
  ['missing_details', 'Missing information'],
]);

/** Above this many findings a category starts collapsed. */
const COLLAPSE_ABOVE = 3;

const STATUS_STYLE = {
  issues: { tone: 'amber', Icon: CircleAlert },
  none: { tone: 'green', Icon: CheckCircle2 },
  // A clean result with a caveat ("…by the checks that ran" / "…in the part we could read"): blue + check, so it
  // never looks like "Could not check" (grey + minus). Plain green is kept for a complete clean result.
  none_partial: { tone: 'blue', Icon: CheckCircle2 },
  none_limited: { tone: 'blue', Icon: CheckCircle2 },
  not_checked: { tone: 'gray', Icon: CircleMinus },
};

const SEVERITY_STYLE = {
  fix: { label: 'Fix', tone: 'red', Icon: CircleAlert },
  recommended: { label: 'Recommended', tone: 'amber', Icon: Lightbulb },
  optional: { label: 'Optional', tone: 'gray', Icon: Info },
};

/** AI statuses whose reason is worth repeating (the local-only line already covers "not run"). */
const SHOW_AI_REASON = new Set(['partial', 'budget', 'busy', 'rate_limited', 'timeout', 'unavailable', 'notice_outdated']);

export function formatReviewDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Status words (AC14.2): an AI-only check that can still be added says "Not checked yet". */
function statusWords(category, { aiCanEnhance }) {
  if (category?.status === 'not_checked' && aiCanEnhance) return 'Not checked yet';
  return categoryStatusLine(category || {});
}

function Finding({ finding }) {
  const sev = SEVERITY_STYLE[finding.severity] || SEVERITY_STYLE.optional;
  return (
    <li className="border-border flex flex-col gap-1.5 border-t pt-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={sev.tone} className="min-w-fit">
          <sev.Icon aria-hidden="true" />
          {sev.label}
        </StatusBadge>
        {finding.source === 'ai' ? (
          <StatusBadge tone="indigo" className="min-w-fit">
            <Sparkles aria-hidden="true" />
            AI-assisted
          </StatusBadge>
        ) : (
          <StatusBadge tone="blue" className="min-w-fit">
            <ScanText aria-hidden="true" />
            PlacementHub check
          </StatusBadge>
        )}
        {finding.section ? <span className="text-muted-foreground text-xs">{finding.section}</span> : null}
      </div>
      {finding.quote ? (
        <blockquote className="bg-muted text-foreground m-0 rounded-md px-3 py-2 text-sm break-words">{finding.quote}</blockquote>
      ) : null}
      <p className="text-foreground m-0 text-sm">{finding.issue}</p>
      <p className="text-muted-foreground m-0 text-sm">
        <span className="text-foreground font-medium">What you can do: </span>
        {finding.suggestion}
      </p>
      {finding.replacement ? (
        <p className="text-muted-foreground m-0 text-sm">
          <span className="text-foreground font-medium">Suggested: </span>
          {finding.replacement}
        </p>
      ) : null}
    </li>
  );
}

function CategorySection({ id, title, category, aiCanEnhance }) {
  const style = STATUS_STYLE[category?.status] || STATUS_STYLE.not_checked;
  const findings = Array.isArray(category?.findings) ? category.findings : [];
  const [open, setOpen] = useState(findings.length > 0 && findings.length <= COLLAPSE_ABOVE);
  const regionId = `${useId()}-${id}`;
  const headingId = `cv-review-${id}`;
  return (
    <section className="border-border flex flex-col gap-2 rounded-lg border px-3 py-3 sm:px-4" aria-labelledby={headingId} data-testid={`cv-review-category-${id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-foreground m-0 text-base font-semibold">
          {title}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={style.tone} className="min-w-fit">
            <style.Icon aria-hidden="true" />
            {statusWords(category, { aiCanEnhance })}
          </StatusBadge>
          {findings.length ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={open}
              aria-controls={regionId}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <ChevronUp data-icon="inline-start" aria-hidden="true" /> : <ChevronDown data-icon="inline-start" aria-hidden="true" />}
              {open ? 'Hide' : 'Show'}
              <span className="sr-only"> {title} findings</span>
            </Button>
          ) : null}
        </div>
      </div>
      {category?.note ? <p className="text-muted-foreground m-0 text-sm">{category.note}</p> : null}
      {findings.length ? (
        <div id={regionId} role="region" aria-labelledby={headingId} hidden={!open}>
          <ul className="m-0 flex list-none flex-col gap-3 p-0 pt-1">
            {findings.map((f) => (
              <Finding key={f.id} finding={f} />
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export default function CvReviewResults({ review, aiCanEnhance = false }) {
  if (!review) return null;
  const readable = review.extraction?.readable !== false;
  const localAt = review.localReviewedAt || review.reviewedAt;

  return (
    <div className="flex flex-col gap-3" data-testid="cv-review-results">
      {/* The dialog header already shows the CV label and upload date (AC14.1). */}
      <div className="text-muted-foreground flex flex-col gap-0.5 text-xs" data-testid="cv-review-dates">
        <span>
          {review.stored ? 'Saved review · ' : ''}Reviewed {formatReviewDate(localAt)}
        </span>
        {review.aiPreviouslyGenerated && review.aiReviewedAt ? (
          <span>AI-assisted findings from {formatReviewDate(review.aiReviewedAt)} (previously generated)</span>
        ) : null}
      </div>

      {!readable ? (
        <Alert>
          <FileWarning aria-hidden="true" />
          <AlertTitle>We couldn&apos;t review this file</AlertTitle>
          <AlertDescription>
            {CV_REVIEW_UNREADABLE_MESSAGES[review.extraction?.reason] || CV_REVIEW_UNREADABLE_MESSAGES.extract_failed}
          </AlertDescription>
        </Alert>
      ) : (
        <>
          {review.localOnly ? (
            <Alert>
              <ScanText aria-hidden="true" />
              <AlertTitle>{CV_REVIEW_LOCAL_ONLY_LINE}</AlertTitle>
              {review.ai?.message && SHOW_AI_REASON.has(review.ai.status) ? (
                <AlertDescription>{review.ai.message}</AlertDescription>
              ) : null}
            </Alert>
          ) : null}
          {review.extraction?.partial && review.extraction?.partialMessage ? (
            <Alert>
              <Info aria-hidden="true" />
              <AlertTitle>Only part of this CV was read</AlertTitle>
              <AlertDescription>{review.extraction.partialMessage}</AlertDescription>
            </Alert>
          ) : null}

          <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs" data-testid="cv-review-severity-key">
            <span>Severity:</span>
            {Object.values(SEVERITY_STYLE).map((s) => (
              <StatusBadge key={s.label} tone={s.tone} className="min-w-fit">
                <s.Icon aria-hidden="true" />
                {s.label}
              </StatusBadge>
            ))}
          </div>

          {CATEGORY_ORDER.map(([id, title]) => (
            <CategorySection key={id} id={id} title={title} category={review.categories?.[id]} aiCanEnhance={aiCanEnhance} />
          ))}
          {!review.localOnly ? <p className="text-muted-foreground m-0 text-xs">{CV_REVIEW_AI_RESULT_LINE}</p> : null}
        </>
      )}
    </div>
  );
}
