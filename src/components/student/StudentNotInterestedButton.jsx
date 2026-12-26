'use client';

import { Button } from '@/components/ui/button';

/**
 * Compact labeled control used on every opportunity browse surface.
 * No overflow menu exists in the current student UI, and a fifth icon would crowd Alumni Jobs.
 */
export default function StudentNotInterestedButton({
  row,
  hidden = false,
  available = true,
  busy = false,
  onHide,
  onRestore,
}) {
  if (!available || !row) return null;
  if (!hidden && (row.hasApplied || row.applicationStatus || row.hasDraft || row.hasApplicationRecord)) return null;

  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      disabled={busy}
      onClick={() => (hidden ? onRestore?.(row) : onHide?.(row))}
    >
      {hidden ? 'Restore' : 'Not interested'}
    </Button>
  );
}
