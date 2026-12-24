'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { filterSuggestions, PREFERENCE_LIST_CAP } from '@/lib/studentJobPreferences';

export default function PreferenceMultiSelect({
  id,
  label,
  values = [],
  suggestions = [],
  onChange,
  placeholder = 'Search or type a value',
  disabled = false,
}) {
  const listId = useId();
  const rootRef = useRef(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const selected = useMemo(() => (Array.isArray(values) ? values : []), [values]);
  const matches = useMemo(
    () => filterSuggestions(suggestions, query, selected),
    [suggestions, query, selected],
  );
  const custom = query.trim();
  const canAddCustom =
    custom &&
    !selected.some((item) => item.toLowerCase() === custom.toLowerCase()) &&
    !matches.some((item) => item.toLowerCase() === custom.toLowerCase());
  const options = canAddCustom ? [...matches, `Add "${custom}"`] : matches;
  const overCap = selected.length >= PREFERENCE_LIST_CAP;

  useEffect(() => {
    const onDoc = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const addValue = (raw) => {
    const text = String(raw || '').replace(/^Add "/, '').replace(/"$/, '').trim();
    if (!text || disabled) return;
    if (selected.some((item) => item.toLowerCase() === text.toLowerCase())) {
      setQuery('');
      return;
    }
    if (selected.length >= PREFERENCE_LIST_CAP) return;
    onChange([...selected, text]);
    setQuery('');
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      <div className="mb-2 flex flex-wrap gap-1.5">
        {selected.map((item) => (
          <span key={item} className="inline-flex items-center gap-1 rounded-md border bg-muted px-2 py-0.5 text-sm">
            {item}
            {!disabled && (
              <button
                type="button"
                aria-label={`Remove ${item}`}
                onClick={() => onChange(selected.filter((value) => value !== item))}
              >
                <X size={12} />
              </button>
            )}
          </span>
        ))}
      </div>
      {!disabled && (
        <>
          <Input
            id={id}
            aria-label={label}
            aria-controls={listId}
            aria-expanded={open}
            value={query}
            placeholder={overCap ? `Remove one to add another (max ${PREFERENCE_LIST_CAP})` : placeholder}
            disabled={overCap}
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setOpen(true);
                setActiveIndex((i) => Math.min(i + 1, Math.max(options.length - 1, 0)));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex((i) => Math.max(i - 1, 0));
              } else if (event.key === 'Enter') {
                event.preventDefault();
                if (options[activeIndex]) addValue(options[activeIndex]);
                else if (custom) addValue(custom);
              } else if (event.key === 'Escape') {
                setOpen(false);
              }
            }}
          />
          {open && options.length > 0 && (
            <ul
              id={listId}
              role="listbox"
              className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-md border bg-background shadow-md"
            >
              {options.map((item, index) => (
                <li key={item}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    className={`block w-full px-3 py-1.5 text-left text-sm ${index === activeIndex ? 'bg-muted' : ''}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => addValue(item)}
                  >
                    {item}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <p className="text-muted-foreground mt-1 text-xs">
        {selected.length} of {PREFERENCE_LIST_CAP}
        {selected.length > PREFERENCE_LIST_CAP ? ' — remove items to get back to the limit' : ''}
      </p>
    </div>
  );
}
