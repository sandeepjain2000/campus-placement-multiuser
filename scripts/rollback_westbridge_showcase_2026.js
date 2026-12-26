/* eslint-disable no-console */
/**
 * Rolls back the 2026-12-26 Westbridge showcase seed, including the corrective
 * alias2 / plus4 reorganisation. Does not delete keep-list internships or alias2 CVs.
 * Does not recreate alias6. Owner request only.
 * Also removes the QA Test Co Westbridge approval created by the seed, showcase
 * assessment uploads, and restores the previous Data Analyst Intern assessment row.
 */
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..');
const MANIFEST_PATH = path.join(
  ROOT,
  'docs',
  'project-cortex',
  'work',
  '2026-12-26-westbridge-showcase',
  'rollback-manifest.json',
);
const TENANT_ID = '5cd8bc81-f099-4171-89d8-238d2e614d4e';
const PREFIX = 'ZZ-QA-SHOWCASE';
const ALIAS2_EMAIL = 'alias2@placementhub.online';
const ALIAS3_EMAIL = 'alias3@placementhub.online';
const PLUS4_EMAIL = 'placementhubsupport+4@gmail.com';
const ALIAS6_EMAIL = 'alias6@placementhub.online';

function readEnvFile(filename) {
  const envPath = path.join(ROOT, filename);
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    if (!line || line.trim().startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    out[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

async function main() {
  if (!fs.existsSync(MANIFEST_PATH)) throw new Error('Rollback manifest is missing.');
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const env = { ...readEnvFile('.env'), ...readEnvFile('.env.local'), ...process.env };
  const url = env.DATABASE_URL || env.SUPABASE_DATABASE_URL;
  if (!String(url || '').toLowerCase().includes('supabase')) {
    throw new Error('Refusing rollback outside the shared Supabase database.');
  }
  const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query('BEGIN');
    const alias2 = (await client.query(
      `SELECT u.id AS user_id, sp.id AS student_id FROM users u JOIN student_profiles sp ON sp.user_id = u.id WHERE u.email = $1`,
      [ALIAS2_EMAIL],
    )).rows[0];
    const plus4 = (await client.query(
      `SELECT u.id AS user_id, sp.id AS student_id FROM users u JOIN student_profiles sp ON sp.user_id = u.id WHERE u.email = $1`,
      [PLUS4_EMAIL],
    )).rows[0];
    const alias6 = (await client.query(`SELECT id FROM users WHERE email = $1`, [ALIAS6_EMAIL])).rows[0];

    const assessmentUploadIds = manifest.ids.assessmentUploads || [];
    if (assessmentUploadIds.length) {
      await client.query(`DELETE FROM employer_assessment_rows WHERE upload_id = ANY($1::uuid[])`, [assessmentUploadIds]);
      await client.query(`DELETE FROM employer_assessment_uploads WHERE id = ANY($1::uuid[])`, [assessmentUploadIds]);
    }
    const daiAssessment = manifest.previous?.daiAssessment;
    if (daiAssessment?.id) {
      await client.query(
        `UPDATE employer_assessment_rows
         SET student_profile_id = $2, application_id = $3, roll_number = $4, candidate_name = $5,
             hiring_result = $6, remarks = $7
         WHERE id = $1`,
        [
          daiAssessment.id,
          daiAssessment.student_profile_id,
          daiAssessment.application_id,
          daiAssessment.roll_number,
          daiAssessment.candidate_name,
          daiAssessment.hiring_result,
          daiAssessment.remarks || null,
        ],
      );
    }
    if (manifest.ids.qaWestbridgeApprovalId && manifest.modified?.qaWestbridgeApprovalCreated) {
      await client.query(`DELETE FROM employer_approvals WHERE id = $1 AND tenant_id = $2`, [
        manifest.ids.qaWestbridgeApprovalId,
        TENANT_ID,
      ]);
    }

    const jobIds = (manifest.ids.jobs || []).map((j) => j.id);
    const driveIds = (manifest.ids.drives || []).map((d) => d.id);
    if (jobIds.length) {
      await client.query(`DELETE FROM student_opportunity_exclusions WHERE job_id = ANY($1::uuid[])`, [jobIds]);
      await client.query(`DELETE FROM student_application_drafts WHERE job_id = ANY($1::uuid[])`, [jobIds]);
      await client.query(`DELETE FROM internship_feedback WHERE job_id = ANY($1::uuid[])`, [jobIds]);
      await client.query(`DELETE FROM internship_ppo WHERE job_id = ANY($1::uuid[])`, [jobIds]);
      await client.query(`DELETE FROM internship_supervisors WHERE job_id = ANY($1::uuid[])`, [jobIds]);
      await client.query(`DELETE FROM internship_guides WHERE job_id = ANY($1::uuid[])`, [jobIds]);
      await client.query(`DELETE FROM offers WHERE program_application_id IN (SELECT id FROM program_applications WHERE job_id = ANY($1::uuid[]))`, [jobIds]);
      await client.query(`DELETE FROM program_applications WHERE job_id = ANY($1::uuid[])`, [jobIds]);
      await client.query(`DELETE FROM job_posting_visibility WHERE job_id = ANY($1::uuid[])`, [jobIds]);
      await client.query(`DELETE FROM job_postings WHERE id = ANY($1::uuid[]) AND title LIKE $2`, [jobIds, `${PREFIX}%`]);
    }
    if (driveIds.length) {
      await client.query(`DELETE FROM student_opportunity_exclusions WHERE drive_id = ANY($1::uuid[])`, [driveIds]);
      await client.query(`DELETE FROM student_application_drafts WHERE drive_id = ANY($1::uuid[])`, [driveIds]);
      await client.query(`DELETE FROM offers WHERE drive_id = ANY($1::uuid[])`, [driveIds]);
      await client.query(`DELETE FROM applications WHERE drive_id = ANY($1::uuid[])`, [driveIds]);
      await client.query(`DELETE FROM drive_rounds WHERE drive_id = ANY($1::uuid[])`, [driveIds]);
      await client.query(`DELETE FROM placement_drives WHERE id = ANY($1::uuid[]) AND title LIKE $2`, [driveIds, `${PREFIX}%`]);
    }
    if (manifest.ids.notifications?.length) {
      await client.query(`DELETE FROM notifications WHERE id = ANY($1::uuid[])`, [manifest.ids.notifications]);
    }
    if (manifest.ids.mentorship?.length) {
      await client.query(`DELETE FROM student_mentorship_requests WHERE id = ANY($1::uuid[])`, [manifest.ids.mentorship]);
    }
    if (manifest.ids.clarifications?.length) {
      await client.query(`DELETE FROM clarification_questions WHERE id = ANY($1::uuid[])`, [manifest.ids.clarifications]);
      await client.query(`DELETE FROM clarification_batches WHERE id = ANY($1::uuid[])`, [manifest.ids.clarifications]);
    }
    if (manifest.ids.calendar?.length) {
      await client.query(`DELETE FROM college_calendar WHERE id = ANY($1::uuid[])`, [manifest.ids.calendar]);
    }
    if (manifest.ids.alias2Certification) {
      await client.query(`DELETE FROM student_certifications WHERE id = $1`, [manifest.ids.alias2Certification]);
    }
    if (manifest.ids.alias2Document) {
      await client.query(`DELETE FROM student_documents WHERE id = $1`, [manifest.ids.alias2Document]);
    }
    if (manifest.ids.alias3Certification) {
      await client.query(`DELETE FROM student_certifications WHERE id = $1`, [manifest.ids.alias3Certification]);
    }
    if (manifest.ids.plus4Certification) {
      await client.query(`DELETE FROM student_certifications WHERE id = $1`, [manifest.ids.plus4Certification]);
    }
    if (manifest.ids.plus4Document) {
      await client.query(`DELETE FROM student_documents WHERE id = $1`, [manifest.ids.plus4Document]);
    }
    if (manifest.ids.plus4CvId) {
      await client.query(`DELETE FROM student_cv_reviews WHERE student_cv_id = $1`, [manifest.ids.plus4CvId]);
      await client.query(`DELETE FROM student_cvs WHERE id = $1`, [manifest.ids.plus4CvId]);
    }
    if (manifest.ids.studentFeedback) {
      await client.query(`DELETE FROM internship_feedback WHERE id = $1 AND author_role = 'student'`, [manifest.ids.studentFeedback]);
    }

    const dai = manifest.previous?.dataAnalystIntern;
    if (dai?.applicationId && alias2?.student_id) {
      await client.query(
        `UPDATE program_applications SET student_id = $2, status = $3, is_deleted = false, updated_at = NOW() WHERE id = $1`,
        [dai.applicationId, dai.studentId || alias2.student_id, dai.status || 'selected'],
      );
      await client.query(`UPDATE offers SET student_id = $2, status = 'pending', updated_at = NOW() WHERE program_application_id = $1`, [
        dai.applicationId,
        dai.studentId || alias2.student_id,
      ]);
      await client.query(`UPDATE internship_ppo SET student_profile_id = $2, updated_at = NOW() WHERE program_application_id = $1`, [
        dai.applicationId,
        dai.studentId || alias2.student_id,
      ]);
      await client.query(
        `UPDATE internship_feedback SET student_profile_id = $2, author_user_id = CASE WHEN author_role = 'student' THEN $3 ELSE author_user_id END, updated_at = NOW()
         WHERE program_application_id = $1`,
        [dai.applicationId, dai.studentId || alias2.student_id, alias2.user_id],
      );
      await client.query(`UPDATE internship_supervisors SET student_profile_id = $2, updated_at = NOW() WHERE program_application_id = $1`, [
        dai.applicationId,
        dai.studentId || alias2.student_id,
      ]);
      await client.query(`UPDATE internship_guides SET student_profile_id = $2, updated_at = NOW() WHERE program_application_id = $1`, [
        dai.applicationId,
        dai.studentId || alias2.student_id,
      ]);
      if (manifest.previous?.dataAnalystInternNotes) {
        await client.query(`UPDATE internship_ppo SET employer_notes = $2, updated_at = NOW() WHERE program_application_id = $1`, [
          dai.applicationId,
          manifest.previous.dataAnalystInternNotes.ppoEmployerNotes,
        ]);
        await client.query(`UPDATE internship_guides SET guide_notes = $2, updated_at = NOW() WHERE program_application_id = $1`, [
          dai.applicationId,
          manifest.previous.dataAnalystInternNotes.guideNotes,
        ]);
      }
    }

    await client.query(
      `UPDATE student_profiles
       SET preferred_job_titles = $2, preferred_work_modes = $3, updated_at = NOW()
       WHERE id = $1`,
      [alias2.student_id, manifest.previous.alias2PreferredJobTitles, manifest.previous.alias2PreferredWorkModes],
    );
    if (manifest.previous.alias3PreferredJobTitles !== undefined) {
      await client.query(
        `UPDATE student_profiles
         SET preferred_job_titles = $2, preferred_work_modes = $3, updated_at = NOW()
         WHERE id = (SELECT sp.id FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.email = $1)`,
        [ALIAS3_EMAIL, manifest.previous.alias3PreferredJobTitles, manifest.previous.alias3PreferredWorkModes],
      );
    }

    const prevPlus4 = manifest.previous?.plus4;
    if (prevPlus4 && plus4) {
      await client.query(`UPDATE users SET phone = $2, updated_at = NOW() WHERE id = $1`, [plus4.user_id, prevPlus4.phone]);
      await client.query(
        `UPDATE student_profiles SET
           graduation_year = $2,
           batch_year = $3,
           joining_academic_year = $4,
           tenth_percentage = $5,
           twelfth_percentage = $6,
           resume_url = $7,
           bio = $8,
           placement_status = $9,
           preferred_job_titles = $10,
           preferred_work_modes = $11,
           preferred_locations = $12,
           updated_at = NOW()
         WHERE id = $1`,
        [
          plus4.student_id,
          prevPlus4.graduationYear,
          prevPlus4.batchYear,
          prevPlus4.joiningAcademicYear ?? null,
          prevPlus4.tenthPercentage,
          prevPlus4.twelfthPercentage,
          prevPlus4.resumeUrl,
          prevPlus4.bio,
          prevPlus4.placementStatus,
          prevPlus4.preferredJobTitles,
          prevPlus4.preferredWorkModes,
          prevPlus4.preferredLocations,
        ],
      );
      await client.query(`DELETE FROM student_education WHERE student_id = $1 AND id = $2`, [
        plus4.student_id,
        manifest.ids.plus4EducationId || null,
      ]);
      await client.query(
        `DELETE FROM program_applications WHERE student_id = $1 AND job_id IN (SELECT id FROM job_postings WHERE title = 'Data Analyst Intern') AND id <> $2`,
        [plus4.student_id, dai?.applicationId || '00000000-0000-0000-0000-000000000000'],
      );
    }

    const settingsRow = await client.query(`SELECT settings FROM tenants WHERE id = $1`, [TENANT_ID]);
    const settings = settingsRow.rows[0]?.settings || {};
    settings.discussionsThreads = manifest.previous.tenantDiscussionsThreads || [];
    await client.query(`UPDATE tenants SET settings = $1::jsonb, updated_at = NOW() WHERE id = $2`, [
      JSON.stringify(settings),
      TENANT_ID,
    ]);

    if (alias6?.id) {
      const alias6Student = (await client.query(`SELECT id FROM student_profiles WHERE user_id = $1`, [alias6.id])).rows[0];
      if (alias6Student?.id) {
        await client.query(`DELETE FROM student_profiles WHERE id = $1`, [alias6Student.id]);
      }
      await client.query(`DELETE FROM users WHERE id = $1 AND email = $2`, [alias6.id, ALIAS6_EMAIL]);
    }

    await client.query('COMMIT');
    console.log(JSON.stringify({ ok: true, rolledBack: true }));
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(String(err.message || err));
  process.exit(1);
});
