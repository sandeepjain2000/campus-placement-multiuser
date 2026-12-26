'use client';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export default function StudentNotInterestedUndoBar({ pending, busy = false, onUndo }) {
  if (!pending) return null;
  return (
    <Alert>
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
        <span>
          Removed from this list. Reminders and notifications are not changed.
        </span>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onUndo}>
          Undo
        </Button>
      </AlertDescription>
    </Alert>
  );
}
