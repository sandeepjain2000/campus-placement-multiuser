'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, CircleAlert, Loader2, RotateCcw, ShieldCheck, Sparkles } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import CvReviewResults from '@/components/student/cvReview/CvReviewResults';
import ReplaceCvButton from '@/components/student/ReplaceCvButton';
import { getStoredCvReview, postStudentCvReview } from '@/lib/studentCvApiPaths';
import { formatDate } from '@/lib/utils';
import {
  CV_REVIEW_ACTIONS,
  CV_REVIEW_CONSENT_DETAILS,
  CV_REVIEW_CONSENT_DETAILS_TITLE,
  CV_REVIEW_CONSENT_PARAGRAPHS,
  CV_REVIEW_CONSENT_TITLE,
  CV_REVIEW_ENHANCE_TEXT,
  CV_REVIEW_ENHANCE_TITLE,
  CV_REVIEW_NEXT_STEP,
  CV_REVIEW_NOTICE_LOCAL,
  CV_REVIEW_NOTICE_STORAGE,
  CV_REVIEW_STANDARD_DETAILS,
  CV_REVIEW_STANDARD_DETAILS_TITLE,
  cvReviewDialogTitle,
} from '@/lib/resumeReview/notice';
import { CV_REVIEW_REFUSAL_MESSAGES, retryAfterText } from '@/lib/resumeReview/messages';

/**
 * Review dialog for one CV, local first (requirements R14, R15; design §15.6, §15.11).
 *
 * Opening runs PlacementHub's own checks at once (nothing leaves PlacementHub, so no consent is needed),
 * or shows the review kept in page memory or the stored review. "Enhance review with AI" is offered only
 * when new AI requests are allowed; it always shows the consent panel first, and Cancel sends nothing.
 *
 * Props:
 *  - cv: { id, label, createdAt, lastReviewedAt? }
 *  - config: { enabled, aiAvailable, noticeVersion } — revalidated by the page when the dialog opens
 *  - initialReview: review from page memory (already checked against expiry and approved versions)
 *  - onReview(review): keep the latest result in page memory
 *  - onReplaced({ item, unchanged, replacedId }): "Upload revised CV" replaced this CV's file (same component and
 *    endpoint as the card's "Replace CV"); the page closes the dialog and invites a fresh review
 */

