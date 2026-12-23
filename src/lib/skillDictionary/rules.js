/**
 * Skill Dictionary Management: validation, conflicts, warnings and changes. Pure: no database, no env, no I/O.
 *
 * Entries have the stored shape `{ name, aliases, matchCase }`. An entry is identified by its normalised name
 * (`key`), which is unique across every name and alias of every entry.
 *
 * Repeats WITHIN one entry are removed only when they are the same text (after trimming spaces). Variants that
 * normalise alike are kept, because they can match different spellings: "Estimation & Costing" matches "&",
 * "Estimation and Costing" matches "and". Conflicts BETWEEN entries use the normalised form, like duplicate detection.
 */
import { BUILT_IN_SKILL_ENTRIES, isMatchableSkillName, normaliseSkillName } from '@/lib/suggestSkillsFromResume';
import { GENERIC_NAME_WORDS } from '@/lib/skillSuggest/aiSuggest';

export const SKILL_DICTIONARY_NAMESPACE = 'skillDictionary';
export const SKILL_DICTIONARY_SCHEMA = 1;

export const SKILL_DICTIONARY_LIMITS = Object.freeze({
  nameMaxLength: 60,
  aliasesPerEntry: 20,
  entries: 1_000,
  storedBytes: 200_000,
  testTextMaxLength: 20_000,
});

