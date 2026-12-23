/**
 * Skill Dictionary Management: loading (Suggest Skills) and saving (SuperAdmin). Server only.
 *
 * - Suggest Skills reads `platform_settings.settings.skillDictionary` through the existing platform settings cache
 *   (30 s per server instance), so no query is added per request. Patterns are rebuilt only when the stored version
 *   changes. Nothing stored, or anything unreadable, means the built-in dictionary.
 * - The SuperAdmin view reads the database directly (not the cache), so it always shows what is saved.
 * - Saves are one atomic statement that only succeeds if the stored version is still the one the admin loaded;
 *   other settings namespaces are untouched. The settings cache is cleared on this instance after a save.
 * Nothing here reads or writes student, employer or job data.
 */
import { query } from '@/lib/db';
import { getPlatformSettings, invalidatePlatformSettingsCache } from '@/lib/platformSettings';
import { SKILL_DICTIONARY_NAMESPACE, sanitiseStoredDictionary } from '@/lib/skillDictionary/rules';
import { BUILT_IN_SKILL_DICTIONARY, compileSkillDictionary } from '@/lib/suggestSkillsFromResume';

let memo = { stamp: 'built-in', dict: BUILT_IN_SKILL_DICTIONARY, warned: null };

/** Identity of a stored record: rebuild only when this changes. */
function stampOf(raw) {
  if (raw == null || typeof raw !== 'object') return 'built-in';
  return `${raw.version ?? 'none'}|${raw.updatedAt ?? 'none'}|${raw.reset === true ? 'reset' : 'entries'}`;
}

/**
 * Compiled dictionary for a stored record (memoised by version). Exported for tests and the admin Test text.
 * @param {unknown} raw  `platform_settings.settings.skillDictionary`
 * @param {{ compile?: typeof compileSkillDictionary, warn?: (msg: string) => void }} [deps]
 */
export function resolveSkillDictionary(raw, { compile = compileSkillDictionary, warn = (m) => console.warn(m) } = {}) {
  const stamp = stampOf(raw);
  if (stamp === memo.stamp) return memo.dict;
  const clean = sanitiseStoredDictionary(raw);
  const dict = clean.useBuiltIn ? BUILT_IN_SKILL_DICTIONARY : compile(clean.entries, { version: clean.version, source: 'stored' });
  // Fixed text only: never entry names or any other content.
  if (clean.warning && memo.warned !== stamp) warn(`[skill-dictionary] ${clean.warning}`);
  memo = { stamp, dict, warned: clean.warning ? stamp : null };
  return dict;
}

/** For tests: forget the memoised dictionary. */
export function __resetSkillDictionaryMemoForTests() {
  memo = { stamp: 'built-in', dict: BUILT_IN_SKILL_DICTIONARY, warned: null };
}

/**
 * The dictionary Suggest Skills uses now. Never throws: on any problem the built-in dictionary is used.
 * @param {{ loadSettings?: typeof getPlatformSettings }} [deps]
 */
export async function getSkillDictionary({ loadSettings = getPlatformSettings } = {}) {
  let raw = null;
  try {
    raw = (await loadSettings())?.[SKILL_DICTIONARY_NAMESPACE] ?? null;
  } catch {
    raw = null;
  }
  try {
    return resolveSkillDictionary(raw);
  } catch {
    return BUILT_IN_SKILL_DICTIONARY;
  }
}

/**
 * The stored record straight from the database (SuperAdmin view). Throws on a database error.
 * @returns {Promise<unknown>} the raw namespace value, or null
 */
export async function readStoredSkillDictionary(q = query) {
  const res = await q(`SELECT settings -> 'skillDictionary' AS sd FROM platform_settings WHERE id = 1`);
  const raw = res.rows?.[0]?.sd;
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
}

/** One statement: write the namespace only if its stored version still equals `$1`. */
export const SKILL_DICTIONARY_WRITE_SQL = `
INSERT INTO platform_settings (id, settings, updated_at)
VALUES (1, jsonb_build_object('skillDictionary', $2::jsonb), NOW())
ON CONFLICT (id) DO UPDATE
  SET settings = jsonb_set(COALESCE(platform_settings.settings, '{}'::jsonb), '{skillDictionary}', $2::jsonb, true),
      updated_at = NOW()
  WHERE (CASE WHEN (platform_settings.settings #>> '{skillDictionary,version}') ~ '^[0-9]{1,9}$'
              THEN (platform_settings.settings #>> '{skillDictionary,version}')::int
              ELSE 0 END) = $1
RETURNING id`;

/**
 * Save a new record if nobody else saved since `baseVersion`.
 * @param {{ baseVersion: number, value: object }} input
 * @returns {Promise<{ ok: true } | { ok: false, code: 'version_conflict' }>}  throws on a database error
 */
export async function writeSkillDictionary({ baseVersion, value }, q = query) {
  const res = await q(SKILL_DICTIONARY_WRITE_SQL, [baseVersion, JSON.stringify(value)]);
  invalidatePlatformSettingsCache();
  return res.rows?.length ? { ok: true } : { ok: false, code: 'version_conflict' };
}
