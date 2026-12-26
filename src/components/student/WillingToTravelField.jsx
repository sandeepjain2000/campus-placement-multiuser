'use client';

import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { StatusBadge } from '@/components/ui/status-badge';
import {
  TRAVEL_HELPER_TEXT,
  travelFromRadioValue,
  travelLabel,
  travelRadioValue,
} from '@/lib/studentJobPreferences';

export default function WillingToTravelField({
  value,
  editing = false,
  disabled = false,
  onChange,
  idPrefix = 'willing-to-travel',
}) {
  const radioValue = travelRadioValue(value);

  return (
    <Field className="sm:col-span-2">
      <FieldLabel>Willing to travel</FieldLabel>
      {editing ? (
        <div className="flex flex-col gap-2">
          <RadioGroup
            value={radioValue}
            onValueChange={(next) => onChange?.(travelFromRadioValue(next))}
            disabled={disabled}
            className="flex flex-col gap-2"
            aria-label="Willing to travel"
          >
            {[
              ['yes', 'Yes'],
              ['no', 'No'],
              ['unspecified', 'Not specified'],
            ].map(([itemValue, label]) => (
              <label
                key={itemValue}
                htmlFor={`${idPrefix}-${itemValue}`}
                className="flex cursor-pointer items-center gap-2 text-sm"
              >
                <RadioGroupItem id={`${idPrefix}-${itemValue}`} value={itemValue} disabled={disabled} />
                {label}
              </label>
            ))}
          </RadioGroup>
          <FieldDescription>{TRAVEL_HELPER_TEXT}</FieldDescription>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <StatusBadge tone={value === true ? 'green' : 'gray'} showDot>
            {travelLabel(value)}
          </StatusBadge>
          <p className="text-muted-foreground m-0 text-xs">{TRAVEL_HELPER_TEXT}</p>
        </div>
      )}
    </Field>
  );
}
