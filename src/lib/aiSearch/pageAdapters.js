/**
 * Per-page adapters: where each page keeps the fields search needs, which criteria the page can
 * honestly support, the page's REAL existing search predicate (baseline protection), and the
 * "can apply now" definition that matches the page's Apply control.
 */

import { rowMatchesSearch } from '@/lib/dataTableQuery';
import { opportunitySearchText } from '@/lib/tableQueryPresets';
import { resolveApplyBlockReason } from '@/lib/getApplyBlockReason';
import { programOpportunityFromRow } from '@/lib/studentApplyContext';
import { driveMatchesLegacySearch, getDriveApplyState } from '@/lib/studentDriveListRules';
import { PAGE_TYPES } from '@/lib/aiSearch/intentSchema';

/** Reasons a criterion could not be applied, shown on "Not applied" chips. */
export const NOT_APPLIED_LABELS = {
  no_location_data: 'City-level location is not recorded for this kind of opportunity.',
  no_pay_data: 'Pay is not available for this list.',
  pay_unit_ambiguous: 'The pay unit is not clear for this kind of opportunity, so pay is not filtered.',
  not_supported_here: 'This detail is not listed for this kind of opportunity.',
  other_page_type: 'That is a different kind of opportunity. This page searches only its own type.',
  no_data: 'There is no data to apply this criterion.',
  not_supported: 'This cannot be applied to the data on this page.',
};

const PROGRAM_TYPE_LABELS = {
  internship: 'Internship',
  short_project: 'Short project',
  hackathon: 'Hackathon',
  full_time: 'Full time',
  contract: 'Contract',
};

function pay(min, max) {
  const a = min != null && Number.isFinite(Number(min)) ? Number(min) : null;
  const b = max != null && Number.isFinite(Number(max)) ? Number(max) : null;
  return a == null && b == null ? null : { min: a, max: b };
}

function programAdapter(page, capabilities, withLegacy) {
  return {
    page,
    types: PAGE_TYPES[page],
    capabilities,
    defaultDateField: 'deadline',
    id: (item) => item.id,
    title: (item) => item.title,
    company: (item) => item.companyName,
    skills: (item) => item.skillsRequired,
    description: (item) => item.description,
    category: (item) => PROGRAM_TYPE_LABELS[item.jobType] || '',
    additionalInfo: (item) => item.additionalInfo ?? '',
    type: (item) => item.jobType || null,
    deadline: (item) => item.applicationDeadline ?? null,
    start: (item) => item.startDate ?? null,
    end: (item) => item.endDate ?? null,
    driveDate: () => null,
    driveMode: () => null,
    payMonthly: (item) => pay(item.salaryMin, item.salaryMax),
    payAnnual: (item) => pay(item.salaryMin, item.salaryMax),
    workMode: (item) => item.workMode || null,
    locations: (item) => (Array.isArray(item.locations) ? item.locations : []),
    seniority: (item) => item.seniorityLevel || null,
    experience: (item) =>
      item.minExperienceYears == null && item.maxExperienceYears == null
        ? null
        : { min: item.minExperienceYears ?? null, max: item.maxExperienceYears ?? null },
    /** The page's real existing search predicate. Projects and hackathons have none. */
    legacyMatch: withLegacy
      ? (item, rawQuery) => rowMatchesSearch(item, opportunitySearchText, rawQuery)
      : () => false,
    /** @returns {boolean} true when the Apply control would be enabled for this item */
    canApplyNow: (item, ctx) => {
      if (item.hasApplied) return false;
      const reason = resolveApplyBlockReason(programOpportunityFromRow(item), ctx.currentStudent, {
        ...(ctx.applyOptions || {}),
        globalBlockedReason: ctx.globalBlockedReason ?? null,
      });
      return !reason;
    },
  };
}

const NONE = {
  stipendMonthly: false,
  annualPay: false,
  deadline: false,
  startWindow: false,
  endWindow: false,
  driveWindow: false,
  location: false,
  workMode: false,
  driveMode: false,
  seniority: false,
  experience: false,
  eligible: false,
  types: false,
};

