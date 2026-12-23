'use client';

import { useId } from 'react';
import AdminFilterSelect from '@/components/AdminFilterSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { PHONE_DIAL_CODES, PHONE_FULL_E164, splitPhoneForDialPicker } from '@/lib/phoneDialCodes';
import { buildRegistrationPhoneE164, getPhoneValidationError } from '@/lib/validators';

const DIAL_ITEMS = PHONE_DIAL_CODES.map((o) => ({ label: o.label, value: o.code }));

/**
 * One editable mobile number on the student profile: label, country calling code and national number.
 * Same picker and rules as registration. The row keeps storing one E.164 value ("+919876543210") in `value`;
 * `dial` remembers the chosen code while the number is still empty.
 *
 * @param {{ row: { label?: string, value?: string, dial?: string }, onChange: (patch: object) => void,
 *           onRemove: () => void, index: number }} props
 */
export default function ProfilePhoneRow({ row, onChange, onRemove, index }) {
  const uid = useId();
  const split = splitPhoneForDialPicker(row?.value);
  const dial = row?.dial || split.dial;
  const national = row?.value ? split.national : '';
  const isFull = dial === PHONE_FULL_E164;
  const value = String(row?.value || '');
  const error = value ? getPhoneValidationError(value) : '';
  const errorId = `${uid}-error`;

  const setNumber = (nextDial, nextNational) => {
    onChange({
      dial: nextDial,
      value: buildRegistrationPhoneE164({ phoneDialCode: nextDial, phoneNational: nextNational, PHONE_FULL_E164 }),
    });
  };

  return (
    <div className="flex flex-col gap-1" data-testid="profile-phone-row">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={`Phone ${index + 1} label`}
          className="w-28 shrink-0"
          placeholder="Label"
          value={row?.label || ''}
          onChange={(e) => onChange({ label: e.target.value })}
        />
        <InputGroup className="min-w-0 flex-1 basis-64">
          <InputGroupAddon className="p-0">
            <AdminFilterSelect
              className="h-9 min-w-[5.5rem] border-0 bg-transparent shadow-none"
              value={dial}
              onValueChange={(next) => setNumber(next, next === PHONE_FULL_E164 ? '' : national)}
              aria-label={`Phone ${index + 1} country code`}
              emptyMapsToAll={false}
              items={DIAL_ITEMS}
            />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={`Phone ${index + 1} number`}
            type="tel"
            inputMode={isFull ? 'tel' : 'numeric'}
            autoComplete={isFull ? 'tel' : 'tel-national'}
            placeholder={isFull ? 'e.g. +44 7911 123456' : 'Mobile number (no leading 0)'}
            value={isFull ? value : national}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => setNumber(dial, isFull ? e.target.value : e.target.value.replace(/\D/g, ''))}
            data-testid="profile-phone-number"
          />
        </InputGroup>
        <Button type="button" variant="ghost" size="sm" onClick={onRemove} aria-label={`Remove phone ${index + 1}`}>
          ✕
        </Button>
      </div>
      {error ? (
        <p id={errorId} className="text-destructive m-0 text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
