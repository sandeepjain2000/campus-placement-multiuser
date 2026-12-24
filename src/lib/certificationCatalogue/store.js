/**
 * Certification catalogue load/save. Server only.
 */
import { query } from '@/lib/db';
import { getPlatformSettings, invalidatePlatformSettingsCache } from '@/lib/platformSettings';
import {
  CERTIFICATION_CATALOGUE_NAMESPACE,
  sanitiseStoredCatalogue,
  studentCatalogueEntries,
} from '@/lib/certificationCatalogue/rules';
import { CERTIFICATION_CATEGORIES } from '@/lib/certificationCatalogue/builtIn';

export async function readStoredCertificationCatalogue(q = query) {
  const res = await q(`SELECT settings -> 'certificationCatalogue' AS cc FROM platform_settings WHERE id = 1`);
  const raw = res.rows?.[0]?.cc;
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
}

export const CERTIFICATION_CATALOGUE_WRITE_SQL = `
INSERT INTO platform_settings (id, settings, updated_at)
VALUES (1, jsonb_build_object('certificationCatalogue', $2::jsonb), NOW())
ON CONFLICT (id) DO UPDATE
  SET settings = jsonb_set(COALESCE(platform_settings.settings, '{}'::jsonb), '{certificationCatalogue}', $2::jsonb, true),
      updated_at = NOW()
  WHERE (CASE WHEN (platform_settings.settings #>> '{certificationCatalogue,version}') ~ '^[0-9]{1,9}$'
              THEN (platform_settings.settings #>> '{certificationCatalogue,version}')::int
              ELSE 0 END) = $1
RETURNING id`;

export async function writeCertificationCatalogue({ baseVersion, value }, q = query) {
  const res = await q(CERTIFICATION_CATALOGUE_WRITE_SQL, [baseVersion, JSON.stringify(value)]);
  invalidatePlatformSettingsCache();
  return res.rows?.length ? { ok: true } : { ok: false, code: 'version_conflict' };
}

export async function loadCatalogueState(q) {
  const raw = await readStoredCertificationCatalogue(q);
  const clean = sanitiseStoredCatalogue(raw);
  return { raw, clean, entries: clean.entries };
}

export function buildCatalogueAdminView({ clean, entries }) {
  const active = entries.filter((e) => e.active !== false).length;
  return {
    source: clean.useBuiltIn ? 'built-in' : 'stored',
    version: clean.version,
    updatedAt: clean.updatedAt,
    updatedBy: clean.updatedBy,
    categories: CERTIFICATION_CATEGORIES,
    entries,
    counts: { entries: entries.length, active, inactive: entries.length - active },
    limits: { entries: 300 },
    skipped: clean.skipped,
  };
}

export async function getStudentCertificationCatalogue({ loadSettings = getPlatformSettings } = {}) {
  let raw = null;
  try {
    raw = (await loadSettings())?.[CERTIFICATION_CATALOGUE_NAMESPACE] ?? null;
  } catch {
    raw = null;
  }
  const clean = sanitiseStoredCatalogue(raw);
  return {
    version: clean.version,
    source: clean.useBuiltIn ? 'built-in' : 'stored',
    categories: CERTIFICATION_CATEGORIES,
    entries: studentCatalogueEntries(clean.entries),
  };
}