/** Collapsed-by-default details (same toggle pattern as the findings lists): full disclosures stay one click away. */
function ExpandableDetails({ title, items, testId, className = '' }) {
  const [open, setOpen] = useState(false);
  const regionId = `${useId()}-details`;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`} data-testid={testId}>
      <Button type="button" variant="ghost" size="sm" className="w-fit px-1.5" aria-expanded={open} aria-controls={regionId} onClick={() => setOpen((v) => !v)}>
        {open ? <ChevronUp data-icon="inline-start" aria-hidden="true" /> : <ChevronDown data-icon="inline-start" aria-hidden="true" />}
        {title}
      </Button>
      {/* `hidden` sits on a wrapper without a display class: a `flex` class on the same element would override it. */}
      <div id={regionId} hidden={!open}>
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
          {items.map((t) => (
            <li key={t.slice(0, 40)}>{t}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function refusalText(json) {
  const reason = json?.reason || 'unavailable';
  const base = CV_REVIEW_REFUSAL_MESSAGES[reason] || CV_REVIEW_REFUSAL_MESSAGES.unavailable;
  if (reason === 'rate_limited' || reason === 'ai_rate_limited') {
    return `${base.replace(/ Try again later\.$/, '')} ${retryAfterText(json?.retryAfterSec)}`;
  }
  return base;
}

export default function CvReviewDialog({ cv, open, config, initialReview = null, onReview, onClose, onReplaced }) {
  const enabled = Boolean(config?.enabled);
  const aiAvailable = enabled && Boolean(config?.aiAvailable);
  // loading | results | consent | enhancing | error | unavailable
  const [phase, setPhase] = useState(enabled ? (initialReview ? 'results' : 'loading') : 'unavailable');
  const [review, setReview] = useState(initialReview);
  const [error, setError] = useState(null);
  const [stageError, setStageError] = useState(null);
  const abortRef = useRef(null);
  const enhanceRef = useRef(null);

  // The page mounts this dialog fresh for each CV (keyed by id). On unmount, stop waiting for a running
  // request; its result is never shown.
  useEffect(() => () => abortRef.current?.abort(), []);

  const accept = useCallback(
    (next) => {
      setReview(next);
      setPhase('results');
      onReview?.(next);
    },
    [onReview],
  );

  const runLocal = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('loading');
    setError(null);
    setStageError(null);
    try {
      const res = await postStudentCvReview(cv.id, { stage: 'local' }, { signal: controller.signal });
      const json = await res.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (res.ok && json?.ok && json.review) {
        accept(json.review);
        return;
      }
      setError(refusalText(json));
      setPhase('error');
    } catch (e) {
      if (e?.name === 'AbortError') return;
      setError(CV_REVIEW_REFUSAL_MESSAGES.unavailable);
      setPhase('error');
    }
  }, [accept, cv.id]);

  // On open: page memory → stored review (only if the list says one exists) → local checks.
  // The cleanup aborts whatever is running, so a remount (React Strict Mode in development) starts cleanly.
  useEffect(() => {
    if (!enabled || initialReview) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    abortRef.current = controller;
    (async () => {
      if (cv.lastReviewedAt) {
        try {
          const res = await getStoredCvReview(cv.id, { signal: controller.signal });
          const json = await res.json().catch(() => ({}));
          if (cancelled) return;
          if (res.ok && json?.ok && json.review) {
            accept(json.review);
            return;
          }
          if (!res.ok) {
            setError(refusalText(json));
            setPhase('error');
            return;
          }
        } catch (e) {
          if (cancelled || e?.name === 'AbortError') return;
          // fall through to a fresh local review
        }
      }
      if (!cancelled) await runLocal();
    })();
    return () => {
      cancelled = true;
      controller.abort();
      abortRef.current?.abort();
    };
  }, [accept, cv.id, cv.lastReviewedAt, enabled, initialReview, runLocal]);

  const runAi = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('enhancing');
    setStageError(null);
    try {
      const res = await postStudentCvReview(cv.id, { stage: 'ai', noticeVersion: config?.noticeVersion || null }, { signal: controller.signal });
      const json = await res.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (res.ok && json?.ok && json.review) {
        accept(json.review);
        return;
      }
      // The PlacementHub review stays on screen; only the AI step is refused.
      setStageError(refusalText(json));
      setPhase('results');
    } catch (e) {
      if (e?.name === 'AbortError') return;
      setStageError(CV_REVIEW_REFUSAL_MESSAGES.unavailable);
      setPhase('results');
    }
  };

  const close = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    onClose();
  };

  const cancelConsent = () => {
    setPhase('results');
    // Return focus to the action that opened the panel.
    setTimeout(() => enhanceRef.current?.focus(), 0);
  };

  const canEnhance = aiAvailable && review && review.localOnly && review.extraction?.readable !== false;
  const busy = phase === 'loading' || phase === 'enhancing';

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? close() : null)}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-4 sm:max-w-2xl">
        <DialogHeader>
          {/* Room for the close button so a long label wraps instead of running under it. */}
          <DialogTitle className="pr-10 break-words">{cvReviewDialogTitle(cv?.label)}</DialogTitle>
          <DialogDescription>
            {cv?.createdAt ? `Uploaded ${formatDate(cv.createdAt)}` : 'Check this CV for missing information, structure, spelling and grammar.'}
          </DialogDescription>
        </DialogHeader>

        <div className="-mx-1 flex min-h-0 flex-col gap-3 overflow-y-auto px-1" aria-live="polite" aria-busy={busy}>
          {phase === 'unavailable' ? (
            <Alert>
              <CircleAlert aria-hidden="true" />
              <AlertTitle>{CV_REVIEW_REFUSAL_MESSAGES.disabled}</AlertTitle>
            </Alert>
          ) : null}

          {phase === 'loading' ? (
            <p className="text-muted-foreground m-0 flex items-center gap-2 text-sm" role="status">
              <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
              Checking your CV…
            </p>
          ) : null}

          {phase === 'error' ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>The review couldn&apos;t be completed</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {phase === 'consent' ? (
            <section className="flex flex-col gap-3 text-sm" aria-labelledby="cv-review-consent-title" data-testid="cv-review-consent">
              <h3 id="cv-review-consent-title" className="text-foreground m-0 flex items-center gap-2 text-base font-semibold">
                <ShieldCheck className="size-4" aria-hidden="true" />
                {CV_REVIEW_CONSENT_TITLE}
              </h3>
              {CV_REVIEW_CONSENT_PARAGRAPHS.map((p) => (
                <p key={p.slice(0, 40)} className="text-foreground m-0">
                  {p}
                </p>
              ))}
              <ExpandableDetails
                title={CV_REVIEW_CONSENT_DETAILS_TITLE}
                items={CV_REVIEW_CONSENT_DETAILS}
                testId="cv-review-consent-details"
                className="text-muted-foreground"
              />
            </section>
          ) : null}

          {(phase === 'results' || phase === 'enhancing') && review ? (
            <>
              {stageError ? (
                <Alert variant="destructive">
                  <CircleAlert aria-hidden="true" />
                  <AlertTitle>AI-enhanced review wasn&apos;t added</AlertTitle>
                  <AlertDescription>{stageError}</AlertDescription>
                </Alert>
              ) : null}

              <CvReviewResults review={review} aiCanEnhance={Boolean(canEnhance)} />

              {canEnhance ? (
                <section className="bg-muted/50 flex flex-col gap-2 rounded-lg px-3 py-3 sm:px-4" aria-labelledby="cv-review-enhance-title" data-testid="cv-review-enhance">
                  <h3 id="cv-review-enhance-title" className="text-foreground m-0 flex items-center gap-2 text-base font-semibold">
                    <Sparkles className="size-4" aria-hidden="true" />
                    {CV_REVIEW_ENHANCE_TITLE}
                  </h3>
                  <p className="text-muted-foreground m-0 text-sm">{CV_REVIEW_ENHANCE_TEXT}</p>
                  {phase === 'enhancing' ? (
                    <p className="text-muted-foreground m-0 flex items-center gap-2 text-sm" role="status">
                      <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                      Adding AI-assisted checks…
                    </p>
                  ) : (
                    <Button ref={enhanceRef} type="button" className="w-fit" onClick={() => setPhase('consent')}>
                      {CV_REVIEW_ACTIONS.enhance}
                    </Button>
                  )}
                </section>
              ) : null}

              <section className="border-border flex flex-col gap-2 border-t pt-3" aria-labelledby="cv-review-next-title" data-testid="cv-review-next-step">
                <h3 id="cv-review-next-title" className="text-foreground m-0 text-base font-semibold">
                  Next step
                </h3>
                <p className="text-foreground m-0 text-sm">{CV_REVIEW_NEXT_STEP}</p>
                <div className="flex flex-wrap gap-2">
                  <ReplaceCvButton cv={cv} label={CV_REVIEW_ACTIONS.uploadRevised} icon="upload" disabled={busy} onReplaced={onReplaced} />
                  <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={runLocal}>
                    <RotateCcw data-icon="inline-start" aria-hidden="true" />
                    {CV_REVIEW_ACTIONS.runAgain}
                  </Button>
                </div>
              </section>

              <div className="text-muted-foreground flex flex-col gap-2 text-xs" data-testid="cv-review-storage-notice">
                <p className="m-0">{CV_REVIEW_NOTICE_LOCAL}</p>
                <p className="m-0">{CV_REVIEW_NOTICE_STORAGE}</p>
                <ExpandableDetails title={CV_REVIEW_STANDARD_DETAILS_TITLE} items={CV_REVIEW_STANDARD_DETAILS} testId="cv-review-storage-details" />
              </div>
            </>
          ) : null}
        </div>

        <DialogFooter className="flex-wrap gap-2">
          {phase === 'consent' ? (
            <>
              <Button type="button" variant="outline" onClick={cancelConsent}>
                {CV_REVIEW_ACTIONS.cancel}
              </Button>
              <Button type="button" onClick={runAi}>
                {CV_REVIEW_ACTIONS.agree}
              </Button>
            </>
          ) : (
            <Button type="button" variant="outline" onClick={close}>
              {busy ? CV_REVIEW_ACTIONS.cancel : CV_REVIEW_ACTIONS.close}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
