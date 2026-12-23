'use client';

import { useId, useState } from 'react';
import { RefreshCw, Upload } from 'lucide-react';
import { useToast } from '@/components/ToastProvider';
import { Button } from '@/components/ui/button';
import { postStudentCvReplace } from '@/lib/studentCvApiPaths';

/**
 * Replace the file of one active CV (My CVs card "Replace CV" and the review dialog's "Upload revised CV"; both
 * use this component and the same endpoint). The CV keeps its label and default status; the old file stays
 * with applications already sent. A byte-identical file changes nothing.
 *
 * onReplaced({ item, unchanged, replacedId }) runs after a successful request.
 */
export default function ReplaceCvButton({
  cv,
  label = 'Replace CV',
  icon = 'replace',
  variant = 'outline',
  size = 'sm',
  disabled = false,
  onReplaced,
}) {
  const addToast = useToast()?.addToast || (() => {});
  const inputId = `${useId()}-replace-cv`;
  const [busy, setBusy] = useState(false);
  const Icon = icon === 'upload' ? Upload : RefreshCw;

  const onChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !cv?.id) return;
    setBusy(true);
    try {
      const res = await postStudentCvReplace(cv.id, file);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Replace failed');
      if (json.unchanged) {
        addToast('This file is the same as the current CV. Nothing was changed.', 'info');
      } else {
        addToast(`"${cv.label}" replaced. Applications you already sent keep the earlier file.`, 'success');
      }
      await onReplaced?.({ item: json.item, unchanged: json.unchanged === true, replacedId: json.replacedId || null });
    } catch (err) {
      addToast(err.message || 'Replace failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const off = disabled || busy;
  return (
    <Button
      render={<label htmlFor={inputId} />}
      nativeButton={false}
      variant={variant}
      size={size}
      aria-disabled={off || undefined}
      className={off ? 'pointer-events-none opacity-50' : undefined}
    >
      <Icon data-icon="inline-start" aria-hidden="true" />
      {busy ? 'Replacing…' : label}
      <input
        id={inputId}
        type="file"
        accept=".pdf,.doc,.docx"
        hidden
        disabled={off}
        aria-label={`${label}: ${cv?.label || 'CV'}`}
        onChange={onChange}
      />
    </Button>
  );
}
