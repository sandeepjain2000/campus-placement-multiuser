'use client';

import { useMemo, useState } from 'react';

async function sendExclusion(method, kind, opportunityId) {
  const res = await fetch('/api/student/opportunity-exclusions', {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ kind, opportunityId }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Could not update Not interested.');
  return body;
}

export function useHiddenOpportunities({ kind, visibleItems, hiddenItems, available, mutate, addToast }) {
  const [showHidden, setShowHidden] = useState(false);
  const [pending, setPending] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const activeItems = useMemo(
    () => (showHidden ? hiddenItems : visibleItems),
    [showHidden, hiddenItems, visibleItems],
  );

  const hide = async (row) => {
    if (!row?.id || busyId) return;
    setBusyId(row.id);
    try {
      await sendExclusion('POST', kind, row.id);
      setPending({ id: row.id, title: row.title || row.role || 'Opportunity' });
      await mutate();
    } catch (err) {
      addToast?.(err.message || 'Could not hide this opportunity.', 'warning');
    } finally {
      setBusyId(null);
    }
  };

  const restore = async (row) => {
    const id = row?.id || pending?.id;
    if (!id || busyId) return;
    setBusyId(id);
    try {
      await sendExclusion('DELETE', kind, id);
      setPending(null);
      await mutate();
    } catch (err) {
      addToast?.(err.message || 'Could not restore this opportunity.', 'warning');
    } finally {
      setBusyId(null);
    }
  };

  return {
    available: Boolean(available),
    showHidden,
    setShowHidden,
    activeItems,
    hiddenCount: Array.isArray(hiddenItems) ? hiddenItems.length : 0,
    pending,
    busyId,
    hide,
    restore,
    undo: () => restore(pending),
  };
}
