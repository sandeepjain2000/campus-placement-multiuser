/**
 * Shared in-memory "database" for the draft and parity route tests.
 *
 * It answers the SQL the two apply routes and the draft library send, and it HONOURS the clauses
 * that matter for access control (tenant match, college approval, employer approval, soft-delete),
 * so a test fails if the draft code leaves one out. It is not PostgreSQL; the real SQL is checked
 * separately on a real database.
 */

const T1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const T2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const EMP = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
const EMP2 = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
const USER_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const OTHER_USER_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
const STUDENT_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const OTHER_STUDENT_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
const DRIVE_ID = '11111111-1111-4111-8111-111111111111';
const JOB_ID = '22222222-2222-4222-8222-222222222222';
const CV_ID = '33333333-3333-4333-8333-333333333333';
const CV_ID_2 = '44444444-4444-4444-8444-444444444444';

function createWorld(over = {}) {
  const world = {
    userId: USER_ID,
    studentId: STUDENT_ID,
    sessionTenantId: T1,
    tenantIds: [T1],
    isAlumni: false,
    archived: false,
    drives: {
      [DRIVE_ID]: {
        id: DRIVE_ID,
        tenant_id: T1,
        employer_id: EMP,
        status: 'approved',
        is_deleted: false,
        drive_date: '2099-01-01',
      },
    },
    jobs: {
      [JOB_ID]: {
        id: JOB_ID,
        job_type: 'internship',
        status: 'published',
        title: 'Intern',
        company_name: 'Acme',
        employer_id: EMP,
        is_deleted: false,
        visibility: { [T1]: { college_status: 'approved' } },
        employerApproved: { [T1]: true },
      },
    },
    tieUps: new Set([`${T1}:${EMP}`]),
    cvs: new Set([CV_ID, CV_ID_2]),
    applications: [],
    programApplications: [],
    drafts: [],
    // Set to an error code (for example '42P01') to make draft statements fail.
    draftTableError: null,
    log: [],
  };
  return Object.assign(world, over);
}

