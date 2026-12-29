import { NextResponse } from 'next/server';
import { appOrigin } from '@/lib/email/appOrigin';
import { alumniJobsForbiddenResponse, campusProgramsForbiddenForAlumniResponse } from '@/lib/studentAlumni';
import { AUDIENCE_TYPES, NO_STORE_HEADERS } from '@/lib/skillInsights/config';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function isLocalUrl(url) {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Off until the owner asks to show the sample-data notice again (2026-12-29). */
export const SHOW_TEST_DATA_NOTICE = false;

/**
 * Decided by deployment only. No record, name or address is inspected. The request URL is ignored
 * on purpose: a self-hosted `next start` reports it as localhost even on a public domain.
 * Hidden while SHOW_TEST_DATA_NOTICE is false.
 */
export function showTestDataNotice(env = process.env) {
  if (!SHOW_TEST_DATA_NOTICE) return false;
  if (env.NODE_ENV === 'development') return true;
  if (env.VERCEL === '1' || env.NEXT_PUBLIC_VERCEL === '1') return true;
  return isLocalUrl(appOrigin());
}

export function insightsJson(body, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export const insightsError = (error, status) => insightsJson({ error }, status);

export async function filterErrorResponse(result, scope) {
  if (result.status !== 403) return insightsError(result.error, 400);
  if (scope === 'college') return insightsError('This report covers campus opportunities only.', 403);
  const existing = result.forbidden === 'alumni' ? alumniJobsForbiddenResponse() : campusProgramsForbiddenForAlumniResponse();
  const { error } = await existing.json();
  return insightsError(error, 403);
}

const pickSample = (s) =>
  s && {
    counted: s.counted,
    withoutSkills: s.withoutSkills,
    employers: s.employers,
    limited: s.limited,
    insufficientReason: s.insufficientReason,
    from: s.from,
    to: s.to,
  };

export function studentResponse({ audience, gate, filters, analysis, testDataNotice, hasGroup = null }) {
  const open = Boolean(gate.canBrowseListings);
  const body = {
    state: !open ? 'gated' : analysis ? analysis.state : 'too_large',
    audience,
    testDataNotice: Boolean(testDataNotice),
    gate: {
      canBrowseListings: open,
      profileComplete: Boolean(gate.profileComplete),
      hasResume: Boolean(gate.hasResume),
      browseGateTitle: gate.browseGateTitle ?? null,
      browseGateMessage: gate.browseGateMessage ?? null,
      profileMissingLabels: [...(gate.profileMissingLabels || [])],
    },
    filters: { days: filters.days, types: [...filters.types], ...(audience === 'campus' ? { relevant: filters.relevant } : {}) },
    availableTypes: [...AUDIENCE_TYPES[audience].available],
    branchMatchingApplied: open && audience === 'campus' ? hasGroup : null,
    sample: null,
    tooLargeReason: open && !analysis ? 'opportunities' : null,
    hasProfileSkills: false,
    skills: [],
  };
  if (!open || !analysis) return body;
  body.branchMatchingApplied = analysis.branchMatchingApplied;
  body.sample = pickSample(analysis.sample);
  body.hasProfileSkills = analysis.hasProfileSkills;
  body.skills = analysis.skills.map((s) => ({ name: s.name, postings: s.postings, percent: s.percent, recorded: s.recorded }));
  return body;
}

export function collegeResponse({ filters, analysis, testDataNotice, tooLargeReason = null, filterOptions }) {
  const options = analysis?.filterOptions || filterOptions || { departments: [], batches: [] };
  const body = {
    state: analysis ? analysis.state : 'too_large',
    testDataNotice: Boolean(testDataNotice),
    filters: { days: filters.days, types: [...filters.types], department: filters.department, batch: filters.batch },
    availableTypes: [...AUDIENCE_TYPES.campus.available],
    filterOptions: {
      departments: options.departments.map((d) => ({ value: d.value, label: d.label })),
      batches: [...options.batches],
    },
    sample: null,
    tooLargeReason,
    students: null,
    coverageShown: false,
    priorities: null,
    skills: [],
  };
  if (!analysis) return body;

  const s = analysis.students;
  body.sample = pickSample(analysis.sample);
  body.students = {
    total: s.total,
    withSkills: s.withSkills,
    withoutDepartment: s.withoutDepartment,
    withoutBatch: s.withoutBatch,
    withoutEligibilityGroup: s.withoutEligibilityGroup,
  };
  if (analysis.state !== 'ready') return body;

  const shown = analysis.coverageShown === true;
  const pick = (r) => ({
    name: r.name,
    postings: r.postings,
    percent: r.percent,
    employers: r.employers,
    students: shown ? r.students : null,
    coveragePercent: shown ? r.coveragePercent : null,
  });
  const status = shown ? analysis.priorities.status : 'sparse_coverage';
  body.coverageShown = shown;
  body.priorities = { status, items: status === 'shown' ? analysis.priorities.items.map(pick) : [] };
  body.skills = analysis.skills.map((r) => ({ ...pick(r), priority: status === 'shown' && r.priority === true }));
  return body;
}

/** Logs the error code only, so no tags or filter values reach the logs. */
export function insightsFailure(label, error, message) {
  console.error(label, error?.code || error?.name || 'error');
  return insightsError(message, 503);
}
