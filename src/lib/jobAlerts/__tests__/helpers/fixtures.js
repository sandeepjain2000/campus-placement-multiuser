/**
 * Synthetic fixtures for the job-alert suites. Every address ends in @example.test. Nothing here is a real account.
 * `db` is any object with query(text, params) (a direct pg client on the suite's cloned database).
 */
const { createHash } = require('crypto');

function hashEmail(email) {
  return createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex');
}

function makeFixtures(db) {
  let seq = 0;
  const n = () => (seq += 1);
  const one = async (sql, params) => (await db.query(sql, params)).rows[0];

  const f = {
    hashEmail,

    async tenant(name) {
      const i = n();
      return (await one(`INSERT INTO tenants (name, slug, is_active) VALUES ($1, $2, true) RETURNING id`, [name || `Campus ${i}`, `campus-${i}-${Date.now()}`])).id;
    },

    async collegeAdmin(tenantId) {
      const i = n();
      return (await one(
        `INSERT INTO users (tenant_id, email, password_hash, role, first_name, is_active, is_verified, email_verified_at)
         VALUES ($1, $2, 'x', 'college_admin', 'Admin', true, true, NOW()) RETURNING id`,
        [tenantId, `admin${i}@example.test`],
      )).id;
    },

    async superAdmin() {
      const i = n();
      return (await one(
        `INSERT INTO users (email, password_hash, role, first_name, is_active, is_verified, email_verified_at)
         VALUES ($1, 'x', 'super_admin', 'Super', true, true, NOW()) RETURNING id`,
        [`super${i}@example.test`],
      )).id;
    },

    async employer({ tenantId = null, approveFor = [] } = {}) {
      const i = n();
      const userId = (await one(
        `INSERT INTO users (email, password_hash, role, first_name, is_active, is_verified, email_verified_at)
         VALUES ($1, 'x', 'employer', 'Emp', true, true, NOW()) RETURNING id`,
        [`employer${i}@example.test`],
      )).id;
      const employerId = (await one(`INSERT INTO employer_profiles (user_id, company_name) VALUES ($1, $2) RETURNING id`, [userId, `Company ${i}`])).id;
      for (const t of [tenantId, ...approveFor].filter(Boolean)) await f.approveEmployer(t, employerId);
      return { userId, employerId, company: `Company ${i}` };
    },

    async approveEmployer(tenantId, employerId, status = 'approved') {
      await db.query(`INSERT INTO employer_approvals (tenant_id, employer_id, status) VALUES ($1, $2, $3)`, [tenantId, employerId, status]);
    },

    /**
     * A student (or alumnus). Defaults make a browse-ready, eligible, unlocked student.
     * cv: 'active' | 'archived' | 'none'. docs: [{ type, url, name }]
     */
    async student({
      tenantId, email, alumni = false, cgpa = 8, branch = 'CSE', department = 'Computer Science', rollNumber,
      phone = '9000000000', placementStatus = 'unplaced', backlogs = 0, graduationYear = 2027, resumeUrl = null,
      cv = 'active', docs = [], profileTenantId, memberTenantId = null, communicationEmail = null,
      active = true, emailVerified = true, profileArchived = false,
    }) {
      const i = n();
      const addr = email || `student${i}@example.test`;
      const userId = (await one(
        `INSERT INTO users (tenant_id, email, communication_email, password_hash, role, first_name, phone, is_active, is_verified, email_verified_at)
         VALUES ($1, $2, $3, 'x', 'student', $4, $5, $6, true, $7) RETURNING id`,
        [tenantId, addr, communicationEmail, `Student${i}`, phone, active, emailVerified ? new Date() : null],
      )).id;
      const studentId = (await one(
        `INSERT INTO student_profiles (user_id, tenant_id, member_tenant_id, roll_number, department, branch, cgpa, backlogs_active,
                                       graduation_year, is_alumni, placement_status, resume_url, archived_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
        [userId, profileTenantId === undefined ? tenantId : profileTenantId, memberTenantId, rollNumber ?? `R${i}`, department, branch, cgpa, backlogs,
          graduationYear, alumni, placementStatus, resumeUrl, profileArchived ? new Date() : null],
      )).id;
      if (cv === 'active' || cv === 'archived') {
        await db.query(
          `INSERT INTO student_cvs (student_id, label, file_url, original_file_name, file_extension, archived_at)
           VALUES ($1, 'My CV', $2, 'cv.pdf', 'pdf', $3)`,
          [studentId, `https://files.example.test/cv-${i}.pdf`, cv === 'archived' ? new Date() : null],
        );
      }
      for (const d of docs) {
        await db.query(
          `INSERT INTO student_documents (student_id, document_type, document_name, file_url, uploaded_at)
           VALUES ($1, $2, $3, $4, NOW())`,
          [studentId, d.type || 'resume', d.name || 'resume.pdf', d.url],
        );
      }
      return { userId, studentId, email: addr };
    },

    /** Opt-in plus owner-confirmed pilot marker for the exact current login address. */
    async pilot(userId, { enabled = true, confirmedBy = null, hashOf = null } = {}) {
      const email = hashOf || (await one(`SELECT email FROM users WHERE id = $1`, [userId])).email;
      await db.query(
        `INSERT INTO job_alert_user_prefs (user_id, email_enabled, pilot_confirmed_at, pilot_confirmed_by, pilot_email_hash)
         VALUES ($1, $2, NOW(), $3, $4)
         ON CONFLICT (user_id) DO UPDATE SET email_enabled = EXCLUDED.email_enabled, pilot_confirmed_at = NOW(),
           pilot_confirmed_by = EXCLUDED.pilot_confirmed_by, pilot_email_hash = EXCLUDED.pilot_email_hash`,
        [userId, enabled, confirmedBy, hashEmail(email)],
      );
    },

    /** A published posting visible to a campus, with a given college status. */
    async posting({
      employerId, tenantId, jobType = 'internship', status = 'pending', title, minCgpa = null, maxBacklogs = null,
      branches = null, batchYear = null, deadline = null, publishedAt = new Date(), jpStatus = 'published',
    }) {
      const i = n();
      const jobId = (await one(
        `INSERT INTO job_postings (employer_id, title, job_type, status, is_visible, published_at, min_cgpa, max_backlogs,
                                   eligible_branches, batch_year, application_deadline)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [employerId, title || `Posting ${i}`, jobType, jpStatus, jpStatus === 'published', publishedAt, minCgpa, maxBacklogs, branches, batchYear, deadline],
      )).id;
      if (tenantId) await f.visibility(jobId, tenantId, status);
      return jobId;
    },

    async visibility(jobId, tenantId, status = 'pending') {
      await db.query(
        `INSERT INTO job_posting_visibility (job_id, tenant_id, college_status, approved_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (job_id, tenant_id) DO UPDATE SET college_status = EXCLUDED.college_status, approved_at = EXCLUDED.approved_at`,
        [jobId, tenantId, status, status === 'approved' ? new Date() : null],
      );
    },

    /** What the college approval does to the visibility row (pending to approved), with the same approved_at behaviour. */
    async approve(jobId, tenantId) {
      return one(
        `UPDATE job_posting_visibility SET college_status = 'approved', approved_at = NOW()
         WHERE job_id = $1 AND tenant_id = $2 RETURNING approved_at`,
        [jobId, tenantId],
      );
    },

    async removeCampus(jobId, tenantId) {
      await db.query(`DELETE FROM job_posting_visibility WHERE job_id = $1 AND tenant_id = $2`, [jobId, tenantId]);
    },

    async drive({ tenantId, employerId, status = 'requested', title, daysAhead = 30, minCgpa = null }) {
      const i = n();
      return (await one(
        `INSERT INTO placement_drives (tenant_id, employer_id, title, drive_type, drive_date, status, min_cgpa, approved_at)
         VALUES ($1, $2, $3, 'on_campus', (CURRENT_DATE + $4::int), $5, $6, $7) RETURNING id, approved_at`,
        [tenantId, employerId, title || `Drive ${i}`, daysAhead, status, minCgpa, status === 'approved' ? new Date() : null],
      ));
    },

    async approveDrive(driveId) {
      return one(`UPDATE placement_drives SET status = 'approved', approved_at = NOW() WHERE id = $1 RETURNING approved_at`, [driveId]);
    },

    async setMode(tenantId, mode, hooks) {
      const { setCampusMode } = require('@/lib/jobAlerts/activation');
      return setCampusMode({ tenantId, mode }, hooks);
    },

    async setPlatformEmailSwitch(on) {
      await db.query(
        `UPDATE platform_settings SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{jobAlertEmailEnabled}', $1::jsonb) WHERE id = 1`,
        [on ? 'true' : 'false'],
      );
      const r = await db.query(`SELECT 1 FROM platform_settings WHERE id = 1`);
      if (!r.rowCount) await db.query(`INSERT INTO platform_settings (id, settings) VALUES (1, jsonb_build_object('jobAlertEmailEnabled', $1::boolean))`, [on]);
    },

    async count(sql, params = []) {
      return (await one(sql, params)).n;
    },
  };
  return f;
}

module.exports = { makeFixtures, hashEmail };
