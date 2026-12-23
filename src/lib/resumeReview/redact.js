import { findPhoneSpans } from '@/lib/resumeReview/phonePatterns';
import { headingKey } from '@/lib/resumeReview/normalizeText';

/**
 * Local redaction before any external AI processing (requirements N1.2, design §6).
 *
 * This ATTEMPTS to remove personal identifiers. It does not guarantee that every identifier is
 * removed; education, employers and project names are kept because the review needs them and can
 * still identify a student indirectly. It is never described as anonymisation.
 *
 * Pure: no I/O, no logging. Returns the redacted text plus a position map so quotes the AI returns
 * against the redacted text can be shown to the student as their original text (R11).
 */

export const PLACEHOLDERS = Object.freeze(['[NAME]', '[EMAIL]', '[PHONE]', '[LINK]', '[ID]', '[DOB]', '[PIN]', '[COLLEGE]', '[PERSONAL]']);
const PLACEHOLDER_RE = /\[(?:NAME|EMAIL|PHONE|LINK|ID|DOB|PIN|COLLEGE|PERSONAL)\]/g;

/** True when `s` has no letters or digits outside placeholders. */
export function isOnlyPlaceholders(s) {
  return !/[\p{L}\p{N}]/u.test(String(s ?? '').replace(PLACEHOLDER_RE, ''));
}

export function containsPlaceholder(s) {
  return new RegExp(PLACEHOLDER_RE.source).test(String(s ?? ''));
}

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whole-word, Unicode-aware, case-insensitive literal with flexible inner whitespace. */
const wordRe = (literal) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(String(literal).trim()).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu');

const PERSONAL_LABELS =
  "(?:permanent |current |residential |correspondence |home |postal )?address|father'?s name|mother'?s name|guardian'?s name|parent'?s name|date of birth|dob|d\\.o\\.b\\.?|gender|sex|marital status|religion|caste|category|community|nationality|passport(?: no\\.?| number)?|blood group|languages known|aadhaar(?: no\\.?| number)?|pan(?: no\\.?| number)";
// The label must end at a word boundary, so "Addressed customers…" is not treated as an address.
const PERSONAL_LINE = new RegExp(`^(\\s*(?:${PERSONAL_LABELS})(?!\\p{L})\\s*(?:[:\\-–]\\s*|\\s+))(\\S.*)$`, 'iu');
const ADDRESS_LABEL = /^\s*(?:permanent |current |residential |correspondence |home |postal )?address\b/i;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s,;)]+/gi;
const BARE_LINK_RE = /\b(?:[a-z0-9-]+\.)+(?:com|in|org|io|dev|net|me|co|ai|app|site|tech)\/[^\s,;)]*/gi;
const AADHAAR_RE = /(?<!\d)\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)/g;
const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
const PIN_RE = /(?<!\d)\d{6}(?!\d)/g;
const ADDRESS_CONTEXT =
  /\b(pin|pincode|pin code|india|andhra|arunachal|assam|bihar|chhattisgarh|goa|gujarat|haryana|himachal|jharkhand|karnataka|kerala|madhya pradesh|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|punjab|rajasthan|sikkim|tamil nadu|telangana|tripura|uttar pradesh|uttarakhand|west bengal|delhi|chandigarh|puducherry|jammu|kashmir|ladakh|mumbai|pune|bengaluru|bangalore|chennai|hyderabad|kolkata|ahmedabad|jaipur|lucknow|nagar|road|street|colony|sector|district)\b/i;

// Middle names: only words BETWEEN the account's first and last name, on the same line, at most two of them,
// each written like a name (capitalised, or an initial such as "K" / "K."), never a common word. A middle name
// is not known to the account, so it is not searched for anywhere else in the CV (e.g. "Dr. Kumar" stays).
const NAME_JOINERS = new Set(['and', 'or', 'the', 'of', 'at', 'in', 'on', 'with', 'for', 'to', 'by', 'from', 'a', 'an', 'is', 'was', 'as', 'via', 'vs']);
const MIDDLE_TOKEN = "\\p{L}[\\p{L}'’-]*\\.?";
const literalRe = (s) => escapeRe(String(s).trim()).replace(/\s+/g, '[ \\t]+');

