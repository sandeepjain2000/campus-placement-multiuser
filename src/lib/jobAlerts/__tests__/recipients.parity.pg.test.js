/**
 * Parity: the bulk recipient loaders must make exactly the decisions the per-student functions make.
 * Covers AC-20 (constant query count) and AC-33. Isolated Postgres only, --runInBand --forceExit.
 */
const safety = require('./helpers/mailSafety');
const { ENABLED, createSuiteDb, dropSuiteDb, openDirect } = require('./helpers/isolatedDb');
const { makeFixtures } = require('./helpers/fixtures');

jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());

const d = ENABLED ? describe : describe.skip;

d('recipient loaders match the per-student functions', () => {
  jest.setTimeout(120000);
  let suite; let direct; let f; let db; let tenant; let emp;

  beforeAll(async () => {
    suite = await createSuiteDb();
    process.env.DATABASE_URL = suite.url;
    safety.installMailSafety();
    db = require('@/lib/db');
    direct = await openDirect(suite.name);
    f = makeFixtures(direct);
    tenant = await f.tenant();
    emp = await f.employer({ tenantId: tenant });
  });
  afterAll(async () => {
    await direct.end();
    await dropSuiteDb(suite.name);
  });

  const good = (n) => `https://files.example.test/resume-${n}.pdf`;

  test('resume: active CV, archived CV, legacy profile URL, legacy documents, placeholder and demo URLs', async () => {
    const { getStudentCvApplyState, loadStudentHasResumeBulk } = require('@/lib/studentCv');
    const cases = {
      activeCv: await f.student({ tenantId: tenant, cv: 'active' }),
      archivedOnly: await f.student({ tenantId: tenant, cv: 'archived' }),
      archivedPlusLegacy: await f.student({ tenantId: tenant, cv: 'archived', resumeUrl: good(1), docs: [{ url: good(1) }] }),
      profileUrlOnly: await f.student({ tenantId: tenant, cv: 'none', resumeUrl: good(2) }),
      documentOnly: await f.student({ tenantId: tenant, cv: 'none', docs: [{ url: good(3) }] }),
      profileAndDocument: await f.student({ tenantId: tenant, cv: 'none', resumeUrl: good(4), docs: [{ url: good(4) }] }),
      profileDiffersFromDocument: await f.student({ tenantId: tenant, cv: 'none', resumeUrl: good(5), docs: [{ url: good(6) }] }),
      placeholderUrl: await f.student({ tenantId: tenant, cv: 'none', resumeUrl: 'https://campus-placement.local/r.pdf', docs: [{ url: 'https://example-bucket.local/x.pdf' }] }),
      demoUrl: await f.student({ tenantId: tenant, cv: 'none', resumeUrl: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf' }),
      nothing: await f.student({ tenantId: tenant, cv: 'none' }),
    };
    const rows = (await direct.query(`SELECT id, resume_url FROM student_profiles WHERE id = ANY($1)`, [Object.values(cases).map((c) => c.studentId)])).rows;
    const bulk = await loadStudentHasResumeBulk(rows.map((r) => ({ studentId: r.id, resumeUrl: r.resume_url })));
    const seen = {};
    for (const [name, c] of Object.entries(cases)) {
      const single = await getStudentCvApplyState(c.studentId);
      seen[name] = single.hasResume;
      expect([name, bulk.get(String(c.studentId))]).toEqual([name, single.hasResume]);
    }
    // sanity: the cases are not all the same answer
    expect(seen.activeCv).toBe(true);
    expect(seen.archivedOnly).toBe(false);
    expect(seen.nothing).toBe(false);
    expect(Object.values(seen).some(Boolean)).toBe(true);
  });

  test('placement lock: statuses, accepted offers below, at and above the college maximum, alumni never locked', async () => {
    const { getStudentPlacementApplyLock, loadStudentPlacementLocksBulk } = require('@/lib/studentApplyEligibility');
    const t2 = await f.tenant();
    await direct.query(`INSERT INTO college_settings (tenant_id, max_offers_per_student) VALUES ($1, 2)`, [t2]);
    const mk = (over) => f.student({ tenantId: tenant, ...over });
    const cases = {
      unplaced: await mk({}),
      placed: await mk({ placementStatus: 'placed' }),
      optedOut: await mk({ placementStatus: 'opted_out' }),
      higherStudies: await mk({ placementStatus: 'higher_studies' }),
      oneOfOne: await mk({}),
      twoOfTwo: await f.student({ tenantId: t2 }),
      oneOfTwo: await f.student({ tenantId: t2 }),
      alumnusAccepted: await mk({ alumni: true }),
      deletedOffer: await mk({}),
    };
    const accept = (sid, deleted = false) => direct.query(`INSERT INTO offers (student_id, status, is_deleted) VALUES ($1, 'accepted', $2)`, [sid, deleted]);
    await accept(cases.oneOfOne.studentId);
    await accept(cases.twoOfTwo.studentId); await accept(cases.twoOfTwo.studentId);
    await accept(cases.oneOfTwo.studentId);
    await accept(cases.alumnusAccepted.studentId);
    await accept(cases.deletedOffer.studentId, true);
    const profiles = (await direct.query(
      `SELECT id, placement_status, tenant_id, COALESCE(is_alumni,false) AS is_alumni FROM student_profiles WHERE id = ANY($1)`,
      [Object.values(cases).map((c) => c.studentId)],
    )).rows;
    const bulk = await loadStudentPlacementLocksBulk(profiles.map((p) => ({
      studentId: p.id, placementStatus: p.placement_status, tenantId: p.tenant_id, isAlumni: p.is_alumni,
    })), tenant);
    for (const [name, c] of Object.entries(cases)) {
      const p = profiles.find((x) => x.id === c.studentId);
      const single = await getStudentPlacementApplyLock(c.studentId, p.tenant_id);
      expect([name, bulk.get(String(c.studentId))]).toEqual([name, Boolean(single.locked)]);
    }
    expect(bulk.get(String(cases.oneOfOne.studentId))).toBe(true);
    expect(bulk.get(String(cases.oneOfTwo.studentId))).toBe(false);
    expect(bulk.get(String(cases.twoOfTwo.studentId))).toBe(true);
    expect(bulk.get(String(cases.alumnusAccepted.studentId))).toBe(false);
    expect(bulk.get(String(cases.deletedOffer.studentId))).toBe(false);
  });

  test('internship lock: selected internship locks; a selected non-internship or a soft-deleted selection does not', async () => {
    const { getStudentInternshipSelectionLock, loadStudentInternshipSelectionLocksBulk } = require('@/lib/internshipPlacementRules');
    const internshipJob = await f.posting({ employerId: emp.employerId, tenantId: tenant, jobType: 'internship', status: 'approved' });
    const projectJob = await f.posting({ employerId: emp.employerId, tenantId: tenant, jobType: 'short_project', status: 'approved' });
    const cases = {
      selected: await f.student({ tenantId: tenant }),
      selectedProject: await f.student({ tenantId: tenant }),
      softDeleted: await f.student({ tenantId: tenant }),
      appliedOnly: await f.student({ tenantId: tenant }),
      none: await f.student({ tenantId: tenant }),
    };
    const app = (sid, job, status, deleted = false) => direct.query(`INSERT INTO program_applications (student_id, job_id, status, is_deleted) VALUES ($1, $2, $3, $4)`, [sid, job, status, deleted]);
    await app(cases.selected.studentId, internshipJob, 'selected');
    await app(cases.selectedProject.studentId, projectJob, 'selected');
    await app(cases.softDeleted.studentId, internshipJob, 'selected', true);
    await app(cases.appliedOnly.studentId, internshipJob, 'applied');
    const bulk = await loadStudentInternshipSelectionLocksBulk(Object.values(cases).map((c) => c.studentId));
    for (const [name, c] of Object.entries(cases)) {
      const single = await getStudentInternshipSelectionLock(c.studentId);
      expect([name, bulk.has(String(c.studentId))]).toEqual([name, single.locked]);
      if (single.locked) expect(bulk.get(String(c.studentId))).toBe(single.selectedJobId);
    }
    expect(bulk.has(String(cases.selected.studentId))).toBe(true);
  });

  test('applications, saved drafts and Not interested follow the listing definitions', async () => {
    const { loadStudentApplicationRecordIds, loadStudentExclusionState, loadStudentsWithOpportunityRecordsBulk } = require('@/lib/studentOpportunityExclusions');
    const job = await f.posting({ employerId: emp.employerId, tenantId: tenant, jobType: 'internship', status: 'approved' });
    const cases = {
      active: await f.student({ tenantId: tenant }),
      softDeleted: await f.student({ tenantId: tenant }),
      softDeletedWithdrawn: await f.student({ tenantId: tenant }),
      draft: await f.student({ tenantId: tenant }),
      hidden: await f.student({ tenantId: tenant }),
      none: await f.student({ tenantId: tenant }),
    };
    const app = (sid, status, deleted = false) => direct.query(`INSERT INTO program_applications (student_id, job_id, status, is_deleted) VALUES ($1, $2, $3, $4)`, [sid, job, status, deleted]);
    await app(cases.active.studentId, 'applied');
    await app(cases.softDeleted.studentId, 'applied', true);
    await app(cases.softDeletedWithdrawn.studentId, 'withdrawn', true);
    await direct.query(`INSERT INTO student_application_drafts (student_id, job_id) VALUES ($1, $2)`, [cases.draft.studentId, job]);
    await direct.query(`INSERT INTO student_opportunity_exclusions (student_id, opportunity_kind, job_id) VALUES ($1, 'internship', $2)`, [cases.hidden.studentId, job]);
    const ids = Object.values(cases).map((c) => c.studentId);
    const bulk = await loadStudentsWithOpportunityRecordsBulk({ kind: 'job', opportunityId: job, studentIds: ids });
    for (const [name, c] of Object.entries(cases)) {
      const recs = await loadStudentApplicationRecordIds(c.studentId);
      const ex = await loadStudentExclusionState(c.studentId);
      const expected = recs.jobIds.has(String(job)) || ex.jobIds.has(String(job)) || ex.draftJobIds.has(String(job));
      expect([name, bulk.has(String(c.studentId))]).toEqual([name, expected]);
    }
    expect(bulk.has(String(cases.softDeleted.studentId))).toBe(false);          // soft-deleted, not withdrawn: does not count
    expect(bulk.has(String(cases.softDeletedWithdrawn.studentId))).toBe(true);  // soft-deleted and withdrawn: counts
    expect(bulk.has(String(cases.none.studentId))).toBe(false);
  });

  test('campus membership: postings use profile, member and user campus; drives use the user campus; one student matches several', async () => {
    const { selectRecipients, loadOpenOpportunity } = require('@/lib/jobAlerts/recipients');
    const { resolveStudentPlacementTenantIds } = require('@/lib/sessionTenant');
    const [A, B, C] = [await f.tenant('A'), await f.tenant('B'), await f.tenant('C')];
    const multi = await f.student({ tenantId: C, profileTenantId: A, memberTenantId: B });   // user campus C, profile A, member B
    const ids = await resolveStudentPlacementTenantIds(multi.userId, null);
    expect(new Set(ids)).toEqual(new Set([A, B, C]));
    for (const t of [A, B, C]) {
      const e = await f.employer({ tenantId: t });
      const jobId = await f.posting({ employerId: e.employerId, tenantId: t, status: 'approved' });
      const o = await loadOpenOpportunity({ kind: 'internship', opportunityId: jobId, tenantId: t });
      expect(o.ok).toBe(true);
      const r = await selectRecipients({ kind: 'internship', opportunity: o.opportunity, tenantId: t });
      expect(r.userIds).toContain(String(multi.userId));
    }
    // a drive for campus A: the drive listing uses the user's own campus (C), so the student is not a candidate there
    const eA = await f.employer({ tenantId: A });
    const driveA = await f.drive({ tenantId: A, employerId: eA.employerId, status: 'approved' });
    const oA = await loadOpenOpportunity({ kind: 'drive', opportunityId: driveA.id, tenantId: A });
    expect(oA.ok).toBe(true);
    const rA = await selectRecipients({ kind: 'drive', opportunity: oA.opportunity, tenantId: A });
    expect(rA.userIds).not.toContain(String(multi.userId));
    const eC = await f.employer({ tenantId: C });
    const driveC = await f.drive({ tenantId: C, employerId: eC.employerId, status: 'approved' });
    const oC = await loadOpenOpportunity({ kind: 'drive', opportunityId: driveC.id, tenantId: C });
    const rC = await selectRecipients({ kind: 'drive', opportunity: oC.opportunity, tenantId: C });
    expect(rC.userIds).toContain(String(multi.userId));
  });

  test('AC-20: the number of queries does not depend on the number of candidates, and 1,000 students are fast', async () => {
    const { selectRecipients, loadOpenOpportunity } = require('@/lib/jobAlerts/recipients');
    const bulkStudents = async (tenantId, count, tag) => {
      await direct.query(
        `WITH u AS (
           INSERT INTO users (tenant_id, email, password_hash, role, first_name, phone, is_active, is_verified, email_verified_at)
           SELECT $1, 'bulk-' || $3 || '-' || g || '@example.test', 'x', 'student', 'B' || g, '9000000000', true, true, NOW()
           FROM generate_series(1, $2::int) g RETURNING id, email
         ), p AS (
           INSERT INTO student_profiles (user_id, tenant_id, roll_number, department, branch, cgpa, graduation_year, is_alumni, placement_status)
           SELECT id, $1, 'R' || id, 'Computer Science', 'CSE', 8, 2027, false, 'unplaced' FROM u RETURNING id
         )
         INSERT INTO student_cvs (student_id, label, file_url, original_file_name, file_extension)
         SELECT id, 'CV', 'https://files.example.test/cv.pdf', 'cv.pdf', 'pdf' FROM p`,
        [tenantId, count, tag],
      );
    };
    const run = async (tenantId, jobId) => {
      const o = await loadOpenOpportunity({ kind: 'internship', opportunityId: jobId, tenantId });
      const spy = jest.spyOn(db, 'query');
      const t0 = Date.now();
      const r = await selectRecipients({ kind: 'internship', opportunity: o.opportunity, tenantId });
      const ms = Date.now() - t0;
      const calls = spy.mock.calls.length;
      spy.mockRestore();
      return { r, calls, ms };
    };
    const t10 = await f.tenant(); const e10 = await f.employer({ tenantId: t10 });
    const t1000 = await f.tenant(); const e1000 = await f.employer({ tenantId: t1000 });
    await bulkStudents(t10, 10, 'a');
    await bulkStudents(t1000, 1000, 'b');
    const j10 = await f.posting({ employerId: e10.employerId, tenantId: t10, status: 'approved' });
    const j1000 = await f.posting({ employerId: e1000.employerId, tenantId: t1000, status: 'approved' });
    await run(t10, j10);                    // warm-up so schema-readiness lookups are cached
    const small = await run(t10, j10);
    const large = await run(t1000, j1000);
    expect(small.r.userIds.length).toBe(10);
    expect(large.r.userIds.length).toBe(1000);
    expect(large.calls).toBe(small.calls);
    expect(large.calls).toBeLessThanOrEqual(12);
    console.info(`[job-alerts perf] selectRecipients: ${small.calls} queries for 10 students, ${large.calls} for 1000, ${large.ms} ms`);
    expect(large.ms).toBeLessThan(2000);
  });
});
