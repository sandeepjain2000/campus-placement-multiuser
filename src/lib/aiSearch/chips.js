/**
 * Chips for the search box.
 *  - Understood chips: what the search is doing (accepted criteria), each removable.
 *  - "Not applied" chips: criteria the page cannot honour, with the reason.
 *  - Refinement chips: suggestions drawn from the CURRENT result set. A chip is offered only if
 *    applying it keeps at least one result and narrows the list. At most REFINEMENT_LIMIT.
 *
 * All labels are plain text. Nothing here comes from the model except already-validated terms.
 */

import { describeWindow } from '@/lib/aiSearch/dates';
import { NOT_APPLIED_LABELS } from '@/lib/aiSearch/pageAdapters';
import { rankOpportunities } from '@/lib/aiSearch/scorer';
import { tokenizeField } from '@/lib/aiSearch/localQuery';

export const REFINEMENT_LIMIT = 6;

const MODE_LABELS = {
  on_campus: 'On campus',
  off_campus: 'Off campus',
  virtual: 'Virtual',
  hybrid: 'Hybrid',
  remote: 'Remote',
  onsite: 'On-site',
};
const SENIORITY_LABELS = {
  associate: 'Associate',
  mid: 'Mid-level',
  senior: 'Senior',
  lead: 'Lead',
  manager: 'Manager',
};