function middleNameSpans(src, first, last) {
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])${literalRe(first)}((?:[ \\t]+${MIDDLE_TOKEN}){1,2})[ \\t]+${literalRe(last)}(?![\\p{L}\\p{N}])`,
    'giu',
  );
  const spans = [];
  for (const m of src.matchAll(re)) {
    const tokens = m[1].trim().split(/[ \t]+/);
    const nameLike = tokens.every((t) => {
      const word = t.replace(/\.$/, '');
      // Written like a name (capitalised or ALL CAPS) and not a common joining word.
      return !NAME_JOINERS.has(word.toLowerCase()) && /^\p{Lu}/u.test(word);
    });
    if (nameLike) spans.push({ start: m.index, end: m.index + m[0].length });
  }
  return spans;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function dobPatterns(dob) {
  if (!dob) return [];
  const d = dob instanceof Date ? dob : new Date(`${String(dob).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return [];
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const p2 = (n) => String(n).padStart(2, '0');
  const dd = `(?:0?${day})`;
  const mm = `(?:0?${m})`;
  const long = MONTHS[m - 1];
  const short = long.slice(0, 3);
  const mon = `(?:${long}|${short}\\.?)`;
  return [
    new RegExp(`(?<!\\d)${dd}[/.-]${mm}[/.-]${y}(?!\\d)`, 'g'),
    new RegExp(`(?<!\\d)${y}-${p2(m)}-${p2(day)}(?!\\d)`, 'g'),
    new RegExp(`(?<!\\d)${dd}(?:st|nd|rd|th)?\\s+${mon},?\\s+${y}(?!\\d)`, 'gi'),
    new RegExp(`${mon}\\s+${dd}(?:st|nd|rd|th)?,?\\s+${y}(?!\\d)`, 'gi'),
  ];
}

/**
 * @param {string} text  the reviewed (normalised) text
 * @param {{ firstName?: string, lastName?: string, emails?: string[], phone?: string, rollNumber?: string,
 *           enrollmentNumber?: string, dateOfBirth?: string | Date, collegeName?: string, collegeNames?: string[] }} [ids]
 */
