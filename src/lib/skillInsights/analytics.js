/** Pure Skill Insights calculations. Inputs are rows already scoped in SQL. */
import {
  resolveStudentEligibilityGroupCode,
  resolveStudentEligibilityGroupName,
} from '@/lib/academicTaxonomy/mapProgram';
import {
  BRANCH_ELIGIBILITY_MATCHING_ENABLED,
  evaluateBatchYearEligibility,
  evaluateBranchEligibility,
} from '@/lib/postingEligibilityCriteria';
import { normalizeGraduationYear } from '@/lib/studentBatch';
import { AUDIENCE_TYPES, DRIVE_TYPE, THRESHOLDS } from '@/lib/skillInsights/config';
import { cleanText, departmentKey } from '@/lib/skillInsights/filters';
import { pickSpelling, skillKeySet } from '@/lib/skillInsights/skills';

const collator = new Intl.Collator('en', { sensitivity: 'base' });

function compareLabels(a, b) {
  return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

export function percentOf(part, total) {
  return total > 0 ? Math.round((100 * part) / total) : 0;
}

export function windowFor(days, now) {
  const to = new Date(now);
  return { from: new Date(to.getTime() - days * 86400000), to };
}

/** Map SQL rows to internal records, dropping any type outside the audience. */
export function toOpportunities({ postingRows = [], driveRows = [] }, audience, types) {
  const allowed = new Set(AUDIENCE_TYPES[audience].available.filter((t) => types.includes(t)));
  const shape = (row, type, linkedJobId) => ({
    id: String(row.id),
    type,
    employerId: String(row.employer_id),
    linkedJobId,
    skills: Array.isArray(row.skills_required) ? row.skills_required : [],
    branches: Array.isArray(row.eligible_branches) && row.eligible_branches.length ? row.eligible_branches : null,
    batchYear: row.batch_year != null ? Number(row.batch_year) : null,
    datedAt: new Date(row.dated_at).getTime(),
  });
  const out = [];
  const seen = new Set();
  for (const row of postingRows) {
    if (row.job_type === DRIVE_TYPE || !allowed.has(row.job_type) || seen.has(String(row.id))) continue;
    seen.add(String(row.id));
    out.push(shape(row, row.job_type, null));
  }
  if (allowed.has(DRIVE_TYPE)) {
    for (const row of driveRows) out.push(shape(row, DRIVE_TYPE, row.job_id ? String(row.job_id) : null));
  }
  return out;
}

export function toStudent(row) {
  const aux = row?.eligibility_aux && typeof row.eligibility_aux === 'object' ? row.eligibility_aux : {};
  const departmentLabel = cleanText(row?.department) || cleanText(row?.branch);
  const eligibilityGroupCode = resolveStudentEligibilityGroupCode(aux);
  const eligibilityGroupName = resolveStudentEligibilityGroupName(aux);
  return {
    branch: row?.branch || '',
    department: row?.department || '',
    departmentLabel,
    departmentKey: departmentKey(departmentLabel),
    graduationYear: normalizeGraduationYear(row?.graduation_year),
    eligibilityGroupCode,
    eligibilityGroupName,
    hasGroup: Boolean(eligibilityGroupCode || eligibilityGroupName),
    skills: Array.isArray(row?.skills) ? row.skills : [],
  };
}

/** Branch and batch only, through the same helpers applications use. */
export function isRelevantTo(opportunity, student) {
  return (
    evaluateBatchYearEligibility(opportunity.batchYear, student.graduationYear).eligible &&
    evaluateBranchEligibility(opportunity.branches, student.branch, student.department, {
      eligibilityGroupCode: student.eligibilityGroupCode,
      eligibilityGroupName: student.eligibilityGroupName,
    }).eligible
  );
}

/** Keep opportunities relevant to at least one student in the group. */
export function relevantToAny(opportunities, students) {
  if (!students.length) return [];
  const combos = new Map();
  for (const s of students) {
    const parts = [s.eligibilityGroupCode, s.eligibilityGroupName, s.graduationYear];
    if (BRANCH_ELIGIBILITY_MATCHING_ENABLED) parts.push(s.branch, s.department);
    const key = JSON.stringify(parts);
    if (!combos.has(key)) combos.set(key, s);
  }
  const distinct = [...combos.values()];
  const memo = new Map();
  return opportunities.filter((o) => {
    if (!o.branches && o.batchYear == null) return true;
    const key = JSON.stringify([o.branches, o.batchYear]);
    if (!memo.has(key)) memo.set(key, distinct.some((s) => isRelevantTo(o, s)));
    return memo.get(key);
  });
}

/** Merge legacy linked drives into postings present in the same list. */
export function mergeLinked(opportunities) {
  const units = [];
  const postings = new Map();
  for (const o of opportunities) {
    if (o.type === DRIVE_TYPE) continue;
    const unit = { employerId: o.employerId, datedAt: o.datedAt, skills: o.skills };
    postings.set(o.id, unit);
    units.push(unit);
  }
  for (const o of opportunities) {
    if (o.type !== DRIVE_TYPE) continue;
    const linked = o.linkedJobId ? postings.get(o.linkedJobId) : null;
    if (linked && linked.employerId === o.employerId) {
      linked.skills = [...linked.skills, ...o.skills];
      linked.datedAt = Math.min(linked.datedAt, o.datedAt);
    } else {
      units.push({ employerId: o.employerId, datedAt: o.datedAt, skills: o.skills });
    }
  }
  return units;
}

/**
 * @returns {{ sample: object, ranked: Array<{ key, name, count, employers }> }} ranked is empty below thresholds.
 */
export function computeDemand(units, resolve, range) {
  const tally = new Map();
  const employers = new Set();
  let counted = 0;
  let withoutSkills = 0;

  for (const unit of units) {
    const seenKeys = new Set();
    const seenLabels = new Set();
    for (const tag of unit.skills) {
      const skill = resolve(tag);
      if (!skill) continue;
      let entry = tally.get(skill.key);
      if (!entry) {
        entry = { key: skill.key, count: 0, employers: new Set(), label: skill.known ? skill.label : null, spellings: skill.known ? null : new Map() };
        tally.set(skill.key, entry);
      }
      if (entry.spellings && !seenLabels.has(skill.label)) {
        seenLabels.add(skill.label);
        entry.spellings.set(skill.label, (entry.spellings.get(skill.label) || 0) + 1);
      }
      if (!seenKeys.has(skill.key)) {
        seenKeys.add(skill.key);
        entry.count += 1;
        entry.employers.add(unit.employerId);
      }
    }
    if (seenKeys.size) {
      counted += 1;
      employers.add(unit.employerId);
    } else {
      withoutSkills += 1;
    }
  }

  const insufficientReason =
    counted < THRESHOLDS.minPostings
      ? 'few_postings'
      : employers.size < THRESHOLDS.minEmployers
        ? 'few_employers'
        : null;

  const sample = {
    counted,
    withoutSkills,
    employers: employers.size,
    limited: !insufficientReason && counted < THRESHOLDS.limitedBelow,
    insufficientReason,
    from: range.from.toISOString(),
    to: range.to.toISOString(),
  };

  const ranked = insufficientReason
    ? []
    : [...tally.values()]
        .map((e) => ({
          key: e.key,
          name: e.label ?? pickSpelling(e.spellings),
          count: e.count,
          employers: e.employers.size,
        }))
        .sort((a, b) => b.count - a.count || b.employers - a.employers || collator.compare(a.name, b.name) || (a.key < b.key ? -1 : 1));

  return { sample, ranked };
}

export function buildStudentAnalysis({ opportunities, student, audience, filters, range, resolve }) {
  const campus = audience === 'campus';
  const scoped = campus && filters.relevant ? opportunities.filter((o) => isRelevantTo(o, student)) : opportunities;
  const { sample, ranked } = computeDemand(mergeLinked(scoped), resolve, range);
  const mine = skillKeySet(student.skills, resolve);
  const hasProfileSkills = mine.size > 0;
  return {
    state: sample.insufficientReason ? 'insufficient_data' : 'ready',
    branchMatchingApplied: campus ? student.hasGroup : null,
    sample,
    hasProfileSkills,
    skills: ranked.slice(0, THRESHOLDS.topSkills).map((r) => ({
      name: r.name,
      postings: r.count,
      percent: percentOf(r.count, sample.counted),
      recorded: hasProfileSkills ? mine.has(r.key) : null,
    })),
  };
}

export function collegeFilterOptions(students) {
  const departments = new Map();
  const batches = new Set();
  let withoutDepartment = 0;
  let withoutBatch = 0;
  for (const s of students) {
    if (s.departmentKey) {
      if (!departments.has(s.departmentKey)) departments.set(s.departmentKey, new Map());
      const spellings = departments.get(s.departmentKey);
      spellings.set(s.departmentLabel, (spellings.get(s.departmentLabel) || 0) + 1);
    } else withoutDepartment += 1;
    if (s.graduationYear != null) batches.add(s.graduationYear);
    else withoutBatch += 1;
  }
  return {
    filterOptions: {
      departments: [...departments]
        .map(([value, spellings]) => ({ value, label: pickSpelling(spellings) }))
        .sort((a, b) => compareLabels(a.label, b.label)),
      batches: [...batches].sort((a, b) => b - a),
    },
    withoutDepartment,
    withoutBatch,
  };
}

export function isPriority({ count, employers, holders }, counted, withSkills) {
  const d = THRESHOLDS.priorityShareDivisor;
  return (
    count >= THRESHOLDS.priorityMinPostings &&
    d * count >= counted &&
    employers >= THRESHOLDS.priorityMinEmployers &&
    d * holders < withSkills
  );
}

export function buildCollegeAnalysis({ opportunities, students, filters, range, resolve }) {
  const { filterOptions, withoutDepartment, withoutBatch } = collegeFilterOptions(students);
  const narrowed = Boolean(filters.department || filters.batch);
  const group = narrowed
    ? students.filter(
        (s) => (!filters.department || s.departmentKey === filters.department) && (!filters.batch || s.graduationYear === filters.batch),
      )
    : students;

  const holders = new Map();
  let withSkills = 0;
  let withoutEligibilityGroup = 0;
  for (const s of group) {
    if (!s.hasGroup) withoutEligibilityGroup += 1;
    const keys = skillKeySet(s.skills, resolve);
    if (!keys.size) continue;
    withSkills += 1;
    for (const k of keys) holders.set(k, (holders.get(k) || 0) + 1);
  }
  const total = group.length;

  const scoped = narrowed ? relevantToAny(opportunities, group) : opportunities;
  const { sample, ranked } = computeDemand(mergeLinked(scoped), resolve, range);
  const base = {
    filterOptions,
    sample,
    students: { total, withSkills, withoutDepartment, withoutBatch, withoutEligibilityGroup },
  };

  if (sample.insufficientReason) {
    return { ...base, state: 'insufficient_data', coverageShown: false, priorities: null, skills: [] };
  }

  const coverageShown = withSkills >= THRESHOLDS.minStudentsWithSkills;
  const prioritiesAllowed = coverageShown && 2 * withSkills >= total;

  const priorityRows = prioritiesAllowed
    ? ranked
        .filter((r) => isPriority({ count: r.count, employers: r.employers, holders: holders.get(r.key) || 0 }, sample.counted, withSkills))
        .slice(0, THRESHOLDS.topPriorities)
    : [];
  const priorityKeys = new Set(priorityRows.map((r) => r.key));

  const shape = (r) => {
    const held = holders.get(r.key) || 0;
    return {
      name: r.name,
      postings: r.count,
      percent: percentOf(r.count, sample.counted),
      employers: r.employers,
      students: coverageShown ? held : null,
      coveragePercent: coverageShown ? percentOf(held, withSkills) : null,
    };
  };

  return {
    ...base,
    state: 'ready',
    coverageShown,
    priorities: {
      status: !prioritiesAllowed ? 'sparse_coverage' : priorityRows.length ? 'shown' : 'none_found',
      items: priorityRows.map(shape),
    },
    skills: ranked.slice(0, THRESHOLDS.topSkills).map((r) => ({ ...shape(r), priority: priorityKeys.has(r.key) })),
  };
}
