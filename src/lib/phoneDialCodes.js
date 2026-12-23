/**
 * Common ITU-T E.164 calling codes for signup / profile.
 * India is first in the list and the default selection; use "__full__" for any other region.
 */
export const DEFAULT_PHONE_DIAL_CODE = '+91';

export const PHONE_DIAL_CODES = [
  { code: DEFAULT_PHONE_DIAL_CODE, label: 'India (+91)' },
  { code: '+1', label: 'United States / Canada (+1)' },
  { code: '+44', label: 'United Kingdom (+44)' },
  { code: '+61', label: 'Australia (+61)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+971', label: 'United Arab Emirates (+971)' },
  { code: '+966', label: 'Saudi Arabia (+966)' },
  { code: '+974', label: 'Qatar (+974)' },
  { code: '+965', label: 'Kuwait (+965)' },
  { code: '+20', label: 'Egypt (+20)' },
  { code: '+27', label: 'South Africa (+27)' },
  { code: '+33', label: 'France (+33)' },
  { code: '+49', label: 'Germany (+49)' },
  { code: '+81', label: 'Japan (+81)' },
  { code: '+82', label: 'South Korea (+82)' },
  { code: '+86', label: 'China (+86)' },
  { code: '+60', label: 'Malaysia (+60)' },
  { code: '+62', label: 'Indonesia (+62)' },
  { code: '+63', label: 'Philippines (+63)' },
  { code: '+66', label: 'Thailand (+66)' },
  { code: '+84', label: 'Vietnam (+84)' },
  { code: '+880', label: 'Bangladesh (+880)' },
  { code: '+92', label: 'Pakistan (+92)' },
  { code: '+94', label: 'Sri Lanka (+94)' },
  { code: '+254', label: 'Kenya (+254)' },
  { code: '+234', label: 'Nigeria (+234)' },
  { code: '+55', label: 'Brazil (+55)' },
  { code: '+52', label: 'Mexico (+52)' },
  { code: '__full__', label: 'Other — enter full number with +' },
];

export const PHONE_FULL_E164 = '__full__';

/** Dial codes in the picker, longest first, so "+971" is matched before "+9…" style prefixes. */
const DIALS_LONGEST_FIRST = PHONE_DIAL_CODES.map((o) => o.code)
  .filter((c) => c !== PHONE_FULL_E164)
  .sort((a, b) => b.length - a.length);

/**
 * Split a stored number into the picker's country code and the national number.
 * "+919876543210" → { dial: '+91', national: '9876543210' }. A "+" number with an unlisted code →
 * { dial: '__full__', national: '+…' }. A number without "+" (older data) is shown under India, unchanged.
 * @param {string | null | undefined} value
 */
export function splitPhoneForDialPicker(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return { dial: DEFAULT_PHONE_DIAL_CODE, national: '' };
  const compact = raw.replace(/[\s\-().]/g, '');
  if (compact.startsWith('+')) {
    const dial = DIALS_LONGEST_FIRST.find((c) => compact.startsWith(c));
    if (dial) return { dial, national: compact.slice(dial.length) };
    return { dial: PHONE_FULL_E164, national: compact };
  }
  return { dial: DEFAULT_PHONE_DIAL_CODE, national: compact.replace(/\D/g, '') };
}

/** "+919876543210" → "+91 9876543210" for display; anything else is shown as stored. */
export function formatPhoneForDisplay(value) {
  const raw = String(value ?? '').trim();
  if (!raw.startsWith('+')) return raw;
  const { dial, national } = splitPhoneForDialPicker(raw);
  return dial === PHONE_FULL_E164 || !national ? raw : `${dial} ${national}`;
}
