/**
 * Synthetic Skill Insights fixtures (design §11.1). In memory only. Rows use real column names so the
 * same data drives the fake database and the read-only SQL check.
 */
export const NOW = Date.parse('2026-12-29T04:30:00.000Z');
const DAY = 86400000;
export const daysAgo = (n) => new Date(NOW - n * DAY).toISOString();
/** Naive timestamps are stored as UTC. */
const naive = (iso) => (iso ? new Date(iso).toISOString().replace('Z', '') : null);

let seq = 0;
export const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const nextId = () => uuid((seq += 1));

export function createWorld() {
  seq = 0;
  const w = {
    employer_profiles: [],
    employer_approvals: [],
    job_postings: [],
    job_posting_visibility: [],
    placement_drives: [],
    users: [],
    student_profiles: [],
    student_skills: [],
  };

  const ensureEmployer = (id) => {
    if (!w.employer_profiles.some((e) => e.id === id)) w.employer_profiles.push({ id, company_name: `Fixture Employer ${id.slice(-4)}` });
  };
  w.partner = (tenant_id, employer_id, status = 'approved') => {
    ensureEmployer(employer_id);
    let row = w.employer_approvals.find((a) => a.tenant_id === tenant_id && a.employer_id === employer_id);
    if (!row) w.employer_approvals.push((row = { tenant_id, employer_id, status }));
    return row;
  };
  w.college = (employerCount, first = 9000) => {
    const tenantId = nextId();
    const employers = Array.from({ length: employerCount }, (_, i) => uuid(first + i));
    employers.forEach((e) => w.partner(tenantId, e));
    return { tenantId, employers };
  };
  w.post = (tenant, employer_id, skills, o = {}) => {
    ensureEmployer(employer_id);
    const at = o.at || daysAgo(o.age ?? 20);
    const row = {
      id: nextId(),
      employer_id,
      title: o.title || 'Fixture posting title',
      job_type: o.type || 'internship',
      skills_required: skills,
      eligible_branches: o.branches || null,
      batch_year: o.batch ?? null,
      status: o.status || 'published',
      is_deleted: o.deleted || false,
      published_at: o.publishedAt === undefined ? at : o.publishedAt,
      created_at: naive(o.createdAt || at),
    };
    w.job_postings.push(row);
    w.job_posting_visibility.push({ job_id: row.id, tenant_id: tenant, college_status: o.visibility || 'approved' });
    return row;
  };
  w.drive = (tenant_id, employer_id, skills, o = {}) => {
    if (employer_id) ensureEmployer(employer_id);
    const at = o.at || daysAgo(o.age ?? 20);
    const row = {
      id: nextId(),
      tenant_id,
      employer_id,
      job_id: o.jobId || null,
      title: 'Fixture drive title',
      skills_required: skills,
      eligible_branches: o.branches || null,
      batch_year: o.batch ?? null,
      status: o.status || 'approved',
      is_deleted: o.deleted || false,
      approved_at: o.approvedAt === undefined ? naive(at) : naive(o.approvedAt),
      created_at: naive(o.createdAt || at),
    };
    w.placement_drives.push(row);
    return row;
  };
  w.student = (tenant_id, skills = [], o = {}) => {
    const user_id = nextId();
    w.users.push({ id: user_id, tenant_id });
    const row = {
      id: nextId(),
      user_id,
      tenant_id,
      member_tenant_id: o.member || null,
      department: o.department ?? 'Computer Science',
      branch: o.branch ?? '',
      graduation_year: o.batch === undefined ? 2027 : o.batch,
      aux_profile: o.group === null ? { private: 'x' } : { eligibilityGroupCode: (o.group || 'Computer Science').toLowerCase().replace(/ /g, '_'), eligibilityGroupName: o.group || 'Computer Science' },
      archived_at: o.archived ? naive(daysAgo(5)) : null,
      is_deleted: o.deleted || false,
      is_alumni: o.alumni || false,
    };
    w.student_profiles.push(row);
    for (const skill_name of skills) w.student_skills.push({ student_id: row.id, skill_name });
    return row;
  };
  return w;
}

