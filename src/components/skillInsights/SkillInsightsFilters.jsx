'use client';

import { RotateCcw } from 'lucide-react';
import AdminFilterSelect from '@/components/AdminFilterSelect';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { PERIOD_DAYS, TYPE_LABELS } from '@/lib/skillInsights/config';

const PERIODS = PERIOD_DAYS.map((d) => ({ value: String(d), label: `Last ${d} days` }));

export function FilterSelect({ id, label, ...props }) {
  return (
    <Field className="min-w-0 gap-1.5 sm:w-60">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <AdminFilterSelect id={id} aria-label={label} className="w-full max-w-none" {...props} />
    </Field>
  );
}

export default function SkillInsightsFilters({ idPrefix, filters, availableTypes, onChange, onReset, dirty, children, relevance }) {
  const set = (patch) => onChange({ ...filters, ...patch });
  return (
    <Card size="sm">
      <CardContent>
        <FieldGroup className="gap-4" aria-label="Filters">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <FilterSelect
              id={`${idPrefix}-period`}
              label="Period"
              items={PERIODS}
              value={String(filters.days)}
              onValueChange={(v) => set({ days: Number(v) })}
            />
            {children}
            {dirty ? (
              <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={onReset}>
                <RotateCcw data-icon="inline-start" aria-hidden />
                Reset filters
              </Button>
            ) : null}
          </div>

          <FieldSet className="m-0 min-w-0 border-0 p-0">
            <FieldLegend variant="label" className="mb-2">Opportunity types</FieldLegend>
            {/* Legacy unlayered .grid/.flex rules in globals.css fix gap and display, so layout avoids them here. */}
            <div data-slot="checkbox-group" className="flex flex-wrap gap-x-4 gap-y-1 sm:gap-x-6">
              {availableTypes.map((t) => {
                const checked = filters.types.includes(t);
                const last = checked && filters.types.length === 1;
                const id = `${idPrefix}-type-${t}`;
                return (
                  <Field key={t} orientation="horizontal" className="w-[calc(50%-0.5rem)] min-h-9 gap-2 sm:min-h-7 sm:w-auto">
                    <Checkbox
                      id={id}
                      checked={checked}
                      disabled={last}
                      onCheckedChange={(on) =>
                        set({ types: availableTypes.filter((x) => (x === t ? on : filters.types.includes(x))) })
                      }
                    />
                    <FieldLabel htmlFor={id} className="flex-1 cursor-pointer py-2 sm:py-1">{TYPE_LABELS[t]}</FieldLabel>
                  </Field>
                );
              })}
            </div>
          </FieldSet>

          {relevance ? (
            <Field orientation="horizontal">
              <Checkbox
                id={`${idPrefix}-relevant`}
                checked={filters.relevant}
                aria-describedby={`${idPrefix}-relevant-help`}
                onCheckedChange={(on) => set({ relevant: Boolean(on) })}
              />
              <FieldContent>
                <FieldLabel htmlFor={`${idPrefix}-relevant`}>{relevance.label}</FieldLabel>
                <FieldDescription id={`${idPrefix}-relevant-help`}>{relevance.help}</FieldDescription>
              </FieldContent>
            </Field>
          ) : null}
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
