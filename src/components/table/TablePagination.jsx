'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/**
 * Footer for a paged table. `total` is the number of matching rows across all pages.
 * `page` starts at 1.
 */
export function TablePagination({ label, page, pageSize, total, onPageChange, onPageSizeChange, pageSizes, disabled = false }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  const sizeOptions = (pageSizes || []).map((n) => ({ value: String(n), label: String(n) }));

  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm">
      <span className="text-muted-foreground tabular-nums">
        {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        {sizeOptions.length > 0 && onPageSizeChange ? (
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground whitespace-nowrap">Rows per page</span>
            <Select items={sizeOptions} value={String(pageSize)} onValueChange={(v) => v != null && onPageSizeChange(Number(v))}>
              <SelectTrigger size="sm" className="w-20" aria-label="Rows per page">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} align="end" className="min-w-20">
                <SelectGroup>
                  {sizeOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={disabled || page <= 1} onClick={() => onPageChange(page - 1)}>
            <ChevronLeft data-icon="inline-start" aria-hidden />
            Previous
          </Button>
          <span className="text-muted-foreground whitespace-nowrap tabular-nums" aria-current="page">
            Page {page} of {pages}
          </span>
          <Button type="button" variant="outline" size="sm" disabled={disabled || page >= pages} onClick={() => onPageChange(page + 1)}>
            Next
            <ChevronRight data-icon="inline-end" aria-hidden />
          </Button>
        </div>
      </div>
    </nav>
  );
}