/** F1: the worked example in requirements §4.8. */
export function addF1(w, { tagged = 120 } = {}) {
  const { tenantId, employers } = w.college(6);
  // Employer per posting: E0–E4 hold SQL, E1–E3 Power BI, E5 alone holds Tally.
  const owner = [0, 1, 2, 3, 4, 0, 1, 2, 3, 5, 5, 5, 5, 5, 0, 2, 4, 1, 3, 4];
  const slots = owner.map((e) => ({ e, skills: ['Communication'] }));
  [0, 1, 2, 3, 4, 5, 6, 7].forEach((i) => slots[i].skills.push('SQL'));
  [1, 2, 3, 6, 7, 8].forEach((i) => slots[i].skills.push('Power BI'));
  [9, 10, 11, 12, 13].forEach((i) => slots[i].skills.push('Tally'));
  [14, 15, 16].forEach((i) => slots[i].skills.push('Docker'));
  slots[17].skills.push('Python', 'Excel', 'MS Excel');
  [18, 19, 0, 1, 2, 14].forEach((i) => slots[i].skills.push('Python'));
  const postings = slots.map((s, i) => w.post(tenantId, employers[s.e], s.skills, { age: 10 + i * 3 }));
  for (let i = 0; i < 4; i += 1) w.post(tenantId, employers[0], ['General']);

  const people = Array.from({ length: 200 }, (_, i) => ({ skills: i < tagged ? ['Communication'] : [] }));
  const assign = (skill, n, offset = 0) => {
    for (let k = 0; k < Math.min(n, tagged); k += 1) people[(k + offset) % tagged].skills.push(skill);
  };
  assign('sql', 60);
  assign('Python', 50, 5);
  assign('Power BI', 12, 20);
  assign('Tally', 6, 30);
  assign('MS Excel', 70, 40);
  const students = people.map((p) => w.student(tenantId, p.skills));
  return { tenantId, employers, postings, students };
}

/** F2: mixed types over 300 days, three departments. */
export function addF2(w) {
  const { tenantId, employers } = w.college(8, 9100);
  const types = ['drive', 'internship', 'short_project'];
  const add = (i, skills, o) => {
    const t = types[i % 3];
    const e = employers[o.e ?? i % 8];
    return t === 'drive' ? w.drive(tenantId, e, skills, o) : w.post(tenantId, employers[o.e ?? i % 8], skills, { ...o, type: t });
  };
  // Computer Science: 36 units, all employers.
  for (let i = 0; i < 36; i += 1) {
    const skills = ['Communication'];
    if (i % 2 === 0) skills.push('Java');
    if (i % 3 === 0) skills.push('Docker');
    if (i % 4 === 0) skills.push('Tableau');
    if (i % 6 === 0) skills.push('Fixture Tooling');
    add(i, skills, { branches: ['Computer Science'], batch: i % 2 ? 2027 : 2028, age: 5 + i * 8 });
  }
  // Mechanical: 12 units from one employer.
  for (let i = 0; i < 12; i += 1) add(i, ['AutoCAD'], { e: 3, branches: ['Mechanical'], age: 30 + i });
  // Commerce: 12 units, but only 6 tagged students.
  for (let i = 0; i < 12; i += 1) add(i, ['Tally', 'Communication'], { branches: ['Commerce'], age: 100 + i });
  for (let i = 0; i < 3; i += 1) w.post(tenantId, employers[i], ['Figma'], { type: 'hackathon' });

  for (let i = 0; i < 160; i += 1) {
    const skills = i % 5 === 4 ? [] : ['Communication', 'Java', ...(i % 10 === 0 ? ['Docker'] : [])];
    w.student(tenantId, skills, { department: i === 7 ? 'computer  science' : 'Computer Science', batch: i < 100 ? 2027 : 2028 });
  }
  for (let i = 0; i < 50; i += 1) w.student(tenantId, ['AutoCAD'], { department: '', branch: 'Mechanical', group: 'Mechanical', batch: 2027 });
  for (let i = 0; i < 26; i += 1) w.student(tenantId, i < 6 ? ['Tally'] : [], { department: 'Commerce', group: 'Commerce', batch: 2028 });
  for (let i = 0; i < 4; i += 1) w.student(tenantId, [], { department: '', group: null, batch: null });
  return { tenantId, employers };
}

export const B_ONLY_SKILL = 'Fixture Bravo Skill';
export const B_ONLY_DEPARTMENT = 'Bravo Department';
export const EXCLUDED_SKILL = 'Fixture Excluded Skill';

/** F3: a neighbouring college. */
export function addF3(w) {
  const { tenantId, employers } = w.college(3, 9200);
  const postings = Array.from({ length: 12 }, (_, i) => w.post(tenantId, employers[i % 3], [B_ONLY_SKILL, 'SQL']));
  w.drive(tenantId, employers[0], [B_ONLY_SKILL]);
  const students = Array.from({ length: 12 }, () => w.student(tenantId, ['Docker', 'SQL'], { department: B_ONLY_DEPARTMENT, batch: 2031 }));
  return { tenantId, employers, postings, students };
}

