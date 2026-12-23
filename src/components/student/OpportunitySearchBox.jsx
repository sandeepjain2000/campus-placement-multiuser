'use client';

import { useEffect, useId, useRef } from 'react';
import { ArrowRight, Loader2, Search, X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { cn } from '@/lib/utils';
import { AI_SEARCH_NOTICE_TITLE } from '@/lib/aiSearch/notice';
import { CONSTRAINT_LABELS } from '@/lib/aiSearch/scorer';

const DEFAULT_LABEL = 'Search or describe what you want';

/**
 * Per-page placeholder; each ends with an ellipsis. Internships, Alumni Jobs and Drives keep their
 * long-standing wording at the start so existing QA locators (placeholder text) keep working; the hint
 * after it says natural language is welcome.
 */
const PLACEHOLDERS = {
  internship: 'Search company, role, or status, or describe what you want…',
  job: 'Search company, role, or status, or describe what you want…',
  drives: 'Search company or role, or describe what you want…',
  project: 'Search or describe, e.g. “dashboard project in Python”…',
  hackathon: 'Search or describe, e.g. “AI hackathon I can apply to”…',
};

/**
 * The single search control for a browse page: ONE field that takes keywords or a sentence, with no
 * mode switch and no separate AI button. The inline arrow is the same field's submit control.
 *
 * Pass the object returned by `useOpportunitySearch`. The page keeps the results and renders them.
 *
 * @param {{ search: ReturnType<typeof import('@/hooks/useOpportunitySearch').useOpportunitySearch>, label?: string, placeholder?: string, id?: string, className?: string }} props
 */
export default function OpportunitySearchBox({ search, label = DEFAULT_LABEL, placeholder, id, className }) {
  const autoId = useId();
  const inputId = id || `opportunity-search-${autoId}`;
  const inputRef = useRef(null);
  const continueRef = useRef(null);
  const wasNoticeOpen = useRef(false);

  // Move focus into the notice when it opens, and back to the field when it closes.
  useEffect(() => {
    if (search.notice.needed) {
      continueRef.current?.focus();
    } else if (wasNoticeOpen.current) {
      inputRef.current?.focus();
    }
    wasNoticeOpen.current = search.notice.needed;
  }, [search.notice.needed]);

  const { chips, refinements, excludedForMissingData, includeMissing, loading, ai } = search;
  const appliedChips = chips.filter((c) => c.kind === 'applied');
  const notAppliedChips = chips.filter((c) => c.kind === 'not_applied');
  const showEmpty = search.active && search.total === 0 && !loading && !search.globalBlockedReason;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          search.submit();
        }}
      >
        <Field>
          <FieldLabel htmlFor={inputId} className="sr-only">
            {label}
          </FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              ref={inputRef}
              id={inputId}
              name="opportunity-search"
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              placeholder={placeholder || PLACEHOLDERS[search.page] || `${DEFAULT_LABEL}…`}
              value={search.query}
              onChange={(e) => search.setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && loading) {
                  e.preventDefault();
                  search.cancel();
                }
              }}
            />
            <InputGroupAddon align="inline-end">
              {loading ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
              {search.query ? (
                <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={search.clear}>
                  <X aria-hidden />
                </InputGroupButton>
              ) : null}
              <InputGroupButton type="submit" size="icon-xs" aria-label="Search">
                <ArrowRight aria-hidden />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </Field>
      </form>

      {/* Announced politely to assistive technology: result counts, progress and fallbacks. */}
      <p role="status" aria-live="polite" className="sr-only">
        {search.announcement}
      </p>

      {search.notice.needed ? (
        <Alert role="group" aria-labelledby={`${inputId}-notice-title`}>
          <AlertTitle id={`${inputId}-notice-title`}>{AI_SEARCH_NOTICE_TITLE}</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <span>{search.notice.text}</span>
            <span className="flex flex-wrap gap-2">
              <Button ref={continueRef} type="button" size="sm" onClick={search.notice.accept}>
                Continue
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={search.notice.decline}>
                Search without AI
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}

      {loading ? (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <span>{ai.message}</span>
          <Button type="button" variant="link" size="xs" onClick={search.cancel}>
            Cancel
          </Button>
        </p>
      ) : ai.message ? (
        <Alert role="status">
          <AlertDescription>{ai.message}</AlertDescription>
        </Alert>
      ) : null}

      {search.globalBlockedReason ? (
        <Alert role="status">
          <AlertTitle>Eligibility filter</AlertTitle>
          <AlertDescription>{search.globalBlockedReason}</AlertDescription>
        </Alert>
      ) : null}

      {appliedChips.length || includeMissing.length ? (
        <ul aria-label="Search criteria" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {appliedChips.map((chip) => (
            <li key={chip.id}>
              <Button type="button" variant="outline" size="xs" className="max-w-full" aria-label={`Remove filter: ${chip.label}`} onClick={() => search.removeChip(chip)}>
                <span className="truncate">{chip.label}</span>
                <X data-icon="inline-end" aria-hidden />
              </Button>
            </li>
          ))}
          {includeMissing.map((constraint) => (
            <li key={`include-${constraint}`}>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                aria-label={`Stop including postings with no ${CONSTRAINT_LABELS[constraint] || constraint}`}
                onClick={() => search.toggleIncludeMissing(constraint)}
              >
                Including postings with no {CONSTRAINT_LABELS[constraint] || constraint}
                <X data-icon="inline-end" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {notAppliedChips.length ? (
        <ul aria-label="Not applied" className="text-muted-foreground m-0 flex list-none flex-col gap-0.5 p-0 text-sm">
          {notAppliedChips.map((chip) => (
            <li key={chip.id}>
              <span className="text-foreground font-medium">{chip.label}.</span> {chip.reason}
            </li>
          ))}
        </ul>
      ) : null}

      {excludedForMissingData.map((entry) => (
        <p key={entry.constraint} className="text-muted-foreground flex flex-wrap items-center gap-x-1 text-sm">
          <span>
            {entry.count} {entry.count === 1 ? 'posting does not' : 'postings do not'} list {entry.label}.
          </span>
          <Button type="button" variant="link" size="xs" onClick={() => search.toggleIncludeMissing(entry.constraint)}>
            Include {entry.count === 1 ? 'it' : 'them'}
          </Button>
        </p>
      ))}

      {refinements.length ? (
        <div role="group" aria-label="Narrow down results" className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground text-sm">Narrow down:</span>
          {refinements.map((chip) => (
            <Button key={chip.id} type="button" variant="outline" size="xs" onClick={() => search.applyRefinement(chip)}>
              {chip.label} ({chip.count})
            </Button>
          ))}
        </div>
      ) : null}

      {showEmpty ? (
        <p className="text-muted-foreground text-sm">
          No matches. {appliedChips.length ? 'Remove a filter above or clear the search.' : 'Try fewer or different words, or clear the search.'}
        </p>
      ) : null}

      <details className="text-sm [&_summary]:focus-visible:ring-ring/50 [&_summary]:rounded-md [&_summary]:outline-none [&_summary]:focus-visible:ring-3">
        <summary className="text-muted-foreground hover:text-foreground w-fit cursor-pointer font-medium">How AI search works</summary>
        <ul className="text-muted-foreground mt-2 flex list-disc flex-col gap-1.5 pl-5">
          <li>Short searches and filters such as “under 20k” or “closing this month” run in your browser. They are not sent anywhere.</li>
          <li>
            For a longer description, press Enter. PlacementHub then sends only the text you typed to DeepSeek, an external AI provider, which turns it into search
            criteria. Your profile and résumé are never sent.
          </li>
          <li>The AI does not choose, invent or score postings. It only suggests criteria. Postings are ranked by fixed rules, and the criteria above show what was used.</li>
          <li>It does not check your eligibility or recommend jobs. Eligibility is applied only when you ask, for example “that I can apply to”.</li>
          <li>If AI search is unavailable, you still get keyword results.</li>
          <li>Results depend on how fully employers describe a posting. A posting with little detail can only be matched on what it lists.</li>
        </ul>
      </details>
    </div>
  );
}