const ADAPTERS = {
  internship: programAdapter(
    'internship',
    { ...NONE, stipendMonthly: true, deadline: true, startWindow: true, endWindow: true, eligible: true },
    true,
  ),
  job: programAdapter(
    'job',
    {
      ...NONE,
      // Alumni salaries are stored as annual CTC (employer form) and shown per year on every screen.
      annualPay: true,
      deadline: true,
      location: true,
      workMode: true,
      seniority: true,
      experience: true,
      eligible: true,
      types: true,
    },
    true,
  ),
  project: programAdapter('project', { ...NONE, deadline: true, eligible: true }, false),
  hackathon: programAdapter('hackathon', { ...NONE, deadline: true, eligible: true }, false),
  drives: {
    page: 'drives',
    types: PAGE_TYPES.drives,
    // Annual pay: drives store the CTC band as entered (employer form: annual INR). The unit is only
    // trusted for full_time, contract and ppo drives; see payAnnualApplicable.
    capabilities: { ...NONE, annualPay: true, deadline: true, driveWindow: true, driveMode: true, eligible: true },
    defaultDateField: 'drive',
    id: (item) => item.id,
    title: (item) => item.role,
    company: (item) => item.company,
    skills: (item) => item.skillsRequired,
    description: (item) => item.description,
    category: () => 'Placement drive',
    additionalInfo: (item) => item.additionalInfo ?? '',
    type: () => 'drive',
    deadline: (item) => item.deadline ?? item.applicationDeadline ?? null,
    start: () => null,
    end: () => null,
    driveDate: (item) => item.date ?? null,
    driveMode: (item) => (item.type ? String(item.type).toLowerCase().replace(/[\s-]+/g, '_') : null),
    payMonthly: () => null,
    payAnnual: (item) => pay(item.salaryMin, item.salaryMax),
    /** Internship-type drives use stipend validation while the form says annual CTC: unit unclear. */
    payAnnualApplicable: (item) => ['full_time', 'contract', 'ppo'].includes(String(item.jobType || 'full_time')),
    workMode: () => null,
    locations: () => [],
    seniority: () => null,
    experience: () => null,
    legacyMatch: (item, rawQuery) => Boolean(rawQuery) && driveMatchesLegacySearch(item, rawQuery),
    canApplyNow: (item, ctx) =>
      getDriveApplyState(item, {
        currentStudent: ctx.currentStudent,
        driveApplyOptions: ctx.driveApplyOptions || {},
        globalBlockedReason: ctx.globalBlockedReason ?? null,
        now: ctx.now || new Date(),
      }).canApplyNow,
  },
};

/** @param {'drives'|'internship'|'job'|'project'|'hackathon'} page */
export function getPageAdapter(page) {
  return ADAPTERS[page] || null;
}

/**
 * Remove criteria the page cannot support and record why. Returns a new spec.
 * @param {import('./searchSpec').SearchSpec} spec
 */
export function applyCapabilities(spec, adapter) {
  const caps = adapter.capabilities;
  const out = {
    ...spec,
    windows: { ...spec.windows },
    notApplied: [...spec.notApplied],
  };
  const note = (phrase, reason) => {
    if (!out.notApplied.some((n) => n.phrase === phrase && n.reason === reason)) out.notApplied.push({ phrase, reason });
  };

  if (!caps.types) out.types = [];

  if (!caps.stipendMonthly && (out.stipendMonthlyMin != null || out.stipendMonthlyMax != null)) {
    out.stipendMonthlyMin = null;
    out.stipendMonthlyMax = null;
    note('stipend', adapter.page === 'drives' ? 'no_pay_data' : 'pay_unit_ambiguous');
  }
  if (!caps.annualPay && (out.annualPayMin != null || out.annualPayMax != null)) {
    out.annualPayMin = null;
    out.annualPayMax = null;
    note('pay', adapter.page === 'drives' ? 'no_pay_data' : 'pay_unit_ambiguous');
  }
  if (!caps.location && out.locations.length) {
    out.locations = [];
    note('location', 'no_location_data');
  }
  if (!caps.workMode && out.workModes.length) {
    out.workModes = [];
    note('work mode', 'not_supported_here');
  }
  if (!caps.driveMode && out.driveModes.length) {
    out.driveModes = [];
    note('drive mode', 'not_supported_here');
  }
  if (!caps.seniority && out.seniority.length) {
    out.seniority = [];
    note('seniority', 'not_supported_here');
  }
  if (!caps.experience && out.experience) {
    out.experience = null;
    note('experience', 'not_supported_here');
  }
  if (!caps.deadline && out.windows.deadline) {
    out.windows.deadline = null;
    note('deadline', 'not_supported_here');
  }
  if (!caps.startWindow && out.windows.start) {
    out.windows.start = null;
    note('start date', 'not_supported_here');
  }
  if (!caps.endWindow && out.windows.end) {
    out.windows.end = null;
    note('end date', 'not_supported_here');
  }
  if (!caps.driveWindow && out.windows.drive) {
    out.windows.drive = null;
    note('drive date', 'not_supported_here');
  }
  if (!caps.eligible) out.eligibleOnly = false;
  return out;
}
