'use client';

import { Button } from '@/components/ui/button';

export default function StudentHiddenOpportunitiesToggle({
  available,
  showHidden,
  hiddenCount,
  onToggle,
}) {
  if (!available) return null;
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant={showHidden ? 'default' : 'outline'}
        size="sm"
        className="w-fit"
        aria-pressed={showHidden}
        onClick={() => onToggle(!showHidden)}
      >
        Hidden opportunities{hiddenCount ? ` (${hiddenCount})` : ''}
      </Button>
      {showHidden ? (
        <p className="text-muted-foreground m-0 text-xs">
          Restore returns an opportunity to the normal list. Reminders and notifications are not changed.
        </p>
      ) : null}
    </div>
  );
}