export function redact(text, ids = {}) {
  const src = String(text ?? '');
  /** @type {{ start: number, end: number, ph: string }[]} */
  const accepted = [];
  const overlaps = (s, e) => accepted.some((a) => s < a.end && e > a.start);
  const add = (start, end, ph) => {
    if (end <= start || overlaps(start, end)) return;
    accepted.push({ start, end, ph });
  };
  const addAll = (re, ph) => {
    for (const m of src.matchAll(re)) add(m.index, m.index + m[0].length, ph);
  };

  // 1. Personal-detail lines (value only; the label stays so the structure is still readable).
  const lines = src.split('\n');
  let offset = 0;
  let addressCarry = 0;
  for (const line of lines) {
    const m = PERSONAL_LINE.exec(line);
    if (m) {
      add(offset + m[1].length, offset + line.length, '[PERSONAL]');
      addressCarry = ADDRESS_LABEL.test(line) ? 2 : 0;
    } else if (addressCarry > 0 && line.trim() && !headingKey(line)) {
      add(offset + (line.length - line.trimStart().length), offset + line.length, '[PERSONAL]');
      addressCarry -= 1;
    } else {
      addressCarry = 0;
    }
    offset += line.length + 1;
  }

  // 2. Emails (pattern, plus the account's own addresses in any case).
  addAll(EMAIL_RE, '[EMAIL]');
  for (const e of ids.emails || []) if (e) addAll(wordRe(e), '[EMAIL]');

  // 3. Links.
  addAll(URL_RE, '[LINK]');
  addAll(BARE_LINK_RE, '[LINK]');

  // 4. Phones (patterns, plus the account phone written with any spacing).
  for (const s of findPhoneSpans(src)) add(s.start, s.end, '[PHONE]');
  const phoneDigits = String(ids.phone || '').replace(/\D/g, '').slice(-10);
  if (phoneDigits.length === 10) {
    const flexible = new RegExp(phoneDigits.split('').join('[\\s().-]*'), 'g');
    addAll(flexible, '[PHONE]');
  }

  // 5. ID numbers.
  addAll(AADHAAR_RE, '[ID]');
  addAll(PAN_RE, '[ID]');
  for (const n of [ids.rollNumber, ids.enrollmentNumber]) if (n && String(n).trim().length >= 3) addAll(wordRe(n), '[ID]');

  // 6. Date of birth from the account.
  for (const re of dobPatterns(ids.dateOfBirth)) addAll(re, '[DOB]');

  // 7. PIN codes on address-like lines.
  offset = 0;
  for (const line of lines) {
    if (ADDRESS_CONTEXT.test(line) || /,.*,/.test(line)) {
      for (const m of line.matchAll(PIN_RE)) add(offset + m.index, offset + m.index + 6, '[PIN]');
    }
    offset += line.length + 1;
  }

  // 8. The student's own college(s): home campus and, for alumni, the member campus.
  const colleges = [ids.collegeName, ...(Array.isArray(ids.collegeNames) ? ids.collegeNames : [])]
    .map((c) => String(c || '').trim())
    .filter((c) => c.length >= 4)
    .sort((a, b) => b.length - a.length);
  for (const college of colleges) {
    addAll(wordRe(college), '[COLLEGE]');
    const noThe = college.replace(/^the\s+/i, '');
    if (noThe !== college && noThe.length >= 4) addAll(wordRe(noThe), '[COLLEGE]');
  }

  // 9. The student's name: first + middle name(s) + last, then first + last, then each part of 3+ letters.
  const first = String(ids.firstName || '').trim();
  const last = String(ids.lastName || '').trim();
  if (first && last) for (const s of middleNameSpans(src, first, last)) add(s.start, s.end, '[NAME]');
  if (first && last) addAll(wordRe(`${first} ${last}`), '[NAME]');
  for (const part of `${first} ${last}`.split(/\s+/)) {
    if (part.replace(/[^\p{L}]/gu, '').length >= 3) addAll(wordRe(part), '[NAME]');
  }

  // Build the redacted text and the position map.
  accepted.sort((a, b) => a.start - b.start);
  const segments = [];
  let out = '';
  let o = 0;
  const pushPlain = (oEnd) => {
    if (oEnd <= o) return;
    const piece = src.slice(o, oEnd);
    segments.push({ rStart: out.length, rEnd: out.length + piece.length, oStart: o, oEnd, placeholder: false });
    out += piece;
    o = oEnd;
  };
  for (const a of accepted) {
    pushPlain(a.start);
    segments.push({ rStart: out.length, rEnd: out.length + a.ph.length, oStart: a.start, oEnd: a.end, placeholder: true });
    out += a.ph;
    o = a.end;
  }
  pushPlain(src.length);

  /** Map a [start, end) range of the redacted text to the original text. Placeholders expand fully. */
  function mapRange(rStart, rEnd) {
    if (!(rEnd > rStart)) return null;
    const hit = segments.filter((s) => s.rStart < rEnd && s.rEnd > rStart);
    if (!hit.length) return null;
    const a = hit[0];
    const b = hit[hit.length - 1];
    const start = a.placeholder ? a.oStart : a.oStart + (rStart - a.rStart);
    const end = b.placeholder ? b.oEnd : b.oStart + (rEnd - b.rStart);
    return { start, end };
  }

  const counts = {};
  for (const a of accepted) counts[a.ph] = (counts[a.ph] || 0) + 1;

  return { redacted: out, segments, mapRange, counts };
}
