import { query } from '@/lib/db';
import { invalidatePlatformSettingsCache } from '@/lib/platformSettings';

/**
 * Writes to the single-row `platform_settings` JSONB (migration 017). Each write is ONE statement, so it is
 * atomic and concurrent writers of different keys never erase each other's keys.
 */

/**
 * Merge top-level keys into the stored settings (`||`): keys not in `partial` are kept unchanged.
 * Used by the General/Security/Email/Storage form so it can never erase keys owned by another tab.
 * @param {Record<string, unknown>} partial
 */
export async function mergePlatformSettings(partial, q = query) {
  await q(
    `INSERT INTO platform_settings (id, settings, updated_at)
     VALUES (1, $1::jsonb, NOW())
     ON CONFLICT (id) DO UPDATE SET settings = platform_settings.settings || EXCLUDED.settings, updated_at = NOW()`,
    [JSON.stringify(partial ?? {})],
  );
  invalidatePlatformSettingsCache();
}

/**
 * Replace ONE namespace (e.g. `resumeReview`) and nothing else, atomically.
 * @param {string} namespace  plain identifier
 * @param {Record<string, unknown>} value
 */
export async function setPlatformSettingsNamespace(namespace, value, q = query) {
  if (!/^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(String(namespace))) throw new Error('invalid settings namespace');
  await q(
    `INSERT INTO platform_settings (id, settings, updated_at)
     VALUES (1, jsonb_build_object($1::text, $2::jsonb), NOW())
     ON CONFLICT (id) DO UPDATE
       SET settings = jsonb_set(COALESCE(platform_settings.settings, '{}'::jsonb), ARRAY[$1::text], $2::jsonb, true),
           updated_at = NOW()`,
    [namespace, JSON.stringify(value ?? {})],
  );
  invalidatePlatformSettingsCache();
}