/** F4: rows that must never count for `tenantId`. */
export function addF4(w, { tenantId, employers }, otherTenant) {
  const bad = [EXCLUDED_SKILL, 'Docker'];
  const e = employers[0];
  const revoked = uuid(9300);
  w.partner(tenantId, revoked, 'revoked');
  const noTie = uuid(9301);
  // Approved elsewhere only: the tie-up must be with the same tenant.
  w.partner(otherTenant, noTie, 'approved');

  w.post(tenantId, e, bad, { status: 'draft', publishedAt: null });
  w.post(tenantId, e, bad, { status: 'draft' });
  w.post(tenantId, e, bad, { status: 'cancelled' });
  w.post(tenantId, e, bad, { status: 'closed', publishedAt: null });
  w.post(tenantId, e, bad, { deleted: true });
  w.post(tenantId, e, bad, { visibility: 'pending' });
  w.post(tenantId, e, bad, { visibility: 'rejected' });
  w.post(tenantId, revoked, bad);
  w.post(tenantId, noTie, bad);
  w.post(tenantId, e, bad, { type: 'ppo' });
  w.post(tenantId, e, bad, { type: 'mentorship' });
  w.post(tenantId, e, bad, { age: 400 });
  w.post(tenantId, e, bad, { age: -3 });
  // Pending here but approved on another campus.
  const elsewhere = w.post(tenantId, e, bad, { visibility: 'pending' });
  w.partner(otherTenant, e, 'approved');
  w.job_posting_visibility.push({ job_id: elsewhere.id, tenant_id: otherTenant, college_status: 'approved' });

  w.drive(tenantId, e, bad, { status: 'requested' });
  w.drive(tenantId, e, bad, { status: 'cancelled' });
  w.drive(tenantId, e, bad, { deleted: true });
  w.drive(tenantId, revoked, bad);
  w.drive(tenantId, null, bad);
  w.drive(tenantId, e, bad, { age: 400 });
  w.drive(tenantId, e, bad, { status: 'cancelled', jobId: elsewhere.id });

  for (let i = 0; i < 5; i += 1) {
    w.student(tenantId, ['Docker'], { archived: true, department: 'Archived Dept', batch: 2030 });
    w.student(tenantId, ['Docker'], { deleted: true, department: 'Deleted Dept' });
    w.student(tenantId, ['Docker'], { alumni: true, department: 'Alumni Dept' });
  }
  return { elsewhere };
}

/** F5: alumni jobs on an existing college. */
export function addF5(w, { tenantId, employers }) {
  for (let i = 0; i < 15; i += 1) {
    w.post(tenantId, employers[i % 3], ['Java', ...(i % 2 ? ['Kubernetes'] : ['System design'])], {
      type: i < 10 ? 'full_time' : 'contract',
      batch: 2020,
      branches: ['Mechanical'],
    });
  }
  return w.student(tenantId, ['java'], { alumni: true, batch: 2022 });
}

/** F7: the largest accepted input. */
export function f7Rows() {
  const vocab = ['Python', 'SQL', 'Java', 'Communication', 'Docker', 'Git', 'React', 'Tableau', 'Excel', 'Figma',
    ...Array.from({ length: 190 }, (_, i) => `Fixture skill ${i}`)];
  const groups = ['Computer Science', 'Mechanical', 'Commerce', 'Electronics', 'Civil'];
  const postingRows = Array.from({ length: 5000 }, (_, i) => ({
    id: uuid(100000 + i),
    employer_id: uuid(50000 + (i % 200)),
    job_type: 'internship',
    skills_required: Array.from({ length: 6 }, (_, k) => vocab[(i * 7 + k) % vocab.length]),
    eligible_branches: [groups[i % 5], groups[(i + 1) % 5]],
    batch_year: 2026 + (i % 4),
    dated_at: daysAgo(i % 300),
  }));
  const studentRows = Array.from({ length: 10000 }, (_, i) => ({
    department: 'Computer Science',
    branch: groups[i % 5],
    graduation_year: 2026 + (i % 4),
    eligibility_aux: { eligibilityGroupName: groups[i % 5] },
    skills: Array.from({ length: 10 }, (_, k) => vocab[(i * 3 + k) % vocab.length]),
  }));
  return { postingRows, driveRows: [], studentRows };
}