/** @param {ReturnType<typeof createWorld>} world */
function makeQuery(world) {
  return async function fakeQuery(sql, params = []) {
    const text = String(sql);
    const rows = (r) => ({ rows: r, rowCount: r.length });
    world.log.push(text.replace(/\s+/g, ' ').trim().slice(0, 80));

    // ---- draft table
    if (text.includes('student_application_drafts')) {
      if (world.draftTableError) {
        const err = new Error('relation "student_application_drafts" does not exist');
        err.code = world.draftTableError;
        throw err;
      }
      if (text.includes('INSERT INTO student_application_drafts')) {
        const isDrive = text.includes('drive_id, student_cv_id');
        const [studentId, openingId, cvId, location] = params;
        const key = isDrive ? 'drive_id' : 'job_id';
        let d = world.drafts.find((x) => x.student_id === studentId && x[key] === openingId);
        if (d) {
          d.student_cv_id = cvId ?? null;
          if (isDrive) d.location_preference = location ?? null;
          d.updated_at = new Date();
        } else {
          d = {
            id: `ffffffff-ffff-4fff-8fff-${String(world.drafts.length + 1).padStart(12, '0')}`,
            student_id: studentId,
            drive_id: isDrive ? openingId : null,
            job_id: isDrive ? null : openingId,
            student_cv_id: cvId ?? null,
            location_preference: isDrive ? location ?? null : null,
            updated_at: new Date(),
          };
          world.drafts.push(d);
        }
        return rows([{ id: d.id, updated_at: d.updated_at }]);
      }
      if (text.includes('DELETE FROM student_application_drafts d')) {
        const [draftId, userId] = params;
        const profile = userId === USER_ID ? STUDENT_ID : userId === OTHER_USER_ID ? OTHER_STUDENT_ID : null;
        const idx = world.drafts.findIndex((x) => x.id === draftId && x.student_id === profile);
        if (idx < 0) return rows([]);
        const [gone] = world.drafts.splice(idx, 1);
        return rows([{ id: gone.id }]);
      }
      if (text.includes('DELETE FROM student_application_drafts')) {
        const isDrive = text.includes('drive_id');
        const [studentId, openingId] = params;
        world.drafts = world.drafts.filter(
          (x) => !(x.student_id === studentId && (isDrive ? x.drive_id : x.job_id) === openingId),
        );
        return rows([]);
      }
    }

    // ---- drive opening lookup used by Save draft (tenant must match the student's tenants)
    if (text.includes('FROM placement_drives d') && text.includes('ANY($2::uuid[])') && !text.includes('CROSS JOIN')) {
      const d = world.drives[params[0]];
      const tenants = params[1] || [];
      const deletedFilter = text.includes('is_deleted');
      if (!d || (deletedFilter && d.is_deleted) || !tenants.includes(d.tenant_id)) return rows([]);
      return rows([{ id: d.id, employer_id: d.employer_id, tenant_id: d.tenant_id, status: d.status }]);
    }

    // ---- drive submit route
    if (text.includes('SELECT tenant_id FROM student_profiles')) {
      return rows([{ tenant_id: world.tenantIds[0] }]);
    }
    if (text.includes('CROSS JOIN student_profiles')) {
      const d = world.drives[params[0]];
      if (!d || d.is_deleted) return rows([]);
      return rows([
        {
          id: d.id,
          drive_date: d.drive_date,
          employer_id: d.employer_id,
          drive_status: d.status,
          tenant_id: world.tenantIds[0],
          student_cgpa: 8,
        },
      ]);
    }
    if (text.includes('FROM applications') && text.includes('WHERE student_id')) {
      const [studentId, driveId] = params;
      const a = world.applications.find((x) => x.student_id === studentId && x.drive_id === driveId);
      if (!a) return rows([]);
      return rows([{ status: a.status, is_deleted: Boolean(a.is_deleted) }]);
    }
    if (text.includes('INSERT INTO applications')) {
      const [studentId, driveId, , status] = params;
      const existing = world.applications.find((x) => x.student_id === studentId && x.drive_id === driveId);
      if (existing) {
        if (existing.status === 'withdrawn') return rows([]);
        existing.is_deleted = false;
        return rows([{ id: existing.id }]);
      }
      const app = { id: `app-${world.applications.length + 1}`, student_id: studentId, drive_id: driveId, status, is_deleted: false };
      world.applications.push(app);
      return rows([{ id: app.id }]);
    }

    // ---- program opening lookup (submit route and Save draft share these joins)
    if (text.includes('INNER JOIN job_posting_visibility jpv') && text.includes('INNER JOIN employer_approvals ea')) {
      const [jobId, ...tenants] = params;
      const j = world.jobs[jobId];
      if (!j) return rows([]);
      if (text.includes('is_deleted') && j.is_deleted) return rows([]);
      const needCollege = text.includes("jpv.college_status = 'approved'");
      const needEmployer = text.includes("ea.status = 'approved'");
      const ok = tenants.some(
        (t) =>
          j.visibility[t] &&
          (!needCollege || j.visibility[t].college_status === 'approved') &&
          (!needEmployer || j.employerApproved[t]),
      );
      if (!ok) return rows([]);
      return rows([
        {
          id: j.id,
          job_type: j.job_type,
          status: j.status,
          title: j.title,
          company_name: j.company_name,
          min_cgpa: null,
          max_backlogs: null,
          eligible_branches: null,
          batch_year: null,
          application_deadline: null,
        },
      ]);
    }
    if (text.includes('SELECT jp.employer_id, jpv.tenant_id')) {
      const j = world.jobs[params[0]];
      const tenants = params[1] || [];
      const t = j && tenants.find((x) => j.visibility[x]);
      return j && t ? rows([{ employer_id: j.employer_id, tenant_id: t }]) : rows([]);
    }
    if (/FROM program_applications\s+WHERE student_id/.test(text)) {
      const [studentId, jobId] = params;
      const a = world.programApplications.find((x) => x.student_id === studentId && x.job_id === jobId);
      if (!a) return rows([]);
      return rows([{ id: a.id, status: a.status, is_deleted: Boolean(a.is_deleted) }]);
    }
    // Rows with employer_withdrawn: true stand for an employer-withdrawn candidate (may reapply).
    if (/FROM program_applications pa\s+LEFT JOIN job_postings jp/.test(text)) {
      const [studentId, jobId] = params;
      const a = world.programApplications.find((x) => x.student_id === studentId && x.job_id === jobId);
      if (!a) return rows([]);
      const canReapply = a.status === 'withdrawn' && Boolean(a.employer_withdrawn);
      return rows([
        { id: a.id, status: a.status, is_deleted: Boolean(a.is_deleted), employer_withdrawn: canReapply, can_reapply: canReapply },
      ]);
    }
    if (text.includes('UPDATE program_applications pa')) {
      const [studentId, jobId] = params;
      const placeholders = new Set(text.match(/\$\d+/g));
      if (placeholders.size !== params.length) throw new Error('bind parameter count mismatch');
      const a = world.programApplications.find((x) => x.student_id === studentId && x.job_id === jobId);
      if (!a || a.status !== 'withdrawn' || !a.employer_withdrawn) return rows([]);
      const cvParam = text.match(/student_cv_id = COALESCE\(\$(\d+)::uuid, pa\.student_cv_id\)/);
      if (cvParam) a.student_cv_id = params[Number(cvParam[1]) - 1] ?? a.student_cv_id;
      Object.assign(a, { status: 'applied', employer_withdrawn: false, is_deleted: false });
      return rows([{ id: a.id, status: a.status }]);
    }
    if (text.includes('INSERT INTO program_applications')) {
      const [studentId, jobId, status, , cvId] = params;
      const app = {
        id: `pa-${world.programApplications.length + 1}`, student_id: studentId, job_id: jobId, status, is_deleted: false,
        student_cv_id: cvId ?? null,
      };
      world.programApplications.push(app);
      return rows([{ id: app.id, status }]);
    }
    if (text.includes('FROM employer_assessment_rows')) return rows([]);

    return rows([{ title: 'Opening', company_name: 'Acme' }]);
  };
}

function makeSession(world, role = 'student') {
  return {
    user: {
      id: role === 'student' ? world.userId : 'employer-user',
      role,
      name: 'Asha K',
      email: 'asha@example.test',
      tenantId: world.sessionTenantId,
      isAlumni: world.isAlumni,
    },
  };
}

module.exports = {
  T1, T2, EMP, EMP2, USER_ID, OTHER_USER_ID, STUDENT_ID, OTHER_STUDENT_ID,
  DRIVE_ID, JOB_ID, CV_ID, CV_ID_2,
  createWorld, makeQuery, makeSession,
};
