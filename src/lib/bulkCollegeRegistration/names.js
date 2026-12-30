/**
 * Contact names for bulk import only. validators.js is unchanged.
 * The contact column has no validation. Names that split cleanly lose titles and trailing designations and keep
 * initials as written; any other text is kept as typed.
 */
import { normalizePersonName, validatePersonName } from '@/lib/validators';
import { stripValidationErrorCode } from '@/lib/validationErrorCode';

const TITLE = /^(?:professor|prof|dr|mrs|mr|miss|ms|mx|shri|smt)(?:\.\s*|\s+|$)/i;
const LETTER = String.raw`\p{L}\p{M}*`;
const INITIALS = new RegExp(String.raw`^${LETTER}(?:\.${LETTER})*\.?$`, 'u');
const JOINED = new RegExp(String.raw`^((?:${LETTER}\.)+)(${LETTER}(?:${LETTER})+.*)$`, 'u');

const DESIGNATIONS = [
  'vice principal', 'training and placement officer', 'training & placement officer', 'placement officer',
  'placement cell', 'placement coordinator', 'placement co-ordinator', 'principal', 'tpo', 'coordinator',
  'hod', 'head', 'dean', 'director', 'registrar', 'office', 'admin', 'info', 'contact',
];
const DESIGNATION_RE = new RegExp(String.raw`\b(?:${DESIGNATIONS.join('|')})\b`, 'gi');

function onlyDesignations(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  const rest = s.replace(DESIGNATION_RE, ' ');
  return rest !== s && rest.replace(/[\s/&,.-]|\band\b/gi, '') === '';
}

function stripDesignation(name) {
  const bracket = /^(.*?)\s*\(([^()]*)\)$/.exec(name);
  if (bracket && onlyDesignations(bracket[2])) return bracket[1].trim();
  const sep = /^(.*?)(?:\s*,\s*|\s+[-–—]\s*|[-–—]\s*)([^,]+)$/.exec(name);
  if (sep && onlyDesignations(sep[2])) return sep[1].trim();
  return name;
}

/**
 * Best-effort split of a contact name into first and last name. Used only when it can split the name cleanly.
 * @returns {{ firstName: string, lastName: string } | { error: string }}
 */
function splitContactName(raw) {
  let name = stripDesignation(normalizePersonName(raw));
  while (TITLE.test(name) && name) name = name.replace(TITLE, '').trim();
  if (!name) return { error: 'Enter the contact person’s name, not only a title.' };
  if (name.length > 100) return { error: 'Contact name is too long.' };
  if (onlyDesignations(name)) return { error: 'Enter the contact person’s name instead of a designation.' };

  const parts = [];
  for (const token of name.split(' ')) {
    const joined = INITIALS.test(token) ? null : JOINED.exec(token);
    if (joined) parts.push(joined[1], joined[2]);
    else parts.push(token);
  }
  const full = parts.filter((p) => !INITIALS.test(p));
  if (!full.length) return { error: 'Contact name needs at least one full name, not only initials.' };
  if (onlyDesignations(full.join(' '))) return { error: 'Enter the contact person’s name instead of a designation.' };
  for (const p of full) {
    const err = validatePersonName(p, { label: 'Contact name' });
    if (err) return { error: stripValidationErrorCode(err) };
  }

  const cut = parts.findIndex((p) => !INITIALS.test(p)) + 1;
  const firstName = parts.slice(0, cut).join(' ');
  const lastName = parts.slice(cut).join(' ');
  if (firstName.length > 100) return { error: 'Contact name is too long.' };
  if (lastName.length === 1) return { firstName: `${firstName} ${lastName}`, lastName: '' };
  return { firstName, lastName };
}

/**
 * The contact column is not validated. A real person's name is split into first and last name when that
 * works. Anything else (a college name, "TPO Cell", initials, a single letter, digits) is kept as typed in
 * the first name. This never returns an error. Only control characters are removed, because the database
 * cannot store them, and the text is cut to the 100 characters the account name columns hold.
 * @returns {{ firstName: string, lastName: string }}
 */
export function parseContactName(raw) {
  const text = String(raw ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  const split = splitContactName(text);
  if (!split.error) return split;
  return { firstName: text.slice(0, 100), lastName: '' };
}