/** Letters, digits, spaces and + # . / & - ' only. */
const ALLOWED_CHARS = /^[\p{L}\p{N} +#./&'-]+$/u;
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/**
 * One-word names that are also ordinary words. Matching them without "match case" risks false positives
 * ("spring term", "express delivery", "word count").
 */
export const AMBIGUOUS_COMMON_WORDS = Object.freeze(
  new Set(['access', 'agile', 'bootstrap', 'design', 'excel', 'express', 'flask', 'go', 'java', 'office', 'oracle', 'react', 'ruby', 'rust', 'sales', 'shell', 'spring', 'swift', 'tally', 'word']),
);

export const SKILL_DICTIONARY_MESSAGES = Object.freeze({
  version_conflict: 'The dictionary was changed by someone else. Reload to see the latest version.',
  not_found: 'This skill no longer exists. Reload to see the latest version.',
  confirm_warnings: 'Check the warnings below. Save anyway if this is intended.',
  invalid: 'Please correct the highlighted fields.',
  too_many_entries: `The dictionary can hold at most ${SKILL_DICTIONARY_LIMITS.entries.toLocaleString('en-IN')} skills.`,
  too_large: 'The dictionary is too large to save. Remove some skills or aliases first.',
  rename_alias_limit: `Remove an alias first so the previous name can be kept (at most ${SKILL_DICTIONARY_LIMITS.aliasesPerEntry} aliases).`,
  storage_unavailable: "The dictionary couldn't be saved right now. Nothing was changed. Try again in a minute.",
  invalid_request: 'Something went wrong. Reload the page and try again.',
});

export const SKILL_DICTIONARY_WARNING_TEXT = Object.freeze({
  short: (n) => `"${n}" is a short single word. Short names are more likely to match unrelated text.`,
  generic: (n) => `"${n}" is made only of generic words (skill, basics, knowledge…), which are not a skill on their own.`,
  common_word: (n) => `"${n}" is also an ordinary English word. Turn on "Match capitalisation exactly" so only the product spelling matches.`,
  duplicate_check_only: () => 'No name in this skill is long enough to be matched on its own (3 letters or more, or containing + # . / &). It will only be used to recognise duplicates.',
});

/** Trim and collapse spaces; curly apostrophes become straight ones. */
export function cleanSkillName(raw) {
  return String(raw ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Problem with one name or alias, or null. */
export function nameProblem(name) {
  if (!name) return 'Enter a name.';
  if (name.length > SKILL_DICTIONARY_LIMITS.nameMaxLength) return `Use at most ${SKILL_DICTIONARY_LIMITS.nameMaxLength} characters.`;
  if (!ALLOWED_CHARS.test(name)) return "Use letters, digits, spaces and + # . / & - ' only.";
  if (!HAS_LETTER_OR_DIGIT.test(name)) return 'Include at least one letter or digit.';
  return null;
}

export const entryKey = (entry) => normaliseSkillName(entry?.name);

/** Stored entries, or the built-in list when nothing customised is in use. Always a fresh, plain copy. */
export function currentEntries(storedEntries) {
  const source = Array.isArray(storedEntries) ? storedEntries : BUILT_IN_SKILL_ENTRIES;
  return source.map((e) => ({ name: e.name, aliases: [...(e.aliases || [])], matchCase: Boolean(e.matchCase) }));
}

/**
 * Validate an entry from the admin form.
 * @returns {{ ok: true, entry: { name: string, aliases: string[], matchCase: boolean } } | { ok: false, fields: Record<string, string> }}
 */
export function validateEntryInput(input) {
  const fields = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, fields: { entry: SKILL_DICTIONARY_MESSAGES.invalid_request } };
  const name = cleanSkillName(input.name);
  const nameErr = nameProblem(name);
  if (nameErr) fields.name = nameErr;
  if (input.aliases != null && !Array.isArray(input.aliases)) fields.aliases = SKILL_DICTIONARY_MESSAGES.invalid_request;
  if (input.matchCase != null && typeof input.matchCase !== 'boolean') fields.matchCase = SKILL_DICTIONARY_MESSAGES.invalid_request;
  const aliases = [];
  const seen = new Set([name]);
  const aliasErrors = [];
  for (const raw of Array.isArray(input.aliases) ? input.aliases : []) {
    if (typeof raw !== 'string') {
      aliasErrors.push('Each alias must be text.');
      continue;
    }
    const alias = cleanSkillName(raw);
    if (!alias) continue; // blank lines are ignored
    const err = nameProblem(alias);
    if (err) aliasErrors.push(`"${alias.slice(0, 40)}": ${err}`);
    else if (!seen.has(alias)) {
      seen.add(alias);
      aliases.push(alias);
    }
  }
  if (aliasErrors.length) fields.aliases = aliasErrors.join(' ');
  else if (aliases.length > SKILL_DICTIONARY_LIMITS.aliasesPerEntry) fields.aliases = `Use at most ${SKILL_DICTIONARY_LIMITS.aliasesPerEntry} aliases.`;
  if (Object.keys(fields).length) return { ok: false, fields };
  return { ok: true, entry: { name, aliases, matchCase: input.matchCase === true } };
}

/** Names of `entry` that another entry already uses (normalised), with that entry's name. */
export function findConflicts(entries, entry, ignoreIndex = -1) {
  const owner = new Map();
  entries.forEach((e, i) => {
    if (i === ignoreIndex) return;
    for (const n of [e.name, ...(e.aliases || [])]) {
      const k = normaliseSkillName(n);
      if (k && !owner.has(k)) owner.set(k, e.name);
    }
  });
  const conflicts = [];
  for (const n of [entry.name, ...entry.aliases]) {
    const other = owner.get(normaliseSkillName(n));
    if (other) conflicts.push({ name: n, otherEntry: other });
  }
  return conflicts;
}

/** Warnings for names that are new or changed in this save (unchanged names are not re-warned). */
export function entryWarnings(entry, previous = null) {
  const before = new Set(previous ? [previous.name, ...previous.aliases] : []);
  const caseTurnedOff = Boolean(previous?.matchCase) && !entry.matchCase;
  const warnings = [];
  for (const n of [entry.name, ...entry.aliases]) {
    const isNew = !before.has(n);
    const words = normaliseSkillName(n).split(' ').filter(Boolean);
    const lettersDigits = n.replace(/[^\p{L}\p{N}]/gu, '').length;
    if (isNew && words.length === 1 && lettersDigits >= 3 && lettersDigits <= 4 && !entry.matchCase) {
      warnings.push({ code: 'short', name: n, text: SKILL_DICTIONARY_WARNING_TEXT.short(n) });
    }
    if (isNew && words.length && words.every((w) => GENERIC_NAME_WORDS.has(w))) {
      warnings.push({ code: 'generic', name: n, text: SKILL_DICTIONARY_WARNING_TEXT.generic(n) });
    }
    if ((isNew || caseTurnedOff) && words.length === 1 && AMBIGUOUS_COMMON_WORDS.has(words[0]) && !entry.matchCase) {
      warnings.push({ code: 'common_word', name: n, text: SKILL_DICTIONARY_WARNING_TEXT.common_word(n) });
    }
  }
  const anyMatchable = [entry.name, ...entry.aliases].some(isMatchableSkillName);
  const wasMatchable = previous ? [previous.name, ...previous.aliases].some(isMatchableSkillName) : true;
  if (!anyMatchable && (wasMatchable || !previous)) {
    warnings.push({ code: 'duplicate_check_only', name: entry.name, text: SKILL_DICTIONARY_WARNING_TEXT.duplicate_check_only() });
  }
  return warnings;
}

const plain = (e) => (e ? { name: e.name, aliases: [...e.aliases], matchCase: Boolean(e.matchCase) } : null);

/**
 * Apply one change to the current entries (built-in copy on the first change). Pure; nothing is saved here.
 * @param {Array<object> | null} storedEntries  stored entries, or null when the built-in list is in use
 * @param {{ op: 'add' | 'edit' | 'delete' | 'reset', key?: string, entry?: object, confirmWarnings?: boolean }} change
 * @returns {{ ok: true, reset?: true, entries?: object[], before: object | null, after: object | null, summary: string, keptAlias?: string | null }
 *   | { ok: false, code: string, message: string, fields?: Record<string, string>, warnings?: object[] }}
 */
export function applyDictionaryChange(storedEntries, change) {
  const op = change?.op;
  if (op === 'reset') return { ok: true, reset: true, before: null, after: null, summary: 'Reset the skill dictionary to the built-in list' };
  if (!['add', 'edit', 'delete'].includes(op)) return { ok: false, code: 'invalid_request', message: SKILL_DICTIONARY_MESSAGES.invalid_request };

  const entries = currentEntries(storedEntries);
  const index = op === 'add' ? -1 : entries.findIndex((e) => entryKey(e) === String(change.key ?? ''));
  if (op !== 'add' && index === -1) return { ok: false, code: 'not_found', message: SKILL_DICTIONARY_MESSAGES.not_found };
  const previous = index >= 0 ? plain(entries[index]) : null;

  if (op === 'delete') {
    entries.splice(index, 1);
    return { ok: true, entries, before: previous, after: null, summary: `Deleted skill "${previous.name}"` };
  }

  const checked = validateEntryInput(change.entry);
  if (!checked.ok) return { ok: false, code: 'invalid', message: SKILL_DICTIONARY_MESSAGES.invalid, fields: checked.fields };
  const entry = checked.entry;

  // Rename: keep the previous name as an alias unless it now belongs to another entry or equals the new name.
  let keptAlias = null;
  if (previous && normaliseSkillName(previous.name) !== normaliseSkillName(entry.name)) {
    const oldName = previous.name;
    const usedElsewhere = findConflicts(entries, { name: oldName, aliases: [] }, index).length > 0;
    if (!usedElsewhere && !entry.aliases.includes(oldName)) {
      if (entry.aliases.length >= SKILL_DICTIONARY_LIMITS.aliasesPerEntry) {
        return { ok: false, code: 'invalid', message: SKILL_DICTIONARY_MESSAGES.invalid, fields: { aliases: SKILL_DICTIONARY_MESSAGES.rename_alias_limit } };
      }
      entry.aliases.push(oldName);
      keptAlias = oldName;
    }
  }

  const conflicts = findConflicts(entries, entry, index);
  if (conflicts.length) {
    const text = conflicts.map((c) => `"${c.name}" is already used by "${c.otherEntry}".`).join(' ');
    const onName = conflicts.some((c) => c.name === entry.name);
    return { ok: false, code: 'invalid', message: SKILL_DICTIONARY_MESSAGES.invalid, fields: onName ? { name: text } : { aliases: text } };
  }

  if (op === 'add' && entries.length >= SKILL_DICTIONARY_LIMITS.entries) {
    return { ok: false, code: 'too_many_entries', message: SKILL_DICTIONARY_MESSAGES.too_many_entries };
  }

  const warnings = entryWarnings(entry, previous);
  if (warnings.length && change.confirmWarnings !== true) {
    return { ok: false, code: 'confirm_warnings', message: SKILL_DICTIONARY_MESSAGES.confirm_warnings, warnings };
  }

  if (op === 'add') entries.push(entry);
  else entries[index] = entry;
  if (JSON.stringify(entries).length > SKILL_DICTIONARY_LIMITS.storedBytes) {
    return { ok: false, code: 'too_large', message: SKILL_DICTIONARY_MESSAGES.too_large };
  }

  const summary =
    op === 'add'
      ? `Added skill "${entry.name}"`
      : previous.name !== entry.name
        ? `Renamed skill "${previous.name}" to "${entry.name}"${keptAlias ? '; kept the previous name as an alias' : ''}`
        : `Edited skill "${entry.name}"`;
  return { ok: true, entries, before: previous, after: plain(entry), summary, keptAlias };
}

/**
 * Check stored data before use. Invalid entries are skipped; an unreadable record means the built-in list.
 * @returns {{ useBuiltIn: boolean, entries: object[] | null, version: number, skipped: number, warning: string | null,
 *             updatedAt: string | null, updatedBy: string | null }}
 */
export function sanitiseStoredDictionary(raw) {
  const version = Number.isInteger(raw?.version) && raw.version >= 0 ? raw.version : 0;
  const meta = {
    version,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : null,
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : null,
  };
  if (raw == null) return { useBuiltIn: true, entries: null, skipped: 0, warning: null, ...meta };
  let size = Infinity;
  try {
    size = JSON.stringify(raw).length;
  } catch {
    size = Infinity;
  }
  if (typeof raw !== 'object' || Array.isArray(raw) || raw.schema !== SKILL_DICTIONARY_SCHEMA || size > SKILL_DICTIONARY_LIMITS.storedBytes) {
    return { useBuiltIn: true, entries: null, skipped: 0, warning: 'stored dictionary unreadable, using the built-in list', ...meta };
  }
  if (raw.reset === true || raw.entries === undefined) return { useBuiltIn: true, entries: null, skipped: 0, warning: null, ...meta };
  if (!Array.isArray(raw.entries)) {
    return { useBuiltIn: true, entries: null, skipped: 0, warning: 'stored dictionary unreadable, using the built-in list', ...meta };
  }

  const entries = [];
  const owner = new Set();
  let skipped = 0;
  for (const e of raw.entries.slice(0, SKILL_DICTIONARY_LIMITS.entries)) {
    const ok =
      e && typeof e === 'object' && typeof e.name === 'string' && Array.isArray(e.aliases) &&
      e.aliases.every((a) => typeof a === 'string') && (e.matchCase === undefined || typeof e.matchCase === 'boolean');
    const checked = ok ? validateEntryInput(e) : { ok: false };
    // Stored data must already be clean; anything validation would change counts as invalid.
    const same = checked.ok && checked.entry.name === e.name && checked.entry.aliases.length === e.aliases.length &&
      checked.entry.aliases.every((a, i) => a === e.aliases[i]);
    const keys = same ? [checked.entry.name, ...checked.entry.aliases].map(normaliseSkillName) : [];
    if (!same || keys.some((k) => owner.has(k))) {
      skipped += 1;
      continue;
    }
    // Names inside one entry may normalise alike ("&" / "and"); only clashes with other entries are refused.
    for (const k of keys) owner.add(k);
    entries.push(checked.entry);
  }
  skipped += Math.max(0, raw.entries.length - SKILL_DICTIONARY_LIMITS.entries);
  return { useBuiltIn: false, entries, skipped, warning: skipped ? `${skipped} invalid stored entries skipped` : null, ...meta };
}

/** Admin view of entries. */
export function entriesForView(entries) {
  return entries.map((e) => ({
    key: entryKey(e),
    name: e.name,
    aliases: [...e.aliases],
    matchCase: Boolean(e.matchCase),
    duplicateCheckOnly: ![e.name, ...e.aliases].some(isMatchableSkillName),
  }));
}
