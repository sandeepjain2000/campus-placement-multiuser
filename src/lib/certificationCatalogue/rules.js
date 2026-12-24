/**
 * Certification catalogue validation and change operations. Pure: no database.
 */
import { BUILT_IN_CERTIFICATION_CATALOGUE, CERTIFICATION_CATEGORIES } from '@/lib/certificationCatalogue/builtIn';

export const CERTIFICATION_CATALOGUE_NAMESPACE = 'certificationCatalogue';
export const CERTIFICATION_CATALOGUE_SCHEMA = 1;

export const CERTIFICATION_CATALOGUE_LIMITS = Object.freeze({
  entries: 300,
  nameMax: 200,
  issuerMax: 200,
  descriptionMax: 2000,
  aliases: 20,
  idMax: 80,
});

export const CERTIFICATION_CATALOGUE_MESSAGES = Object.freeze({
  version_conflict: 'The catalogue was changed by someone else. Reload to see the latest version.',
  not_found: 'This certification no longer exists. Reload to see the latest version.',
  invalid: 'Please correct the highlighted fields.',
  too_many_entries: 'The catalogue can hold at most 300 certifications.',
  storage_unavailable: "The catalogue couldn't be saved right now. Nothing was changed. Try again in a minute.",
  invalid_request: 'Something went wrong. Reload the page and try again.',
});

const CATEGORY_IDS = new Set(CERTIFICATION_CATEGORIES.map((c) => c.id));
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugFromName(name) {
  const slug = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, CERTIFICATION_CATALOGUE_LIMITS.idMax);
  return slug || 'certification';
}

function cleanText(value, max) {
  if (value == null) return '';
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).replace(/\u0000/g, '').replace(/\s+/g, ' ').trim();
  if (text.length > max) return null;
  return text;
}

export function builtInEntries() {
  return BUILT_IN_CERTIFICATION_CATALOGUE.map((e) => ({
    id: e.id,
    name: e.name,
    issuer: e.issuer,
    category: e.category,
    aliases: [...e.aliases],
    description: e.description,
    active: e.active !== false,
  }));
}

export function validateCatalogueEntryInput(input, { requireId = false } = {}) {
  const fields = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, fields: { entry: CERTIFICATION_CATALOGUE_MESSAGES.invalid_request } };
  }
  const name = cleanText(input.name, CERTIFICATION_CATALOGUE_LIMITS.nameMax);
  if (!name) fields.name = 'Enter a certification name.';
  const issuer = cleanText(input.issuer, CERTIFICATION_CATALOGUE_LIMITS.issuerMax);
  if (issuer == null) fields.issuer = `Use at most ${CERTIFICATION_CATALOGUE_LIMITS.issuerMax} characters.`;
  const category = String(input.category || '');
  if (!CATEGORY_IDS.has(category)) fields.category = 'Choose a category.';
  const description = input.description == null ? '' : String(input.description).replace(/\u0000/g, '');
  if (description.length > CERTIFICATION_CATALOGUE_LIMITS.descriptionMax) {
    fields.description = 'Use at most 2,000 characters.';
  }
  const aliases = [];
  if (input.aliases != null && !Array.isArray(input.aliases)) fields.aliases = 'Aliases must be a list.';
  else {
    const seen = new Set();
    for (const raw of Array.isArray(input.aliases) ? input.aliases : []) {
      const alias = cleanText(raw, CERTIFICATION_CATALOGUE_LIMITS.nameMax);
      if (!alias) continue;
      const key = alias.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      aliases.push(alias);
    }
    if (aliases.length > CERTIFICATION_CATALOGUE_LIMITS.aliases) {
      fields.aliases = `Use at most ${CERTIFICATION_CATALOGUE_LIMITS.aliases} aliases.`;
    }
  }
  let id = '';
  if (input.id) {
    id = String(input.id);
    if (!ID_RE.test(id) || id.length > CERTIFICATION_CATALOGUE_LIMITS.idMax) fields.id = 'Invalid catalogue id.';
  } else if (requireId) {
    fields.id = 'Invalid catalogue id.';
  }
  if (Object.keys(fields).length) return { ok: false, fields };
  return {
    ok: true,
    entry: {
      id,
      name,
      issuer: issuer || '',
      category,
      aliases,
      description: description.trim(),
      active: input.active !== false,
    },
  };
}

