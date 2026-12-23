'use client';

import { Loader2, ShieldCheck } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  SKILL_SUGGEST_ACTIONS,
  SKILL_SUGGEST_AI_INTRO,
  SKILL_SUGGEST_AI_UNAVAILABLE_TEXT,
  SKILL_SUGGEST_DIALOG_TITLE,
  SKILL_SUGGEST_NOTICE_TEXT,
  SKILL_SUGGEST_PROGRESS,
} from '@/lib/skillSuggest/notice';

/**
 * AI consent dialog (PH-SEC-02), shown every time before "Get AI skill suggestions" sends anything.
 * Extraction ("Extract skills from CV") runs without this dialog: nothing leaves PlacementHub.
 * The notice text is the owner-approved, versioned text; it is shown unchanged.
 *
 * Props:
 *  - open, onOpenChange
 *  - aiAvailable: boolean | null   (null while checking; the AI button stays disabled)
 *  - onChoose(mode: 'ai' | 'keywords')   ('keywords' only offered when AI is unavailable)
 */
export default function SuggestSkillsDialog({ open, onOpenChange, aiAvailable, onChoose }) {
  const aiReady = aiAvailable === true;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex flex-col gap-4 sm:max-w-lg" data-testid="suggest-skills-dialog">
        <DialogHeader>
          <DialogTitle className="pr-10">{SKILL_SUGGEST_DIALOG_TITLE}</DialogTitle>
          <DialogDescription>{SKILL_SUGGEST_AI_INTRO}</DialogDescription>
        </DialogHeader>

        {aiAvailable === false ? (
          <Alert data-testid="suggest-skills-ai-unavailable">
            <AlertDescription>{SKILL_SUGGEST_AI_UNAVAILABLE_TEXT}</AlertDescription>
          </Alert>
        ) : (
          <section className="flex flex-col gap-2 text-sm" aria-labelledby="suggest-skills-ai-title" data-testid="suggest-skills-notice">
            <h3 id="suggest-skills-ai-title" className="text-foreground m-0 flex items-center gap-2 text-base font-semibold">
              <ShieldCheck className="size-4" aria-hidden="true" />
              What is shared
            </h3>
            <p className="text-foreground m-0">{SKILL_SUGGEST_NOTICE_TEXT}</p>
          </section>
        )}

        {aiAvailable == null ? (
          <p className="text-muted-foreground m-0 flex items-center gap-2 text-sm" role="status" data-testid="suggest-skills-checking">
            <Loader2 className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
            {SKILL_SUGGEST_PROGRESS.checking}
          </p>
        ) : null}

        <DialogFooter className="flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {SKILL_SUGGEST_ACTIONS.cancel}
          </Button>
          {aiAvailable === false ? (
            <Button type="button" variant="secondary" onClick={() => onChoose('keywords')}>
              {SKILL_SUGGEST_ACTIONS.extractInstead}
            </Button>
          ) : (
            <Button type="button" disabled={!aiReady} aria-busy={aiAvailable == null || undefined} onClick={() => onChoose('ai')}>
              {aiAvailable == null ? <Loader2 data-icon="inline-start" className="motion-safe:animate-spin" aria-hidden="true" /> : null}
              {SKILL_SUGGEST_ACTIONS.useAi}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