function rupees(n) {
  return `₹${Number(n).toLocaleString('en-IN')}`;
}
function lakh(n) {
  const v = Number(n) / 100_000;
  return `₹${Number.isInteger(v) ? v : v.toFixed(1)} LPA`;
}
function titleCase(s) {
  return String(s).replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/**
 * Chips for what the effective spec is doing. `kind: 'applied'` chips can be removed.
 * @param {import('./searchSpec').SearchSpec} spec
 */
export function buildUnderstoodChips(spec) {
  const chips = [];
  const add = (id, label, remove) => chips.push({ id, kind: 'applied', label, remove });

  spec.mustGroups.forEach((g, i) => add(`must:${i}`, g.length > 1 ? g.map(titleCase).join(' / ') : titleCase(g[0]), { field: 'mustGroups', index: i }));
  spec.requireGroups.forEach((g, i) => add(`require:${i}`, g.length > 1 ? g.map(titleCase).join(' / ') : titleCase(g[0]), { field: 'requireGroups', index: i }));
  spec.companies.forEach((c, i) => add(`company:${i}`, `Company: ${titleCase(c)}`, { field: 'companies', index: i }));
  spec.types.forEach((t, i) => add(`type:${i}`, titleCase(t.replace(/_/g, ' ')), { field: 'types', index: i }));
  spec.driveModes.forEach((m, i) => add(`driveMode:${i}`, MODE_LABELS[m] || m, { field: 'driveModes', index: i }));
  spec.workModes.forEach((m, i) => add(`workMode:${i}`, MODE_LABELS[m] || m, { field: 'workModes', index: i }));
  spec.locations.forEach((l, i) => add(`location:${i}`, `Location: ${titleCase(l)}`, { field: 'locations', index: i }));
  spec.seniority.forEach((s, i) => add(`seniority:${i}`, SENIORITY_LABELS[s] || s, { field: 'seniority', index: i }));
  if (spec.experience) {
    const { min, max } = spec.experience;
    const label = min != null && max != null ? `${min}–${max} years experience` : min != null ? `${min}+ years experience` : `Up to ${max} years experience`;
    add('experience', label, { field: 'experience' });
  }
  const minWord = spec.payMinExclusive ? 'over' : 'from';
  const maxWord = spec.payMaxExclusive ? 'under' : 'up to';
  if (spec.stipendMonthlyMin != null) add('stipendMin', `Stipend ${minWord} ${rupees(spec.stipendMonthlyMin)}/month`, { field: 'stipendMonthlyMin' });
  if (spec.stipendMonthlyMax != null) add('stipendMax', `Stipend ${maxWord} ${rupees(spec.stipendMonthlyMax)}/month`, { field: 'stipendMonthlyMax' });
  if (spec.annualPayMin != null) add('annualMin', `Pay ${minWord} ${lakh(spec.annualPayMin)}`, { field: 'annualPayMin' });
  if (spec.annualPayMax != null) add('annualMax', `Pay ${maxWord} ${lakh(spec.annualPayMax)}`, { field: 'annualPayMax' });
  if (spec.windows.deadline) add('deadline', `Closing ${describeWindow(spec.windows.deadline)}`, { field: 'windows', key: 'deadline' });
  if (spec.windows.start) add('start', `Starting ${describeWindow(spec.windows.start)}`, { field: 'windows', key: 'start' });
  if (spec.windows.end) add('end', `Ending ${describeWindow(spec.windows.end)}`, { field: 'windows', key: 'end' });
  if (spec.windows.drive) add('drive', `Drive ${describeWindow(spec.windows.drive)}`, { field: 'windows', key: 'drive' });
  if (spec.eligibleOnly) add('eligible', 'Can apply now', { field: 'eligibleOnly' });

  spec.notApplied.forEach((n, i) =>
    chips.push({
      id: `na:${i}`,
      kind: 'not_applied',
      label: `Not applied: ${n.phrase}`,
      reason: NOT_APPLIED_LABELS[n.reason] || NOT_APPLIED_LABELS.not_supported,
      remove: null,
    }),
  );
  return chips;
}

/**
 * Return a copy of `spec` without the criterion a chip represents.
 * @param {import('./searchSpec').SearchSpec} spec
 * @param {{ remove: object | null }} chip
 */
export function removeChip(spec, chip) {
  const r = chip?.remove;
  if (!r) return spec;
  const next = { ...spec, windows: { ...spec.windows } };
  if (r.field === 'windows') next.windows[r.key] = null;
  else if (r.field === 'eligibleOnly') next.eligibleOnly = false;
  else if (r.field === 'experience') next.experience = null;
  else if (typeof r.index === 'number') next[r.field] = spec[r.field].filter((_, i) => i !== r.index);
  else next[r.field] = null;
  return next;
}

function addRefinement(spec, candidate) {
  const next = { ...spec, windows: { ...spec.windows } };
  if (candidate.kind === 'skill') next.requireGroups = [...spec.requireGroups, [candidate.value]];
  else if (candidate.kind === 'company') next.requireGroups = [...spec.requireGroups, [candidate.value]];
  else if (candidate.kind === 'driveMode') next.driveModes = [...spec.driveModes, candidate.value];
  else if (candidate.kind === 'workMode') next.workModes = [...spec.workModes, candidate.value];
  else if (candidate.kind === 'seniority') next.seniority = [...spec.seniority, candidate.value];
  else if (candidate.kind === 'type') next.types = [...spec.types, candidate.value];
  return next;
}

function tally(list, getter, skip = new Set()) {
  const counts = new Map();
  for (const item of list) {
    const raw = getter(item);
    const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
    for (const v of new Set(values.map((x) => String(x).trim()).filter(Boolean))) {
      const key = v.toLowerCase();
      if (key === 'general' || skip.has(key)) continue;
      counts.set(key, { label: v, n: (counts.get(key)?.n || 0) + 1 });
    }
  }
  return [...counts].map(([key, { label, n }]) => ({ key, label, n }));
}

/**
 * Suggest narrowing chips from the current results.
 *
 * @param {{
 *   results: Array<{ item: object }>,
 *   adapter: object,
 *   spec: import('./searchSpec').SearchSpec,
 *   rankArgs: { items: object[], now?: Date, eligibility?: object | null, includeMissing?: string[] },
 *   limit?: number,
 * }} input
 */
export function buildRefinementChips({ results, adapter, spec, rankArgs, limit = REFINEMENT_LIMIT }) {
  const current = results.map((r) => r.item);
  if (current.length < 2) return [];

  const used = new Set();
  for (const g of [...spec.mustGroups, ...spec.requireGroups]) for (const t of g) used.add(t);
  for (const t of spec.literalTokens) used.add(t);
  spec.companies.forEach((c) => used.add(c));

  const candidates = [];
  for (const { key, label, n } of tally(current, adapter.skills, used)) {
    // A skill already covered by the query tokens is not a refinement.
    if (tokenizeField(key).every((t) => used.has(t))) continue;
    candidates.push({ kind: 'skill', value: key, label: titleCase(label), n });
  }
  for (const { key, label, n } of tally(current, adapter.company, used)) {
    candidates.push({ kind: 'company', value: key, label: `Company: ${label}`, n });
  }
  if (!spec.driveModes.length) {
    for (const { key, n } of tally(current, adapter.driveMode)) candidates.push({ kind: 'driveMode', value: key, label: MODE_LABELS[key] || key, n });
  }
  if (!spec.workModes.length) {
    for (const { key, n } of tally(current, adapter.workMode)) candidates.push({ kind: 'workMode', value: key, label: MODE_LABELS[key] || key, n });
  }
  if (!spec.seniority.length) {
    for (const { key, n } of tally(current, adapter.seniority)) candidates.push({ kind: 'seniority', value: key, label: SENIORITY_LABELS[key] || key, n });
  }

  // Most common first, then label for a stable order.
  candidates.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));

  const chips = [];
  for (const c of candidates) {
    if (chips.length >= limit) break;
    const next = addRefinement(spec, c);
    const { results: after } = rankOpportunities({ ...rankArgs, adapter, spec: next });
    // Must keep at least one result and actually narrow the list.
    if (after.length < 1 || after.length >= current.length) continue;
    chips.push({ id: `refine:${c.kind}:${c.value}`, kind: 'refine', label: c.label, count: after.length, candidate: c });
  }
  return chips;
}

/** Apply a refinement chip to a spec. */
export function applyRefinementChip(spec, chip) {
  return addRefinement(spec, chip.candidate);
}
