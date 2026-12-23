/**
 * Skill Dictionary Management: the SuperAdmin view and the state behind it. Server only (reads the database
 * directly, not the cache, so the tab always shows what is saved). Never touches student, employer or job data.
 */
import {
  SKILL_DICTIONARY_LIMITS,
  currentEntries,
  entriesForView,
  sanitiseStoredDictionary,
} from '@/lib/skillDictionary/rules';
import { readStoredSkillDictionary } from '@/lib/skillDictionary/store';

export const SKILL_DICTIONARY_CACHE_SECONDS = 30;
export const NO_STORE = Object.freeze({ 'Cache-Control': 'no-store' });

/** Stored record (or none), its checked form and the entries in use. Throws on a database error. */
export async function loadDictionaryState(q) {
  const raw = await readStoredSkillDictionary(q);
  const clean = sanitiseStoredDictionary(raw);
  const entries = clean.useBuiltIn ? currentEntries(null) : clean.entries;
  return { raw, clean, entries };
}

/** Response body for the tab. */
export function buildDictionaryView({ clean, entries }) {
  return {
    source: clean.useBuiltIn ? 'built-in' : 'stored',
    version: clean.version,
    updatedAt: clean.updatedAt,
    skipped: clean.skipped,
    entries: entriesForView(entries),
    counts: { entries: entries.length, names: entries.reduce((n, e) => n + 1 + e.aliases.length, 0) },
    limits: SKILL_DICTIONARY_LIMITS,
    cacheSeconds: SKILL_DICTIONARY_CACHE_SECONDS,
  };
}
