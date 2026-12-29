/**
 * In-memory stand-in for the Skill Insights statements. Each handler insists on the scoping predicates
 * being in the SQL, then applies them with the bound values. Writes and unknown statements throw.
 */
import { SQL_TAG } from '@/lib/skillInsights/data';
import { SP_ACTIVE_CLAUSE } from '@/lib/studentProfileActive';

const ACTIVE = SP_ACTIVE_CLAUSE;
export const REQUIRED_PREDICATES = {
  postings: [
    'INNER JOIN employer_profiles ep ON ep.id = jp.employer_id',
    'jp.job_type = ANY(',
    'COALESCE(jp.is_deleted, false) = false',
    "(jp.status = 'published' OR (jp.status = 'closed' AND jp.published_at IS NOT NULL))",
    'ea.employer_id = jp.employer_id AND ea.tenant_id = jpv.tenant_id',
    "ea.status = 'approved'",
    'jpv.job_id = jp.id AND jpv.tenant_id IN (',
    "jpv.college_status = 'approved'",
    'LIMIT 5001',
  ],
  drives: [
    'INNER JOIN employer_profiles ep ON ep.id = d.employer_id',
    'd.tenant_id = $1::uuid',
    'COALESCE(d.is_deleted, false) = false',
    'd.status = ANY($2::text[])',
    'BETWEEN $3::timestamptz AND $4::timestamptz',
    'ea.employer_id = d.employer_id AND ea.tenant_id = d.tenant_id',
    "ea.status = 'approved'",
    'LIMIT 5001',
  ],
  students: ['sp.tenant_id = $1::uuid', ACTIVE, 'COALESCE(sp.is_alumni, false) = false', 'LIMIT 10001'],
  profile: ['sp.user_id = $1::uuid', ACTIVE],
};

const ms = (v) => (v == null ? NaN : Date.parse(/Z$/.test(v) ? v : `${v}Z`));
const active = (s) => !s.archived_at && !s.is_deleted;

export function createFakeDb(world, { settings = {} } = {}) {
  const calls = [];
  const hasEmployer = (id) => world.employer_profiles.some((e) => e.id === id);
  const tied = (t, e) => world.employer_approvals.some((a) => a.tenant_id === t && a.employer_id === e && a.status === 'approved');
  const student = (s) => ({
    department: s.department,
    branch: s.branch,
    graduation_year: s.graduation_year,
    eligibility_aux: Object.fromEntries(
      ['eligibilityGroupCode', 'eligibility_group_code', 'eligibilityGroupName', 'eligibility_group_name'].map((k) => [k, s.aux_profile?.[k] ?? null]),
    ),
    skills: world.student_skills.filter((k) => k.student_id === s.id).map((k) => k.skill_name),
  });
  const common = (r, at) => ({
    id: r.id, employer_id: r.employer_id, skills_required: r.skills_required,
    eligible_branches: r.eligible_branches, batch_year: r.batch_year, dated_at: new Date(at),
  });

  const handlers = {
    postings: (v) => {
      const tenants = v.slice(0, -3);
      const [types, from, to] = v.slice(-3);
      return world.job_postings
        .filter((j) => {
          const at = ms(j.published_at ?? j.created_at);
          return hasEmployer(j.employer_id) && types.includes(j.job_type) && !j.is_deleted &&
            (j.status === 'published' || (j.status === 'closed' && j.published_at)) &&
            at >= ms(from) && at <= ms(to) &&
            world.job_posting_visibility.some((x) => x.job_id === j.id && tenants.includes(x.tenant_id) && x.college_status === 'approved' && tied(x.tenant_id, j.employer_id));
        })
        .map((j) => ({ ...common(j, ms(j.published_at ?? j.created_at)), job_type: j.job_type }))
        .slice(0, 5001);
    },
    drives: ([t, statuses, from, to]) =>
      world.placement_drives
        .filter((d) => {
          const at = ms(d.approved_at ?? d.created_at);
          return d.tenant_id === t && hasEmployer(d.employer_id) && !d.is_deleted && statuses.includes(d.status) &&
            at >= ms(from) && at <= ms(to) && tied(t, d.employer_id);
        })
        .map((d) => ({ ...common(d, ms(d.approved_at ?? d.created_at)), job_id: d.job_id }))
        .slice(0, 5001),
    students: ([t]) => world.student_profiles.filter((s) => s.tenant_id === t && active(s) && !s.is_alumni).slice(0, 10001).map(student),
    profile: ([u]) =>
      world.student_profiles.filter((s) => s.user_id === u && active(s)).map((s) => ({ id: s.id, is_alumni: Boolean(s.is_alumni), ...student(s) })),
  };

  const db = {
    calls,
    settings,
    failWith: null,
    world,
    async query(text, values = []) {
      if (/\b(INSERT|UPDATE|DELETE|MERGE|TRUNCATE|ALTER|CREATE|DROP)\b/i.test(text)) throw new Error(`write attempted: ${text}`);
      if (db.failWith) throw db.failWith;
      const kind = Object.keys(SQL_TAG).find((k) => text.startsWith(SQL_TAG[k]));
      let rows;
      if (kind) {
        for (const p of REQUIRED_PREDICATES[kind]) if (!text.includes(p)) throw new Error(`${kind} lost predicate: ${p}`);
        calls.push({ kind, values });
        rows = handlers[kind](values);
      } else if (text.includes('AS u_tid')) {
        calls.push({ kind: 'tenants', values });
        rows = world.users.filter((u) => u.id === values[0]).map((u) => {
          const s = world.student_profiles.find((x) => x.user_id === u.id);
          return { u_tid: u.tenant_id, sp_tid: s?.tenant_id, mem_tid: s?.member_tenant_id };
        });
      } else if (text.includes('FROM platform_settings')) {
        calls.push({ kind: 'settings', values });
        rows = [{ settings: db.settings }];
      } else {
        throw new Error(`unexpected statement: ${text}`);
      }
      return { rows, rowCount: rows.length };
    },
  };
  return db;
}
