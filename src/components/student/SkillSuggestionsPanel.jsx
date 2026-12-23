'use client';

import { useId, useState } from 'react';
import { CircleCheck, Info, Lightbulb, Loader2, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  SKILL_SUGGEST_ACTIONS,
  SKILL_SUGGEST_GROUPS as G,
  SKILL_SUGGEST_MESSAGES,
  SKILL_SUGGEST_PROGRESS,
  SKILL_SUGGEST_SELECT_NOTE,
} from '@/lib/skillSuggest/notice';

/** Same skill regardless of case, spacing or hyphens ("node js" / "Node-JS"). */
export const skillMatchKey = (s) => String(s || '').toLowerCase().replace(/[\s_-]+/g, ' ').trim();

/** Placeholder chip widths (rem) so the loading state looks like a row of skills. */
const LOADING_CHIPS = { keywords: [5, 6.5, 4.5, 7, 5.5], ai: [5, 6.5, 4.5, 7, 5.5, 6] };

/**
 * Shown where the suggestions will appear while a request runs: says what is happening (extraction vs AI) and
 * keeps the space so the layout does not jump. Announced politely to screen readers.
 * @param {{ mode: 'keywords' | 'ai' }} props
 */
export function SkillSuggestionsLoading({ mode }) {
  const p = SKILL_SUGGEST_PROGRESS[mode === 'ai' ? 'ai' : 'keywords'];
  const chips = LOADING_CHIPS[mode === 'ai' ? 'ai' : 'keywords'];
  return (
    <section
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="bg-muted/30 border-border mt-4 flex flex-col gap-3 rounded-lg border p-4"
      data-testid="skill-suggestions-loading"
      data-mode={mode}
    >
      <div className="flex items-start gap-2">
        <Loader2 className="text-primary mt-0.5 size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="m-0 text-sm font-semibold">{p.title}</p>
          <p className="text-muted-foreground m-0 text-sm">{p.detail}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2" aria-hidden="true">
        {chips.map((w, i) => (
          <Skeleton key={i} className="h-8 motion-reduce:animate-none" style={{ width: `${w}rem` }} />
        ))}
      </div>
    </section>
  );
}

/**
 * Inline skill suggestions under the skills box (Skills section, edit mode).
 *  - "Found in your CV": click a skill (or "Add all") to add it.
 *  - "AI-recommended skills": click a skill to add it, one at a time (no "Add all"); each shows why and whether
 *    the student may already have it or it is worth learning. Not presented as confirmed skills.
 * Adding never hides the rest; skills already in the box are not shown. Nothing is saved here: the page adds the
 * skill to the box and the student saves the section. The result stays for the editing session (no new request).
 *
 * @param {{ result: { suggestions?: string[], recommendations?: { name: string, kind: string, reason: string }[],
 *                     source?: string, message?: string, notes?: string[] },
 *           currentSkills: string[], onAdd: (names: string[]) => void, onDismiss: () => void }} props
 */