function nextId(name, entries) {
  const used = new Set(entries.map((e) => e.id));
  const base = slugFromName(name);
  if (!used.has(base)) return base;
  for (let n = 2; n < 1000; n += 1) {
    const suffix = `-${n}`;
    const candidate = `${base.slice(0, CERTIFICATION_CATALOGUE_LIMITS.idMax - suffix.length)}${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base.slice(0, 70)}-${Date.now().toString(36)}`;
}

export function sanitiseStoredCatalogue(raw) {
  const version = Number.isInteger(raw?.version) && raw.version >= 0 ? raw.version : 0;
  const meta = {
    version,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : null,
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : null,
  };
  if (raw == null) return { useBuiltIn: true, entries: builtInEntries(), skipped: 0, ...meta };
  if (typeof raw !== 'object' || Array.isArray(raw) || raw.schema !== CERTIFICATION_CATALOGUE_SCHEMA) {
    return { useBuiltIn: true, entries: builtInEntries(), skipped: 0, ...meta };
  }
  if (raw.reset === true || raw.entries === undefined) {
    return { useBuiltIn: true, entries: builtInEntries(), skipped: 0, ...meta };
  }
  if (!Array.isArray(raw.entries)) {
    return { useBuiltIn: true, entries: builtInEntries(), skipped: 0, ...meta };
  }
  const entries = [];
  const ids = new Set();
  let skipped = 0;
  for (const item of raw.entries.slice(0, CERTIFICATION_CATALOGUE_LIMITS.entries)) {
    const checked = validateCatalogueEntryInput(item, { requireId: true });
    if (!checked.ok || ids.has(checked.entry.id)) {
      skipped += 1;
      continue;
    }
    ids.add(checked.entry.id);
    entries.push(checked.entry);
  }
  skipped += Math.max(0, raw.entries.length - CERTIFICATION_CATALOGUE_LIMITS.entries);
  return { useBuiltIn: false, entries, skipped, ...meta };
}

/**
 * @param {object[] | null} storedEntries  null when the built-in list is in use
 */
export function applyCatalogueChange(storedEntries, change) {
  const op = change?.op;
  if (op === 'reset') {
    return { ok: true, reset: true, before: null, after: null, summary: 'Reset the certification catalogue to the built-in list' };
  }
  const allowed = ['add', 'edit', 'set-active', 'delete', 'restore-missing-starters'];
  if (!allowed.includes(op)) {
    return { ok: false, code: 'invalid_request', message: CERTIFICATION_CATALOGUE_MESSAGES.invalid_request };
  }

  const entries = (storedEntries || builtInEntries()).map((e) => ({ ...e, aliases: [...(e.aliases || [])] }));

  if (op === 'restore-missing-starters') {
    const have = new Set(entries.map((e) => e.id));
    let restored = 0;
    for (const starter of builtInEntries()) {
      if (!have.has(starter.id)) {
        if (entries.length >= CERTIFICATION_CATALOGUE_LIMITS.entries) {
          return { ok: false, code: 'too_many_entries', message: CERTIFICATION_CATALOGUE_MESSAGES.too_many_entries };
        }
        entries.push(starter);
        have.add(starter.id);
        restored += 1;
      }
    }
    return {
      ok: true,
      entries,
      before: { restored: 0 },
      after: { restored },
      summary: restored ? `Restored ${restored} missing starter certification${restored === 1 ? '' : 's'}` : 'No missing starter certifications',
    };
  }

  if (op === 'add') {
    if (entries.length >= CERTIFICATION_CATALOGUE_LIMITS.entries) {
      return { ok: false, code: 'too_many_entries', message: CERTIFICATION_CATALOGUE_MESSAGES.too_many_entries };
    }
    const checked = validateCatalogueEntryInput(change.entry);
    if (!checked.ok) return { ok: false, code: 'invalid', message: CERTIFICATION_CATALOGUE_MESSAGES.invalid, fields: checked.fields };
    const entry = { ...checked.entry, id: nextId(checked.entry.name, entries) };
    entries.push(entry);
    return { ok: true, entries, before: null, after: entry, summary: `Added certification "${entry.name}"` };
  }

  const id = String(change.id || '');
  const index = entries.findIndex((e) => e.id === id);
  if (index === -1) return { ok: false, code: 'not_found', message: CERTIFICATION_CATALOGUE_MESSAGES.not_found };
  const previous = { ...entries[index], aliases: [...entries[index].aliases] };

  if (op === 'delete') {
    entries.splice(index, 1);
    return { ok: true, entries, before: previous, after: null, summary: `Deleted certification "${previous.name}"` };
  }

  if (op === 'set-active') {
    if (typeof change.active !== 'boolean') {
      return { ok: false, code: 'invalid_request', message: CERTIFICATION_CATALOGUE_MESSAGES.invalid_request };
    }
    entries[index] = { ...previous, active: change.active };
    return {
      ok: true,
      entries,
      before: previous,
      after: entries[index],
      summary: `${change.active ? 'Activated' : 'Deactivated'} certification "${previous.name}"`,
    };
  }

  const checked = validateCatalogueEntryInput({ ...change.entry, id: previous.id }, { requireId: true });
  if (!checked.ok) return { ok: false, code: 'invalid', message: CERTIFICATION_CATALOGUE_MESSAGES.invalid, fields: checked.fields };
  entries[index] = {
    ...checked.entry,
    id: previous.id,
    active: typeof change.entry?.active === 'boolean' ? change.entry.active : previous.active,
  };
  return { ok: true, entries, before: previous, after: entries[index], summary: `Edited certification "${entries[index].name}"` };
}

export function studentCatalogueEntries(entries) {
  return entries
    .filter((e) => e.active !== false)
    .map((e) => ({
      id: e.id,
      name: e.name,
      issuer: e.issuer || '',
      category: e.category,
      aliases: [...(e.aliases || [])],
      description: e.description || '',
    }));
}
