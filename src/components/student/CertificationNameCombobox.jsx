'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { rankCertificationCatalogue } from '@/lib/certificationCatalogue/search';

export default function CertificationNameCombobox({
  id,
  value,
  catalogue,
  catalogueLoading = false,
  onNameChange,
  onPick,
}) {
  const listId = useId();
  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const query = String(value || '');
  const results = useMemo(
    () => (catalogueLoading ? [] : rankCertificationCatalogue(catalogue || [], query)),
    [catalogue, catalogueLoading, query],
  );
  const showList = open && query.trim().length > 0;

  useEffect(() => {
    if (!showList) return undefined;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [showList]);

  const pick = (entry) => {
    onPick?.(entry);
    setOpen(false);
  };

  const onKeyDown = (event) => {
    if (!showList) {
      if (event.key === 'ArrowDown' && query.trim()) {
        setOpen(true);
        event.preventDefault();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (results.length ? (index + 1) % results.length : 0));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (results.length ? (index - 1 + results.length) % results.length : 0));
      return;
    }
    if (event.key === 'Enter' && results[activeIndex]) {
      event.preventDefault();
      pick(results[activeIndex]);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <Input
        id={id}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && results[activeIndex] ? `${listId}-${results[activeIndex].id}` : undefined}
        autoComplete="off"
        value={query}
        placeholder="Search the catalogue or type a certification name"
        onChange={(event) => {
          onNameChange?.(event.target.value);
          setActiveIndex(0);
          setOpen(true);
        }}
        onFocus={() => {
          if (query.trim()) setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {showList ? (
        <div
          id={listId}
          role="listbox"
          className="bg-popover text-popover-foreground border-border absolute top-full right-0 left-0 z-50 mt-1 max-h-64 overflow-auto rounded-md border p-1 shadow-md"
        >
          {catalogueLoading ? (
            <p className="text-muted-foreground m-0 px-2 py-2 text-sm">Loading catalogue…</p>
          ) : null}
          {!catalogueLoading && results.length === 0 ? (
            <p className="text-muted-foreground m-0 px-2 py-2 text-sm">
              No matching catalogue entries. Keep this name to add a custom certification.
            </p>
          ) : null}
          {!catalogueLoading
            ? results.map((entry, index) => {
                const active = index === activeIndex;
                return (
                  <Button
                    key={entry.id}
                    id={`${listId}-${entry.id}`}
                    type="button"
                    variant="ghost"
                    role="option"
                    aria-selected={active}
                    className={cn(
                      'h-auto w-full items-start justify-start whitespace-normal px-2 py-2 text-left',
                      active ? 'bg-muted text-foreground' : null,
                    )}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(entry)}
                  >
                    <span className="flex w-full flex-col items-start gap-0.5">
                      <span className="font-medium">{entry.name}</span>
                      {entry.issuer ? <span className="text-muted-foreground text-xs font-normal">{entry.issuer}</span> : null}
                    </span>
                  </Button>
                );
              })
            : null}
        </div>
      ) : null}
    </div>
  );
}
