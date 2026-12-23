/**
 * Phone-number detection shared by the local checks (is there a phone?) and redaction (where is it?).
 * Indian mobiles with or without +91 / 0, landlines with an STD code, and international numbers
 * written with a leading "+". Year ranges, Aadhaar-like numbers and roll numbers are not phones.
 */

const PHONE_CANDIDATE = /(?:\+|\b)[\d(][\d\s().-]{7,20}\d\b/g;

function acceptPhone(raw) {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+')) return digits.length >= 8 && digits.length <= 15;
  let local = digits;
  if (local.length === 12 && local.startsWith('91')) local = local.slice(2);
  else if (local.length === 11 && local.startsWith('0')) local = local.slice(1);
  if (local.length === 10 && /^[6-9]/.test(local)) return true; // Indian mobile
  return /^0\d{2,4}[\s-]\d{6,8}$/.test(trimmed); // landline with STD code
}

/** @returns {{ start: number, end: number }[]} spans of phone numbers in `text` */
export function findPhoneSpans(text) {
  const spans = [];
  for (const m of String(text ?? '').matchAll(PHONE_CANDIDATE)) {
    if (!acceptPhone(m[0])) continue;
    const lead = m[0].length - m[0].trimStart().length;
    const start = m.index + lead;
    spans.push({ start, end: start + m[0].trim().length });
  }
  return spans;
}

export function hasPhoneNumber(text) {
  return findPhoneSpans(text).length > 0;
}
