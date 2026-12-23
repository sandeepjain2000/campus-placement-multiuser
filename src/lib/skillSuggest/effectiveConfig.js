/**
 * Effective Suggest Skills config: env gates plus the notice versions SuperAdmin approved on Platform Settings.
 */
import { getPlatformSettings } from '@/lib/platformSettings';
import { readSkillSuggestConfig } from '@/lib/skillSuggest/config';

export async function getSkillSuggestEffectiveConfig({ env = process.env } = {}) {
  let stored = null;
  try {
    const settings = await getPlatformSettings();
    stored = settings?.skillSuggest ?? null;
  } catch {
    stored = null;
  }
  return readSkillSuggestConfig(env, stored);
}