export default function SkillSuggestionsPanel({ result, currentSkills, onAdd, onDismiss }) {
  const uid = useId();
  const [announce, setAnnounce] = useState('');
  const have = new Set((currentSkills || []).map(skillMatchKey));
  const allFound = Array.isArray(result?.suggestions) ? result.suggestions : [];
  const allRecommended = Array.isArray(result?.recommendations) ? result.recommendations : [];
  const found = allFound.filter((s) => !have.has(skillMatchKey(s)));
  const recommended = allRecommended.filter((r) => !have.has(skillMatchKey(r.name)));
  const fromProfile = result?.source === 'profile';
  const otherNotes = (result?.notes || []).filter((n) => n && n !== SKILL_SUGGEST_MESSAGES.review_before_saving);

  const add = (names) => {
    if (!names.length) return;
    onAdd(names);
    setAnnounce(names.length === 1 ? `Added ${names[0]}.` : `Added ${names.length} skills.`);
  };

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className="bg-muted/30 border-border mt-4 flex flex-col gap-4 rounded-lg border p-4"
      data-testid="skill-suggestions-panel"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={`${uid}-title`} className="m-0 text-base font-semibold">Skill suggestions</h3>
          {result?.message ? <p className="text-muted-foreground m-0 text-sm" data-testid="skill-suggestions-message">{result.message}</p> : null}
        </div>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={G.dismiss} onClick={onDismiss} data-testid="skill-suggestions-dismiss">
          <X aria-hidden="true" />
        </Button>
      </div>

      <p className="text-muted-foreground m-0 flex items-start gap-2 text-sm" data-testid="skill-suggestions-note">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>{SKILL_SUGGEST_SELECT_NOTE}</span>
      </p>

      <div role="group" aria-labelledby={`${uid}-found`} className="flex flex-col gap-2" data-testid="skill-suggestions-found">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 id={`${uid}-found`} className="m-0 text-sm font-semibold">{fromProfile ? G.foundProfile : G.found}</h4>
          {found.length > 1 ? (
            <Button type="button" variant="outline" size="sm" onClick={() => add(found)} data-testid="skill-suggestions-add-all">
              <Plus data-icon="inline-start" aria-hidden="true" />
              {`${SKILL_SUGGEST_ACTIONS.addAll} (${found.length})`}
            </Button>
          ) : null}
        </div>
        {found.length ? (
          <>
            <p className="text-muted-foreground m-0 text-sm">{fromProfile ? G.foundProfileHint : G.foundHint}</p>
            <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
              {found.map((name) => (
                <li key={name}>
                  <Button type="button" variant="outline" size="sm" aria-label={`${SKILL_SUGGEST_ACTIONS.add} ${name}`} onClick={() => add([name])}>
                    <Plus data-icon="inline-start" aria-hidden="true" />
                    {name}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-muted-foreground m-0 text-sm">{allFound.length ? G.foundAllAdded : G.none}</p>
        )}
      </div>

      {allRecommended.length ? (
        <div role="group" aria-labelledby={`${uid}-rec`} className="border-border flex flex-col gap-2 border-t pt-4" data-testid="skill-suggestions-recommended">
          <h4 id={`${uid}-rec`} className="m-0 text-sm font-semibold">{G.recommended}</h4>
          {recommended.length ? (
            <>
              <p className="text-muted-foreground m-0 text-sm">{G.recommendedHint}</p>
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {recommended.map((r) => {
                  const mayHave = r.kind === 'may_have';
                  const Icon = mayHave ? CircleCheck : Lightbulb;
                  return (
                    <li key={r.name} className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`${SKILL_SUGGEST_ACTIONS.add} ${r.name}`}
                          aria-describedby={`${uid}-${skillMatchKey(r.name).replace(/\W+/g, '-')}`}
                          onClick={() => add([r.name])}
                        >
                          <Plus data-icon="inline-start" aria-hidden="true" />
                          {r.name}
                        </Button>
                        <StatusBadge tone={mayHave ? 'blue' : 'amber'} className="gap-1">
                          <Icon aria-hidden="true" className="size-3" />
                          {mayHave ? G.mayHave : G.toLearn}
                        </StatusBadge>
                      </div>
                      <p id={`${uid}-${skillMatchKey(r.name).replace(/\W+/g, '-')}`} className="text-muted-foreground m-0 text-sm">
                        {r.reason}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="text-muted-foreground m-0 text-sm">{G.recommendedAllAdded}</p>
          )}
        </div>
      ) : null}

      {otherNotes.length ? (
        <ul className="text-muted-foreground m-0 flex list-disc flex-col gap-1 pl-5 text-sm" data-testid="skill-suggestions-notes">
          {otherNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}

      <p className="sr-only" aria-live="polite" data-testid="skill-suggestions-live">{announce}</p>
    </section>
  );
}
