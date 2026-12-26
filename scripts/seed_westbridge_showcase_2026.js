/* eslint-disable no-console */
/**
 * Idempotent Westbridge showcase seed for the shared Vercel/local database.
 * Does not send mail. Does not create accounts. Does not touch AWS or core accounts.
 * Corrective layout (2026-12-26): alias2 is the unrestricted campus student;
 * placementhubsupport+4 is the locked / FCFS / placed campus student; alias6 is removed.
 * Second Westbridge employer QA Test Co is requested and approved so cross-employer
 * FCFS Unavailable has rows. Assessment CSVs are written under the showcase folder
 * and applied as employer_assessment_* rows. Does not use placementhubsupport@.
 * Campus/alumni eligibility is preserved: alumni are not placed on internships or
 * drives, and campus students are not placed on alumni full-time jobs.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..');
const MANIFEST_DIR = path.join(
  ROOT,
  'docs',
  'project-cortex',
  'work',
  '2026-12-26-westbridge-showcase',
);
const MANIFEST_PATH = path.join(MANIFEST_DIR, 'rollback-manifest.json');

const TENANT_ID = '5cd8bc81-f099-4171-89d8-238d2e614d4e';
const ALIAS2_EMAIL = 'alias2@placementhub.online';
const ALIAS3_EMAIL = 'alias3@placementhub.online';
const ALIAS4_EMAIL = 'alias4@placementhub.online';
const ALIAS6_EMAIL = 'alias6@placementhub.online';
const PLUS4_EMAIL = 'placementhubsupport+4@gmail.com';
const SECOND_EMPLOYER_EMAIL = 'cleandesk399@mail.bu.app';
const DAI_UPLOAD_ID = '8d44a8b0-3b9e-4c08-96de-ed75dfc0450b';
const DAI_ASSESS_ROW_ID = '82e0b05a-da8b-42fd-af1e-3a6b92faf40d';
const PREFIX = 'ZZ-QA-SHOWCASE';
const CSV_DIR = path.join(MANIFEST_DIR, 'csv');
const ASSESSMENT_CSV_HEADERS = [
  'student_system_id',
  'college_roll_no',
  'placement_drive_id',
  'job_id',
  'tenant_id',
  'college_id',
  'employer_id',
  'candidate_name',
  'hiring_result',
  'remarks',
];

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

function loadEnv() {
  return { ...readEnvFile('.env'), ...readEnvFile('.env.local'), ...process.env };
}

function stableId(name) {
  const hex = crypto.createHash('sha1').update(`westbridge-showcase-2026-12-26:${name}`).digest('hex');
  const variant = ((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}

function assertSharedTestDatabase(url) {
  const lower = String(url || '').toLowerCase();
  if (!lower) throw new Error('DATABASE_URL is required.');
  if (lower.includes('amazonaws.com') || lower.includes('app.placementhub.online')) {
    throw new Error('Refusing to write: this URL looks like AWS, not the shared Vercel database.');
  }
  if (!lower.includes('supabase')) {
    throw new Error('Refusing to write: expected the shared Supabase database used by Vercel.');
  }
}

async function one(client, sql, params = []) {
  const res = await client.query(sql, params);
  return res.rows[0] || null;
}

async function upsertJob(client, job) {
  await client.query(
    `INSERT INTO job_postings (
        id, employer_id, title, description, job_type, category, locations,
        salary_min, salary_max, salary_currency, eligible_branches, min_cgpa, max_backlogs,
        batch_year, skills_required, vacancies, status, application_deadline, academic_year_id,
        is_deleted, work_mode, is_visible, published_at, additional_info,
        internship_start_date, internship_end_date, created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,'INR',$10,$11,0,$12,$13,$14,$15::varchar,$16,$17,
        false,$18,$19, CASE WHEN $15::varchar = 'published' THEN NOW() ELSE NULL END, $20, $21, $22, NOW(), NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        job_type = EXCLUDED.job_type,
        category = EXCLUDED.category,
        locations = EXCLUDED.locations,
        salary_min = EXCLUDED.salary_min,
        salary_max = EXCLUDED.salary_max,
        eligible_branches = EXCLUDED.eligible_branches,
        min_cgpa = EXCLUDED.min_cgpa,
        batch_year = EXCLUDED.batch_year,
        skills_required = EXCLUDED.skills_required,
        vacancies = EXCLUDED.vacancies,
        status = EXCLUDED.status,
        application_deadline = EXCLUDED.application_deadline,
        work_mode = EXCLUDED.work_mode,
        is_visible = EXCLUDED.is_visible,
        additional_info = EXCLUDED.additional_info,
        internship_start_date = EXCLUDED.internship_start_date,
        internship_end_date = EXCLUDED.internship_end_date,
        is_deleted = false,
        updated_at = NOW()`,
    [
      job.id,
      job.employerId,
      job.title,
      job.description,
      job.jobType,
      job.category,
      job.locations,
      job.salaryMin,
      job.salaryMax,
      job.branches,
      job.minCgpa,
      job.batchYear,
      job.skills,
      job.vacancies,
      job.status,
      job.deadline,
      job.academicYearId,
      job.workMode,
      job.status === 'published',
      job.additionalInfo,
      job.internStart || null,
      job.internEnd || null,
    ],
  );
  await client.query(
    `INSERT INTO job_posting_visibility (job_id, tenant_id, college_status, approved_by, approved_at, rejection_reason)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (job_id, tenant_id) DO UPDATE SET
       college_status = EXCLUDED.college_status,
       approved_by = EXCLUDED.approved_by,
       approved_at = EXCLUDED.approved_at,
       rejection_reason = EXCLUDED.rejection_reason`,
    [
      job.id,
      TENANT_ID,
      job.collegeStatus,
      job.collegeStatus === 'approved' ? job.approvedBy : null,
      job.collegeStatus === 'approved' ? new Date() : null,
      job.collegeStatus === 'rejected' ? 'Showcase rejected visibility example' : null,
    ],
  );
}

async function upsertDrive(client, drive) {
  await client.query(
    `INSERT INTO placement_drives (
        id, tenant_id, employer_id, title, description, drive_type, drive_date, start_time, end_time,
        venue, status, academic_year_id, min_cgpa, batch_year, job_type, salary_min, salary_max,
        salary_currency, eligible_branches, max_backlogs, skills_required, application_deadline,
        locations, is_deleted, approved_by, approved_at, created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,'09:30','17:00',$8,$9,$10,$11,$12,'full_time',$13,$14,'INR',$15,0,$16,$17,$18,
        false,$19,$20,NOW(),NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        drive_type = EXCLUDED.drive_type,
        drive_date = EXCLUDED.drive_date,
        venue = EXCLUDED.venue,
        status = EXCLUDED.status,
        min_cgpa = EXCLUDED.min_cgpa,
        batch_year = EXCLUDED.batch_year,
        salary_min = EXCLUDED.salary_min,
        salary_max = EXCLUDED.salary_max,
        application_deadline = EXCLUDED.application_deadline,
        locations = EXCLUDED.locations,
        is_deleted = false,
        approved_by = EXCLUDED.approved_by,
        approved_at = EXCLUDED.approved_at,
        updated_at = NOW()`,
    [
      drive.id,
      TENANT_ID,
      drive.employerId,
      drive.title,
      drive.description,
      drive.driveType,
      drive.driveDate,
      drive.venue,
      drive.status,
      drive.academicYearId,
      drive.minCgpa,
      drive.batchYear,
      drive.salaryMin,
      drive.salaryMax,
      drive.branches,
      drive.skills,
      drive.deadline,
      drive.locations,
      ['approved', 'scheduled', 'completed'].includes(drive.status) ? drive.approvedBy : null,
      ['approved', 'scheduled', 'completed'].includes(drive.status) ? new Date() : null,
    ],
  );
}

async function upsertDriveRound(client, round) {
  const existing = await one(
    client,
    `SELECT id FROM drive_rounds WHERE drive_id = $1 AND round_number = $2`,
    [round.driveId, round.roundNumber],
  );
  if (existing) {
    await client.query(
      `UPDATE drive_rounds SET title=$2, round_type=$3, start_time=$4, venue=$5, status=$6 WHERE id=$1`,
      [existing.id, round.title, round.roundType, round.startTime, round.venue, round.status],
    );
    return existing.id;
  }
  const id = round.id;
  await client.query(
    `INSERT INTO drive_rounds (id, drive_id, round_number, round_type, title, start_time, venue, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, round.driveId, round.roundNumber, round.roundType, round.title, round.startTime, round.venue, round.status],
  );
  return id;
}

async function upsertProgramApp(client, app) {
  await client.query(
    `INSERT INTO program_applications (id, student_id, job_id, status, notes, student_cv_id, is_deleted, applied_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,false,NOW(),NOW())
     ON CONFLICT (student_id, job_id) DO UPDATE SET
       status = EXCLUDED.status,
       notes = EXCLUDED.notes,
       student_cv_id = COALESCE(program_applications.student_cv_id, EXCLUDED.student_cv_id),
       is_deleted = false,
       updated_at = NOW()`,
    [app.id, app.studentId, app.jobId, app.status, app.notes || null, app.cvId || null],
  );
}

async function upsertDriveApp(client, app) {
  await client.query(
    `INSERT INTO applications (id, student_id, drive_id, status, current_round, withdrawal_reason, notes, student_cv_id, is_deleted, applied_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,NOW(),NOW())
     ON CONFLICT (student_id, drive_id) DO UPDATE SET
       status = EXCLUDED.status,
       current_round = EXCLUDED.current_round,
       withdrawal_reason = EXCLUDED.withdrawal_reason,
       notes = EXCLUDED.notes,
       student_cv_id = COALESCE(applications.student_cv_id, EXCLUDED.student_cv_id),
       is_deleted = false,
       updated_at = NOW()`,
    [
      app.id,
      app.studentId,
      app.driveId,
      app.status,
      app.round || 0,
      app.withdrawalReason || null,
      app.notes || null,
      app.cvId || null,
    ],
  );
}

function csvEscape(value) {
  const text = String(value ?? '');
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function writeAssessmentCsv(fileName, rows) {
  fs.mkdirSync(CSV_DIR, { recursive: true });
  const lines = [ASSESSMENT_CSV_HEADERS.join(',')];
  for (const row of rows) {
    lines.push(ASSESSMENT_CSV_HEADERS.map((key) => csvEscape(row[key])).join(','));
  }
  const filePath = path.join(CSV_DIR, fileName);
  fs.writeFileSync(filePath, `${lines.join('\n')}\n`);
  return filePath;
}

function applicationStatusFromHiringResult(hiringResult) {
  const value = String(hiringResult || '').trim().toLowerCase();
  if (value === 'select') return 'selected';
  if (value === 'shortlist') return 'shortlisted';
  if (value === 'reject') return 'rejected';
  return null;
}

async function upsertAssessmentUpload(client, upload) {
  await client.query(
    `INSERT INTO employer_assessment_uploads (
        id, employer_id, tenant_id, drive_id, job_id, uploaded_by, original_file_name, s3_key,
        total_rows, accepted_rows, rejected_rows, is_deleted, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,false,COALESCE($11::timestamp, NOW()))
      ON CONFLICT (id) DO UPDATE SET
        employer_id = EXCLUDED.employer_id,
        tenant_id = EXCLUDED.tenant_id,
        drive_id = EXCLUDED.drive_id,
        job_id = EXCLUDED.job_id,
        uploaded_by = EXCLUDED.uploaded_by,
        original_file_name = EXCLUDED.original_file_name,
        s3_key = EXCLUDED.s3_key,
        total_rows = EXCLUDED.total_rows,
        accepted_rows = EXCLUDED.accepted_rows,
        rejected_rows = 0,
        is_deleted = false,
        created_at = EXCLUDED.created_at`,
    [
      upload.id,
      upload.employerId,
      TENANT_ID,
      upload.driveId || null,
      upload.jobId || null,
      upload.uploadedBy || null,
      upload.fileName,
      upload.s3Key || `showcase/westbridge-2026/${upload.fileName}`,
      upload.rowCount,
      upload.rowCount,
      upload.createdAt || null,
    ],
  );
}

async function upsertAssessmentRow(client, row) {
  await client.query(
    `INSERT INTO employer_assessment_rows (
        id, upload_id, student_profile_id, application_id, roll_number, is_unregistered_student,
        hiring_result, remarks, candidate_name
      ) VALUES ($1,$2,$3,$4,$5,false,$6,$7,$8)
      ON CONFLICT (upload_id, student_profile_id) DO UPDATE SET
        application_id = EXCLUDED.application_id,
        roll_number = EXCLUDED.roll_number,
        is_unregistered_student = false,
        hiring_result = EXCLUDED.hiring_result,
        remarks = EXCLUDED.remarks,
        candidate_name = EXCLUDED.candidate_name`,
    [
      row.id,
      row.uploadId,
      row.studentId,
      row.applicationId || null,
      row.rollNumber,
      row.hiringResult || null,
      row.remarks || null,
      row.candidateName,
    ],
  );
  const nextStatus = applicationStatusFromHiringResult(row.hiringResult);
  if (!nextStatus || !row.applicationId) return;
  if (row.driveId) {
    await client.query(
      `UPDATE applications SET status = $2, updated_at = NOW()
       WHERE id = $1 AND COALESCE(is_deleted,false)=false`,
      [row.applicationId, nextStatus],
    );
  } else {
    await client.query(
      `UPDATE program_applications SET status = $2, updated_at = NOW()
       WHERE id = $1 AND COALESCE(is_deleted,false)=false`,
      [row.applicationId, nextStatus],
    );
  }
}

async function upsertDraft(client, draft) {
  if (draft.driveId) {
    await client.query(
      `INSERT INTO student_application_drafts (id, student_id, drive_id, student_cv_id, location_preference)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (student_id, drive_id) DO UPDATE SET
         student_cv_id = EXCLUDED.student_cv_id,
         location_preference = EXCLUDED.location_preference,
         updated_at = NOW()`,
      [draft.id, draft.studentId, draft.driveId, draft.cvId, draft.location || null],
    );
    return;
  }
  await client.query(
    `INSERT INTO student_application_drafts (id, student_id, job_id, student_cv_id)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (student_id, job_id) DO UPDATE SET
       student_cv_id = EXCLUDED.student_cv_id,
       updated_at = NOW()`,
    [draft.id, draft.studentId, draft.jobId, draft.cvId],
  );
}

async function upsertExclusion(client, row) {
  await client.query(
    `INSERT INTO student_opportunity_exclusions (id, student_id, opportunity_kind, drive_id, job_id)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (id) DO UPDATE SET
       student_id = EXCLUDED.student_id,
       opportunity_kind = EXCLUDED.opportunity_kind,
       drive_id = EXCLUDED.drive_id,
       job_id = EXCLUDED.job_id`,
    [row.id, row.studentId, row.kind, row.driveId || null, row.jobId || null],
  );
}

async function upsertOffer(client, offer) {
  await client.query(
    `INSERT INTO offers (
        id, application_id, program_application_id, student_id, employer_id, drive_id, job_title,
        salary, salary_currency, joining_date, location, status, deadline, offer_kind,
        accepted_at, rejected_at, rejection_reason, is_deleted, created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,'INR',$9,$10,$11,$12,$13,$14,$15,$16,false,NOW(),NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        application_id = EXCLUDED.application_id,
        program_application_id = EXCLUDED.program_application_id,
        student_id = EXCLUDED.student_id,
        drive_id = EXCLUDED.drive_id,
        job_title = EXCLUDED.job_title,
        status = EXCLUDED.status,
        deadline = EXCLUDED.deadline,
        accepted_at = EXCLUDED.accepted_at,
        rejected_at = EXCLUDED.rejected_at,
        rejection_reason = EXCLUDED.rejection_reason,
        is_deleted = false,
        updated_at = NOW()`,
    [
      offer.id,
      offer.applicationId || null,
      offer.programApplicationId || null,
      offer.studentId,
      offer.employerId,
      offer.driveId || null,
      offer.jobTitle,
      offer.salary,
      offer.joiningDate,
      offer.location,
      offer.status,
      offer.deadline,
      offer.offerKind,
      offer.status === 'accepted' ? offer.acceptedAt || new Date() : null,
      offer.status === 'rejected' ? new Date() : null,
      offer.status === 'rejected' ? 'Showcase declined offer' : null,
    ],
  );
}

async function upsertNotification(client, row) {
  const existing = await one(client, `SELECT id FROM notifications WHERE id = $1`, [row.id]);
  if (existing) {
    await client.query(
      `UPDATE notifications SET user_id=$2, title=$3, message=$4, type=$5, link=$6, is_read=$7, is_starred=$8, deleted_at=NULL WHERE id=$1`,
      [row.id, row.userId, row.title, row.message, row.type, row.link, row.isRead, row.starred],
    );
    return;
  }
  await client.query(
    `INSERT INTO notifications (id, user_id, title, message, type, link, is_read, is_starred)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [row.id, row.userId, row.title, row.message, row.type, row.link, row.isRead, row.starred],
  );
}

function campusJob(partial) {
  return {
    employerId: partial.employerId,
    academicYearId: partial.academicYearId,
    approvedBy: partial.approvedBy,
    description: partial.description || `${partial.title} synthetic showcase listing for Westbridge manual testing.`,
    category: partial.category || 'Engineering',
    locations: partial.locations || ['Pune', 'Bengaluru'],
    salaryMin: partial.salaryMin ?? 15000,
    salaryMax: partial.salaryMax ?? 25000,
    branches: partial.branches || null,
    minCgpa: partial.minCgpa ?? 6.5,
    batchYear: partial.batchYear ?? 2026,
    skills: partial.skills || ['Communication', 'Problem solving'],
    vacancies: partial.vacancies ?? 3,
    status: partial.status || 'published',
    deadline: partial.deadline || '2027-03-20T18:30:00.000Z',
    workMode: partial.workMode || 'hybrid',
    additionalInfo: 'Synthetic showcase data. Safe to leave in the Vercel testing database.',
    collegeStatus: partial.collegeStatus || 'approved',
    internStart: partial.internStart || null,
    internEnd: partial.internEnd || null,
    ...partial,
  };
}

async function reassignStudentRows(client, fromStudentId, toStudentId, toCvId) {
  if (!fromStudentId || fromStudentId === toStudentId) return;
  await client.query(`UPDATE program_applications SET student_id = $2, student_cv_id = COALESCE($3, student_cv_id), updated_at = NOW() WHERE student_id = $1`, [
    fromStudentId,
    toStudentId,
    toCvId,
  ]);
  await client.query(`UPDATE applications SET student_id = $2, student_cv_id = COALESCE($3, student_cv_id), updated_at = NOW() WHERE student_id = $1`, [
    fromStudentId,
    toStudentId,
    toCvId,
  ]);
  await client.query(`UPDATE student_application_drafts SET student_id = $2, student_cv_id = COALESCE($3, student_cv_id), updated_at = NOW() WHERE student_id = $1`, [
    fromStudentId,
    toStudentId,
    toCvId,
  ]);
  await client.query(`UPDATE student_opportunity_exclusions SET student_id = $2 WHERE student_id = $1`, [fromStudentId, toStudentId]);
  await client.query(`UPDATE offers SET student_id = $2, updated_at = NOW() WHERE student_id = $1`, [fromStudentId, toStudentId]);
}

async function moveInternshipBundle(client, programApplicationId, toStudentId, toUserId) {
  await client.query(`UPDATE program_applications SET student_id = $2, updated_at = NOW() WHERE id = $1`, [
    programApplicationId,
    toStudentId,
  ]);
  await client.query(`UPDATE offers SET student_id = $2, updated_at = NOW() WHERE program_application_id = $1`, [
    programApplicationId,
    toStudentId,
  ]);
  await client.query(`UPDATE internship_ppo SET student_profile_id = $2, updated_at = NOW() WHERE program_application_id = $1`, [
    programApplicationId,
    toStudentId,
  ]);
  await client.query(
    `UPDATE internship_feedback SET student_profile_id = $2, author_user_id = CASE WHEN author_role = 'student' THEN $3 ELSE author_user_id END, updated_at = NOW()
     WHERE program_application_id = $1`,
    [programApplicationId, toStudentId, toUserId],
  );
  await client.query(`UPDATE internship_supervisors SET student_profile_id = $2, updated_at = NOW() WHERE program_application_id = $1`, [
    programApplicationId,
    toStudentId,
  ]);
  await client.query(`UPDATE internship_guides SET student_profile_id = $2, updated_at = NOW() WHERE program_application_id = $1`, [
    programApplicationId,
    toStudentId,
  ]);
}

async function deleteAlias6Account(client, alias6UserId, alias6StudentId) {
  if (alias6StudentId) {
    await client.query(`DELETE FROM student_opportunity_exclusions WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM student_application_drafts WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM offers WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM internship_feedback WHERE student_profile_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM internship_ppo WHERE student_profile_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM internship_supervisors WHERE student_profile_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM internship_guides WHERE student_profile_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM student_mentorship_requests WHERE student_profile_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM program_applications WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM applications WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM student_cv_reviews WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM student_cvs WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM student_skills WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM student_education WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM student_certifications WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM student_documents WHERE student_id = $1`, [alias6StudentId]);
    await client.query(`DELETE FROM student_profiles WHERE id = $1`, [alias6StudentId]);
  }
  if (alias6UserId) {
    await client.query(`DELETE FROM notifications WHERE user_id = $1`, [alias6UserId]);
    await client.query(`DELETE FROM users WHERE id = $1 AND email = $2`, [alias6UserId, ALIAS6_EMAIL]);
  }
}

async function main() {
  const env = loadEnv();
  const url = env.DATABASE_URL || env.SUPABASE_DATABASE_URL;
  assertSharedTestDatabase(url);

  const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();

  const created = {
    runAt: new Date().toISOString(),
    ids: {},
    previous: {},
    modified: {},
    deleted: {},
  };

  try {
    await client.query('BEGIN');

    const alias2 = await one(
      client,
      `SELECT u.id AS user_id, u.communication_email, u.first_name, u.last_name, sp.id AS student_id, sp.resume_url, sp.is_verified,
              sp.preferred_job_titles, sp.preferred_work_modes, sp.roll_number
       FROM users u JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.email = $1`,
      [ALIAS2_EMAIL],
    );
    const alias3 = await one(
      client,
      `SELECT u.id AS user_id, u.first_name, u.last_name, sp.id AS student_id, sp.preferred_job_titles, sp.preferred_work_modes, sp.roll_number
       FROM users u JOIN student_profiles sp ON sp.user_id = u.id WHERE u.email = $1`,
      [ALIAS3_EMAIL],
    );
    const alias4 = await one(client, `SELECT id FROM users WHERE email = $1`, [ALIAS4_EMAIL]);
    const plus4 = await one(
      client,
      `SELECT u.id AS user_id, u.phone, sp.id AS student_id, sp.graduation_year, sp.batch_year, sp.joining_academic_year,
              sp.tenth_percentage, sp.twelfth_percentage, sp.resume_url, sp.bio, sp.placement_status, sp.preferred_job_titles,
              sp.preferred_work_modes, sp.preferred_locations, sp.is_alumni, sp.roll_number, sp.branch, sp.department,
              sp.tenant_id
       FROM users u JOIN student_profiles sp ON sp.user_id = u.id
       WHERE u.email = $1`,
      [PLUS4_EMAIL],
    );
    const employer = await one(
      client,
      `SELECT ep.id, u.id AS user_id FROM employer_profiles ep JOIN users u ON u.id = ep.user_id
       WHERE u.email = 'alias1@placementhub.online'`,
    );
    const secondEmployer = await one(
      client,
      `SELECT ep.id, ep.company_name, u.id AS user_id, u.email
       FROM employer_profiles ep JOIN users u ON u.id = ep.user_id
       WHERE u.email = $1`,
      [SECOND_EMPLOYER_EMAIL],
    );
    const academic = await one(
      client,
      `SELECT academic_year_id FROM job_postings WHERE title = 'UI UX Design Intern' LIMIT 1`,
    );
    const alias2Cv = await one(
      client,
      `SELECT id, file_url, file_size, original_file_name, file_extension
       FROM student_cvs WHERE student_id = $1 AND label = 'Meera Iyer CV'`,
      [alias2.student_id],
    );
    const alias3Cv = await one(
      client,
      `SELECT id FROM student_cvs WHERE student_id = $1 AND is_default = true AND archived_at IS NULL LIMIT 1`,
      [alias3.student_id],
    );
    const alias2Doc = await one(
      client,
      `SELECT file_url, file_size FROM student_documents WHERE student_id = $1 ORDER BY uploaded_at DESC LIMIT 1`,
      [alias2.student_id],
    );
    if (!alias2 || !alias3 || !alias4 || !plus4 || !employer || !academic?.academic_year_id || !alias2Cv?.file_url) {
      throw new Error('Required Westbridge showcase anchors are missing.');
    }
    if (!secondEmployer?.id || secondEmployer.company_name !== 'QA Test Co') {
      throw new Error('QA Test Co is missing; refusing to invent a second Westbridge employer.');
    }
    if (plus4.is_alumni || plus4.tenant_id !== TENANT_ID) {
      throw new Error('placementhubsupport+4 is not a Westbridge campus student.');
    }

    const existingManifest = fs.existsSync(MANIFEST_PATH) ? JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) : null;
    created.previous = existingManifest?.previous || {};
    if (created.previous.alias2PreferredJobTitles === undefined) {
      created.previous.alias2PreferredJobTitles = alias2.preferred_job_titles;
      created.previous.alias2PreferredWorkModes = alias2.preferred_work_modes;
    }
    if (!created.previous.tenantDiscussionsThreads) {
      created.previous.tenantDiscussionsThreads =
        (await one(client, `SELECT settings->'discussionsThreads' AS threads FROM tenants WHERE id = $1`, [TENANT_ID]))
          ?.threads || [];
    }
    if (!created.previous.plus4) {
      created.previous.plus4 = {
        userId: plus4.user_id,
        studentId: plus4.student_id,
        phone: plus4.phone,
        graduationYear: plus4.graduation_year,
        batchYear: plus4.batch_year,
        joiningAcademicYear: plus4.joining_academic_year,
        tenthPercentage: plus4.tenth_percentage,
        twelfthPercentage: plus4.twelfth_percentage,
        resumeUrl: plus4.resume_url,
        bio: plus4.bio,
        placementStatus: plus4.placement_status,
        preferredJobTitles: plus4.preferred_job_titles,
        preferredWorkModes: plus4.preferred_work_modes,
        preferredLocations: plus4.preferred_locations,
      };
    }
    if (!created.previous.alias3PreferredJobTitles && created.previous.alias3PreferredJobTitles !== null) {
      created.previous.alias3PreferredJobTitles = alias3.preferred_job_titles;
      created.previous.alias3PreferredWorkModes = alias3.preferred_work_modes;
    }
    if (!created.previous.daiAssessment) {
      created.previous.daiAssessment = await one(
        client,
        `SELECT id, student_profile_id, application_id, roll_number, candidate_name, hiring_result, remarks
         FROM employer_assessment_rows WHERE id = $1`,
        [DAI_ASSESS_ROW_ID],
      );
    }
    if (created.previous.qaWestbridgeApproval === undefined) {
      created.previous.qaWestbridgeApproval = await one(
        client,
        `SELECT id, status, approved_by, approved_at FROM employer_approvals
         WHERE tenant_id = $1 AND employer_id = $2`,
        [TENANT_ID, secondEmployer.id],
      );
    }

    const daiApp = await one(
      client,
      `SELECT pa.id, pa.student_id, pa.status
       FROM program_applications pa
       JOIN job_postings jp ON jp.id = pa.job_id
       WHERE jp.title = 'Data Analyst Intern' AND COALESCE(pa.is_deleted,false)=false
         AND pa.student_id = ANY($1::uuid[])`,
      [[alias2.student_id, plus4.student_id]],
    );
    if (!daiApp) throw new Error('Data Analyst Intern application is missing; refusing to continue.');
    if (!created.previous.dataAnalystIntern) {
      created.previous.dataAnalystIntern = {
        applicationId: daiApp.id,
        studentId: daiApp.student_id,
        status: daiApp.status,
      };
    }

    await client.query(
      `UPDATE users SET phone = COALESCE(NULLIF(phone, ''), $2), updated_at = NOW() WHERE id = $1`,
      [plus4.user_id, '+919845011214'],
    );
    await client.query(
      `UPDATE student_profiles SET
         graduation_year = 2026,
         batch_year = 2022,
         joining_academic_year = '2022',
         tenth_percentage = COALESCE(tenth_percentage, 91.40),
         twelfth_percentage = COALESCE(twelfth_percentage, 89.10),
         resume_url = COALESCE(NULLIF(resume_url, ''), $2),
         bio = COALESCE(NULLIF(bio, ''), $3),
         preferred_job_titles = COALESCE(preferred_job_titles, ARRAY['Software Engineer','Data Analyst']),
         preferred_work_modes = COALESCE(preferred_work_modes, ARRAY['hybrid','onsite']),
         preferred_locations = COALESCE(preferred_locations, ARRAY['Pune','Bengaluru']),
         is_alumni = false,
         is_deleted = false,
         placement_status = 'placed',
         updated_at = NOW()
       WHERE id = $1`,
      [
        plus4.student_id,
        alias2Cv.file_url,
        'Synthetic Westbridge campus student used for internship lock, FCFS, PPO, accepted offers, and placement restriction demos.',
      ],
    );
    await client.query(
      `INSERT INTO student_education (id, student_id, institution, degree, field_of_study, start_year, end_year, grade)
       SELECT $1::uuid, $2::uuid, 'Westbridge Institute (Testing)', 'B.Tech', 'Software Engineering', 2022, 2026, '8.25'
       WHERE NOT EXISTS (SELECT 1 FROM student_education WHERE student_id = $2)`,
      [stableId('plus4-edu'), plus4.student_id],
    );
    const plus4CvId = stableId('plus4-cv');
    await client.query(
      `INSERT INTO student_cvs (id, student_id, label, file_url, file_size, original_file_name, file_extension, is_default)
       VALUES ($1,$2,'Karthik Iyer CV',$3,$4,$5,$6,true)
       ON CONFLICT (id) DO UPDATE SET
         student_id = EXCLUDED.student_id,
         file_url = EXCLUDED.file_url,
         is_default = true,
         archived_at = NULL`,
      [
        plus4CvId,
        plus4.student_id,
        alias2Cv.file_url,
        alias2Cv.file_size,
        'karthik-iyer-synthetic-cv.pdf',
        alias2Cv.file_extension || '.pdf',
      ],
    );
    created.ids.plus4CvId = plus4CvId;
    created.ids.plus4StudentId = plus4.student_id;
    created.ids.plus4UserId = plus4.user_id;
    created.modified.plus4 = {
      graduationYear: { from: created.previous.plus4.graduationYear, to: 2026 },
      batchYear: { from: created.previous.plus4.batchYear, to: 2022 },
      placementStatus: { from: created.previous.plus4.placementStatus, to: 'placed' },
    };

    const alias6User = await one(client, `SELECT id FROM users WHERE email = $1`, [ALIAS6_EMAIL]);
    const alias6Profile = alias6User
      ? await one(client, `SELECT id FROM student_profiles WHERE user_id = $1`, [alias6User.id])
      : existingManifest?.ids?.alias6StudentId
        ? { id: existingManifest.ids.alias6StudentId }
        : null;
    if (alias6Profile?.id) {
      await reassignStudentRows(client, alias6Profile.id, alias2.student_id, alias2Cv.id);
      created.deleted.alias6UserId = alias6User?.id || existingManifest?.deleted?.alias6UserId || existingManifest?.ids?.alias6UserId || null;
      created.deleted.alias6StudentId = alias6Profile.id;
      created.deleted.alias6Email = ALIAS6_EMAIL;
    } else {
      created.deleted.alias6UserId = existingManifest?.deleted?.alias6UserId || '40e9b3a2-1ba6-5e15-8806-1ef131fe627d';
      created.deleted.alias6StudentId = existingManifest?.deleted?.alias6StudentId || '4b23e1dc-ff88-5aaa-a6a8-782b2d787f77';
      created.deleted.alias6CvId = existingManifest?.deleted?.alias6CvId || '873efd57-f1ce-5d44-a8ba-b465c95ccfb7';
      created.deleted.alias6Email = ALIAS6_EMAIL;
    }

    if (daiApp.student_id === alias2.student_id) {
      await moveInternshipBundle(client, daiApp.id, plus4.student_id, plus4.user_id);
      created.modified.dataAnalystIntern = {
        applicationId: daiApp.id,
        fromStudentId: alias2.student_id,
        toStudentId: plus4.student_id,
        status: 'selected',
      };
    }
    await client.query(
      `UPDATE program_applications SET status = 'selected', student_cv_id = COALESCE(student_cv_id, $2), is_deleted = false, updated_at = NOW()
       WHERE id = $1`,
      [daiApp.id, plus4CvId],
    );
    if (!created.previous.dataAnalystInternNotes) {
      created.previous.dataAnalystInternNotes = {
        ppoEmployerNotes: (await one(client, `SELECT employer_notes FROM internship_ppo WHERE program_application_id = $1`, [daiApp.id]))
          ?.employer_notes || null,
        guideNotes: (await one(client, `SELECT guide_notes FROM internship_guides WHERE program_application_id = $1`, [daiApp.id]))
          ?.guide_notes || null,
      };
    }
    await client.query(
      `UPDATE internship_ppo SET employer_notes = $2, updated_at = NOW() WHERE program_application_id = $1`,
      [daiApp.id, 'We would like to offer Karthik a pre-placement offer after this internship.'],
    );
    await client.query(
      `UPDATE internship_guides SET guide_notes = $2, updated_at = NOW() WHERE program_application_id = $1`,
      [daiApp.id, "Faculty guide for Karthik's internship."],
    );

    const existingQaApproval = await one(
      client,
      `SELECT id, status FROM employer_approvals WHERE tenant_id = $1 AND employer_id = $2`,
      [TENANT_ID, secondEmployer.id],
    );
    const qaApprovalId = existingQaApproval?.id || stableId('qa-westbridge-approval');
    if (!existingQaApproval) {
      await client.query(
        `INSERT INTO employer_approvals (id, tenant_id, employer_id, status)
         VALUES ($1,$2,$3,'pending')`,
        [qaApprovalId, TENANT_ID, secondEmployer.id],
      );
      created.modified.qaWestbridgeApprovalCreated = true;
    } else {
      created.modified.qaWestbridgeApprovalCreated =
        !created.previous.qaWestbridgeApproval || existingManifest?.modified?.qaWestbridgeApprovalCreated === true;
    }
    await client.query(
      `UPDATE employer_approvals
       SET status = 'approved', approved_by = $2, approved_at = COALESCE(approved_at, NOW()), rejection_reason = NULL
       WHERE id = $1`,
      [qaApprovalId, alias4.id],
    );
    created.ids.qaWestbridgeApprovalId = qaApprovalId;
    created.modified.qaWestbridgeApproval = {
      employer: 'QA Test Co',
      email: SECOND_EMPLOYER_EMAIL,
      from: existingQaApproval?.status || created.previous.qaWestbridgeApproval?.status || null,
      to: 'approved',
    };

    const common = {
      employerId: employer.id,
      academicYearId: academic.academic_year_id,
      approvedBy: alias4.id,
    };
    const qaCommon = {
      employerId: secondEmployer.id,
      academicYearId: academic.academic_year_id,
      approvedBy: alias4.id,
    };

    const jobs = [
      campusJob({ ...common, id: stableId('job-intern-backend'), title: `${PREFIX} Backend Intern`, jobType: 'internship', internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-analytics'), title: `${PREFIX} Analytics Intern`, jobType: 'internship', internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-content'), title: `${PREFIX} Content Intern`, jobType: 'internship', internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-applied'), title: `${PREFIX} Applied Research Intern`, jobType: 'internship', internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-shortlisted'), title: `${PREFIX} Shortlisted QA Intern`, jobType: 'internship', internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-progress'), title: `${PREFIX} In Progress Support Intern`, jobType: 'internship', internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-competition'), title: `${PREFIX} FCFS Competition Intern`, jobType: 'internship', vacancies: 1, internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-high-cgpa'), title: `${PREFIX} High CGPA Intern`, jobType: 'internship', minCgpa: 9.5, internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-ece'), title: `${PREFIX} ECE Only Intern`, jobType: 'internship', branches: ['Electronics and Communication Engineering'], internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-deadline'), title: `${PREFIX} Past Deadline Intern`, jobType: 'internship', deadline: '2026-12-01T18:30:00.000Z', internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-pending'), title: `${PREFIX} Pending Approval Intern`, jobType: 'internship', collegeStatus: 'pending', internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-intern-rejected-vis'), title: `${PREFIX} Rejected Visibility Intern`, jobType: 'internship', collegeStatus: 'rejected', internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...common, id: stableId('job-project-open-1'), title: `${PREFIX} Campus Energy Dashboard Project`, jobType: 'short_project', salaryMin: 8000, salaryMax: 12000 }),
      campusJob({ ...common, id: stableId('job-project-open-2'), title: `${PREFIX} Library Search Project`, jobType: 'short_project', salaryMin: 8000, salaryMax: 12000 }),
      campusJob({ ...common, id: stableId('job-project-open-3'), title: `${PREFIX} Alumni Directory Project`, jobType: 'short_project', salaryMin: 8000, salaryMax: 12000 }),
      campusJob({ ...common, id: stableId('job-project-rejected'), title: `${PREFIX} Rejected Analytics Project`, jobType: 'short_project' }),
      campusJob({ ...common, id: stableId('job-project-applied'), title: `${PREFIX} Applied Mapping Project`, jobType: 'short_project' }),
      campusJob({ ...common, id: stableId('job-project-hold'), title: `${PREFIX} On Hold Survey Project`, jobType: 'short_project' }),
      campusJob({ ...common, id: stableId('job-project-plus4-hide'), title: `${PREFIX} Plus4 Hide Sample Project`, jobType: 'short_project', salaryMin: 8000, salaryMax: 12000 }),
      campusJob({ ...common, id: stableId('job-hack-open-1'), title: `${PREFIX} Open Civic Hackathon`, jobType: 'hackathon', workMode: 'on_campus' }),
      campusJob({ ...common, id: stableId('job-hack-open-2'), title: `${PREFIX} Open Design Hackathon`, jobType: 'hackathon', workMode: 'hybrid' }),
      campusJob({ ...common, id: stableId('job-hack-open-3'), title: `${PREFIX} Open Climate Hackathon`, jobType: 'hackathon', workMode: 'virtual' }),
      campusJob({ ...common, id: stableId('job-hack-withdrawn'), title: `${PREFIX} Withdrawn Robotics Hackathon`, jobType: 'hackathon' }),
      campusJob({ ...common, id: stableId('job-hack-applied'), title: `${PREFIX} Applied Campus Hackathon`, jobType: 'hackathon' }),
      campusJob({ ...common, id: stableId('job-alumni-open-1'), title: `${PREFIX} Alumni Full Stack Engineer`, jobType: 'full_time', batchYear: 2022, salaryMin: 900000, salaryMax: 1400000 }),
      campusJob({ ...common, id: stableId('job-alumni-open-2'), title: `${PREFIX} Alumni Data Engineer`, jobType: 'full_time', batchYear: 2022, salaryMin: 1000000, salaryMax: 1500000 }),
      campusJob({ ...common, id: stableId('job-alumni-open-3'), title: `${PREFIX} Alumni Product Analyst`, jobType: 'full_time', batchYear: 2022, salaryMin: 800000, salaryMax: 1200000 }),
      campusJob({ ...common, id: stableId('job-alumni-contract-1'), title: `${PREFIX} Alumni Contract QA Lead`, jobType: 'contract', batchYear: 2022, salaryMin: 700000, salaryMax: 900000 }),
      campusJob({ ...common, id: stableId('job-alumni-contract-2'), title: `${PREFIX} Alumni Contract UX Writer`, jobType: 'contract', batchYear: 2022, salaryMin: 600000, salaryMax: 850000 }),
      campusJob({ ...common, id: stableId('job-alumni-applied'), title: `${PREFIX} Alumni Applied Platform Engineer`, jobType: 'full_time', batchYear: 2022, salaryMin: 1100000, salaryMax: 1500000 }),
      campusJob({ ...common, id: stableId('job-alumni-shortlisted'), title: `${PREFIX} Alumni Shortlisted SRE`, jobType: 'contract', batchYear: 2022, salaryMin: 1000000, salaryMax: 1300000 }),
      campusJob({ ...common, id: stableId('job-alumni-hide'), title: `${PREFIX} Alumni Hide Sample Role`, jobType: 'full_time', batchYear: 2022, salaryMin: 900000, salaryMax: 1100000 }),
      campusJob({ ...common, id: stableId('job-alumni-high-cgpa'), title: `${PREFIX} Alumni High CGPA Role`, jobType: 'full_time', batchYear: 2022, minCgpa: 9.2, salaryMin: 1200000, salaryMax: 1600000 }),
      campusJob({ ...qaCommon, id: stableId('job-qa-intern'), title: `${PREFIX} QA Test Campus Intern`, jobType: 'internship', internStart: '2027-02-01', internEnd: '2027-07-31' }),
      campusJob({ ...qaCommon, id: stableId('job-qa-role'), title: `${PREFIX} QA Test Alumni Role`, jobType: 'full_time', batchYear: 2022, salaryMin: 800000, salaryMax: 1200000 }),
    ];
    created.ids.jobs = jobs.map((j) => ({ id: j.id, title: j.title, collegeStatus: j.collegeStatus }));
    for (const job of jobs) await upsertJob(client, job);

    const drives = [
      { id: stableId('drive-product'), title: `${PREFIX} Product Engineer Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-02-10', deadline: '2027-02-01T18:30:00.000Z' },
      { id: stableId('drive-cloud'), title: `${PREFIX} Cloud Support Drive`, status: 'approved', driveType: 'virtual', driveDate: '2027-02-12', deadline: '2027-02-03T18:30:00.000Z' },
      { id: stableId('drive-qa'), title: `${PREFIX} QA Analyst Drive`, status: 'approved', driveType: 'hybrid', driveDate: '2027-02-14', deadline: '2027-02-05T18:30:00.000Z' },
      { id: stableId('drive-frontend'), title: `${PREFIX} Frontend Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-02-16', deadline: '2027-02-06T18:30:00.000Z' },
      { id: stableId('drive-data'), title: `${PREFIX} Data Engineering Drive`, status: 'scheduled', driveType: 'on_campus', driveDate: '2027-02-18', deadline: '2027-02-08T18:30:00.000Z' },
      { id: stableId('drive-completed'), title: `${PREFIX} Completed Outreach Drive`, status: 'completed', driveType: 'on_campus', driveDate: '2026-12-10', deadline: '2026-12-01T18:30:00.000Z' },
      { id: stableId('drive-cancelled'), title: `${PREFIX} Cancelled Winter Drive`, status: 'cancelled', driveType: 'virtual', driveDate: '2027-01-08', deadline: '2026-12-20T18:30:00.000Z' },
      { id: stableId('drive-alias2-applied'), title: `${PREFIX} Applied Support Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-02-20', deadline: '2027-02-10T18:30:00.000Z' },
      { id: stableId('drive-alias2-shortlisted'), title: `${PREFIX} Shortlisted Interview Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-02-22', deadline: '2027-02-11T18:30:00.000Z' },
      { id: stableId('drive-alias2-hold'), title: `${PREFIX} On Hold Review Drive`, status: 'approved', driveType: 'hybrid', driveDate: '2027-02-24', deadline: '2027-02-12T18:30:00.000Z' },
      { id: stableId('drive-alias2-draft'), title: `${PREFIX} Draft Prep Drive`, status: 'approved', driveType: 'virtual', driveDate: '2027-02-26', deadline: '2027-02-13T18:30:00.000Z' },
      { id: stableId('drive-alias6-applied'), title: `${PREFIX} Showcase Applied Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-03-02', deadline: '2027-02-16T18:30:00.000Z' },
      { id: stableId('drive-alias6-selected'), title: `${PREFIX} Showcase Pending Offer Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-03-04', deadline: '2027-02-17T18:30:00.000Z' },
      { id: stableId('drive-alias6-rejected-offer'), title: `${PREFIX} Showcase Declined Offer Drive`, status: 'approved', driveType: 'hybrid', driveDate: '2027-03-06', deadline: '2027-02-18T18:30:00.000Z' },
      { id: stableId('drive-alias6-expired-offer'), title: `${PREFIX} Showcase Expired Offer Drive`, status: 'approved', driveType: 'virtual', driveDate: '2027-03-08', deadline: '2027-02-19T18:30:00.000Z' },
      { id: stableId('drive-alias6-revoked-offer'), title: `${PREFIX} Showcase Revoked Offer Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-03-10', deadline: '2027-02-20T18:30:00.000Z' },
      { id: stableId('drive-alias6-draft'), title: `${PREFIX} Showcase Draft Drive`, status: 'approved', driveType: 'hybrid', driveDate: '2027-03-12', deadline: '2027-02-21T18:30:00.000Z' },
      { id: stableId('drive-hide'), title: `${PREFIX} Hide Sample Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-03-14', deadline: '2027-02-22T18:30:00.000Z' },
      { id: stableId('drive-plus4-accepted-1'), title: `${PREFIX} Plus4 Accepted Offer Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-03-16', deadline: '2027-02-23T18:30:00.000Z' },
      { id: stableId('drive-plus4-accepted-2'), title: `${PREFIX} Plus4 Second Accepted Drive`, status: 'approved', driveType: 'hybrid', driveDate: '2027-03-18', deadline: '2027-02-24T18:30:00.000Z' },
      { id: stableId('drive-plus4-shortlisted'), title: `${PREFIX} Plus4 Shortlisted Interview Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-03-20', deadline: '2027-02-25T18:30:00.000Z' },
      { id: stableId('drive-qa-campus'), title: `${PREFIX} QA Test Campus Drive`, status: 'approved', driveType: 'on_campus', driveDate: '2027-03-22', deadline: '2027-02-26T18:30:00.000Z', employerId: secondEmployer.id },
    ].map((d) => ({
      ...d,
      employerId: d.employerId || employer.id,
      academicYearId: academic.academic_year_id,
      approvedBy: alias4.id,
      description: `${d.title} synthetic showcase drive.`,
      venue: d.driveType === 'virtual' ? 'Virtual' : 'Westbridge Seminar Hall',
      minCgpa: 6.5,
      batchYear: 2026,
      salaryMin: 700000,
      salaryMax: 1100000,
      branches: null,
      skills: ['Problem solving'],
      locations: ['Pune'],
    }));
    created.ids.drives = drives.map((d) => ({ id: d.id, title: d.title, status: d.status }));
    for (const drive of drives) await upsertDrive(client, drive);

    const roundIds = [];
    for (const drive of drives.filter((d) => d.status === 'approved' || d.status === 'scheduled')) {
      roundIds.push(
        await upsertDriveRound(client, {
          id: stableId(`round-${drive.id}-1`),
          driveId: drive.id,
          roundNumber: 1,
          roundType: 'technical_interview',
          title: 'Technical interview',
          startTime: '10:00',
          venue: drive.venue,
          status: 'pending',
        }),
      );
    }
    created.ids.driveRounds = roundIds;

    const a2 = alias2.student_id;
    const a3 = alias3.student_id;
    const p4 = plus4.student_id;
    const cv2 = alias2Cv.id;
    const cv3 = alias3Cv?.id || null;
    const cv4 = plus4CvId;

    const programApps = [
      { id: stableId('pa-a6-intern-applied'), studentId: a2, jobId: stableId('job-intern-applied'), status: 'applied', cvId: cv2 },
      { id: stableId('pa-a6-intern-shortlisted'), studentId: a2, jobId: stableId('job-intern-shortlisted'), status: 'shortlisted', cvId: cv2 },
      { id: stableId('pa-a6-intern-progress'), studentId: a2, jobId: stableId('job-intern-progress'), status: 'in_progress', cvId: cv2 },
      { id: stableId('pa-a2-project-rejected'), studentId: a2, jobId: stableId('job-project-rejected'), status: 'rejected', cvId: cv2 },
      { id: stableId('pa-a6-project-applied'), studentId: a2, jobId: stableId('job-project-applied'), status: 'applied', cvId: cv2 },
      { id: stableId('pa-a2-project-hold'), studentId: a2, jobId: stableId('job-project-hold'), status: 'on_hold', cvId: cv2 },
      { id: stableId('pa-a2-hack-withdrawn'), studentId: a2, jobId: stableId('job-hack-withdrawn'), status: 'withdrawn', cvId: cv2, notes: 'Withdrawal Reason: Schedule conflict with exams' },
      { id: stableId('pa-a6-hack-applied'), studentId: a2, jobId: stableId('job-hack-applied'), status: 'applied', cvId: cv2 },
      { id: stableId('pa-a2-intern-competition'), studentId: a2, jobId: stableId('job-intern-competition'), status: 'applied', cvId: cv2 },
      { id: stableId('pa-p4-intern-competition'), studentId: p4, jobId: stableId('job-intern-competition'), status: 'applied', cvId: cv4 },
      { id: stableId('pa-a3-job-applied'), studentId: a3, jobId: stableId('job-alumni-applied'), status: 'applied', cvId: cv3 },
      { id: stableId('pa-a3-job-shortlisted'), studentId: a3, jobId: stableId('job-alumni-shortlisted'), status: 'shortlisted', cvId: cv3 },
      { id: stableId('pa-a2-qa-intern'), studentId: a2, jobId: stableId('job-qa-intern'), status: 'shortlisted', cvId: cv2 },
      { id: stableId('pa-a3-qa-role'), studentId: a3, jobId: stableId('job-qa-role'), status: 'shortlisted', cvId: cv3 },
    ];
    for (const app of programApps) await upsertProgramApp(client, app);
    await client.query(
      `DELETE FROM program_applications
       WHERE id = ANY($1::uuid[])
          OR (job_id = $2 AND student_id = $3)
          OR (job_id = $4 AND student_id = ANY($5::uuid[]))`,
      [
        [stableId('pa-a3-qa-intern'), stableId('pa-a2-qa-role'), stableId('pa-p4-qa-role')],
        stableId('job-qa-intern'),
        a3,
        stableId('job-qa-role'),
        [a2, p4],
      ],
    );
    created.ids.programApplications = [...programApps.map((a) => a.id), daiApp.id];

    const driveApps = [
      { id: stableId('da-a2-applied'), studentId: a2, driveId: stableId('drive-alias2-applied'), status: 'applied', cvId: cv2 },
      { id: stableId('da-a2-shortlisted'), studentId: a2, driveId: stableId('drive-alias2-shortlisted'), status: 'shortlisted', round: 1, cvId: cv2 },
      { id: stableId('da-a2-hold'), studentId: a2, driveId: stableId('drive-alias2-hold'), status: 'on_hold', cvId: cv2 },
      { id: stableId('da-a6-applied'), studentId: a2, driveId: stableId('drive-alias6-applied'), status: 'applied', cvId: cv2 },
      { id: stableId('da-a6-selected'), studentId: a2, driveId: stableId('drive-alias6-selected'), status: 'selected', round: 1, cvId: cv2 },
      { id: stableId('da-a6-rejected-offer'), studentId: a2, driveId: stableId('drive-alias6-rejected-offer'), status: 'withdrawn', round: 1, cvId: cv2, notes: 'Offer declined by the student.' },
      { id: stableId('da-a6-expired-offer'), studentId: a2, driveId: stableId('drive-alias6-expired-offer'), status: 'withdrawn', round: 1, cvId: cv2, notes: 'This offer expired.' },
      { id: stableId('da-a6-revoked-offer'), studentId: a2, driveId: stableId('drive-alias6-revoked-offer'), status: 'withdrawn', round: 1, cvId: cv2, notes: 'This offer was revoked.' },
      { id: stableId('da-p4-accepted-1'), studentId: p4, driveId: stableId('drive-plus4-accepted-1'), status: 'selected', round: 1, cvId: cv4 },
      { id: stableId('da-p4-accepted-2'), studentId: p4, driveId: stableId('drive-plus4-accepted-2'), status: 'selected', round: 1, cvId: cv4 },
      { id: stableId('da-p4-shortlisted'), studentId: p4, driveId: stableId('drive-plus4-shortlisted'), status: 'shortlisted', round: 1, cvId: cv4 },
      { id: stableId('da-a2-qa-drive'), studentId: a2, driveId: stableId('drive-qa-campus'), status: 'shortlisted', round: 1, cvId: cv2 },
    ];
    for (const app of driveApps) await upsertDriveApp(client, app);
    await client.query(
      `DELETE FROM applications
       WHERE id = $1 OR (drive_id = $2 AND student_id = $3)`,
      [stableId('da-a3-qa-drive'), stableId('drive-qa-campus'), a3],
    );
    created.ids.driveApplications = driveApps.map((a) => a.id);

    const drafts = [
      { id: stableId('draft-a2-drive'), studentId: a2, driveId: stableId('drive-alias2-draft'), cvId: cv2, location: 'Pune' },
      { id: stableId('draft-a6-drive'), studentId: a2, driveId: stableId('drive-alias6-draft'), cvId: cv2, location: 'Bengaluru' },
      { id: stableId('draft-a6-intern'), studentId: a2, jobId: stableId('job-intern-analytics'), cvId: cv2 },
    ];
    for (const draft of drafts) await upsertDraft(client, draft);
    created.ids.drafts = drafts.map((d) => d.id);

    const exclusions = [
      { id: stableId('ex-a6-drive'), studentId: a2, kind: 'drive', driveId: stableId('drive-hide') },
      { id: stableId('ex-a6-intern'), studentId: a2, kind: 'internship', jobId: stableId('job-intern-content') },
      { id: stableId('ex-a2-project'), studentId: a2, kind: 'project', jobId: stableId('job-project-open-3') },
      { id: stableId('ex-p4-project'), studentId: p4, kind: 'project', jobId: stableId('job-project-plus4-hide') },
      { id: stableId('ex-a3-job'), studentId: a3, kind: 'job', jobId: stableId('job-alumni-hide') },
    ];
    for (const row of exclusions) await upsertExclusion(client, row);
    created.ids.exclusions = exclusions.map((e) => e.id);

    const daiOffer = await one(client, `SELECT id FROM offers WHERE program_application_id = $1 AND COALESCE(is_deleted,false)=false`, [daiApp.id]);
    if (daiOffer) {
      await client.query(
        `UPDATE offers SET student_id = $2, status = 'pending', job_title = 'Data Analyst Intern', is_deleted = false, updated_at = NOW() WHERE id = $1`,
        [daiOffer.id, p4],
      );
      created.modified.dataAnalystInternOffer = { id: daiOffer.id, studentId: p4, status: 'pending' };
    }

    const offers = [
      {
        id: stableId('offer-a6-pending'),
        applicationId: stableId('da-a6-selected'),
        studentId: a2,
        employerId: employer.id,
        driveId: stableId('drive-alias6-selected'),
        jobTitle: `${PREFIX} Showcase Pending Offer Drive`,
        salary: 900000,
        joiningDate: '2027-07-01',
        location: 'Pune',
        status: 'pending',
        deadline: '2027-03-20T18:30:00.000Z',
        offerKind: 'standard',
      },
      {
        id: stableId('offer-a6-rejected'),
        applicationId: stableId('da-a6-rejected-offer'),
        studentId: a2,
        employerId: employer.id,
        driveId: stableId('drive-alias6-rejected-offer'),
        jobTitle: `${PREFIX} Showcase Declined Offer Drive`,
        salary: 850000,
        joiningDate: '2027-07-01',
        location: 'Pune',
        status: 'rejected',
        deadline: '2027-03-01T18:30:00.000Z',
        offerKind: 'standard',
      },
      {
        id: stableId('offer-a6-expired'),
        applicationId: stableId('da-a6-expired-offer'),
        studentId: a2,
        employerId: employer.id,
        driveId: stableId('drive-alias6-expired-offer'),
        jobTitle: `${PREFIX} Showcase Expired Offer Drive`,
        salary: 820000,
        joiningDate: '2027-07-01',
        location: 'Remote',
        status: 'expired',
        deadline: '2026-12-01T18:30:00.000Z',
        offerKind: 'standard',
      },
      {
        id: stableId('offer-a6-revoked'),
        applicationId: stableId('da-a6-revoked-offer'),
        studentId: a2,
        employerId: employer.id,
        driveId: stableId('drive-alias6-revoked-offer'),
        jobTitle: `${PREFIX} Showcase Revoked Offer Drive`,
        salary: 880000,
        joiningDate: '2027-07-01',
        location: 'Pune',
        status: 'revoked',
        deadline: '2027-03-01T18:30:00.000Z',
        offerKind: 'standard',
      },
      {
        id: stableId('offer-p4-accepted-1'),
        applicationId: stableId('da-p4-accepted-1'),
        studentId: p4,
        employerId: employer.id,
        driveId: stableId('drive-plus4-accepted-1'),
        jobTitle: `${PREFIX} Plus4 Accepted Offer Drive`,
        salary: 920000,
        joiningDate: '2027-07-01',
        location: 'Pune',
        status: 'accepted',
        deadline: '2027-03-20T18:30:00.000Z',
        offerKind: 'standard',
      },
      {
        id: stableId('offer-p4-accepted-2'),
        applicationId: stableId('da-p4-accepted-2'),
        studentId: p4,
        employerId: employer.id,
        driveId: stableId('drive-plus4-accepted-2'),
        jobTitle: `${PREFIX} Plus4 Second Accepted Drive`,
        salary: 940000,
        joiningDate: '2027-07-01',
        location: 'Bengaluru',
        status: 'accepted',
        deadline: '2027-03-20T18:30:00.000Z',
        offerKind: 'standard',
      },
    ];
    for (const offer of offers) await upsertOffer(client, offer);
    created.ids.offers = offers.map((o) => o.id);

    await client.query(
      `UPDATE student_profiles
       SET preferred_job_titles = ARRAY['Software Engineer','Data Analyst'],
           preferred_work_modes = ARRAY['hybrid','remote'],
           updated_at = NOW()
       WHERE id = $1`,
      [a2],
    );
    await client.query(
      `UPDATE student_profiles
       SET preferred_job_titles = COALESCE(preferred_job_titles, ARRAY['Software Engineer','Platform Engineer']),
           preferred_work_modes = COALESCE(preferred_work_modes, ARRAY['hybrid','remote']),
           updated_at = NOW()
       WHERE id = $1`,
      [a3],
    );
    const alias3CertId = stableId('cert-a3-aws');
    await client.query(
      `INSERT INTO student_certifications (id, student_id, name, issuer, issue_month, sort_order)
       VALUES ($1,$2,'AWS Solutions Architect Associate','Amazon Web Services','2024-06-01',1)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, issuer = EXCLUDED.issuer, updated_at = NOW()`,
      [alias3CertId, a3],
    );
    created.ids.alias3Certification = alias3CertId;
    const plus4CertId = stableId('cert-p4-google');
    await client.query(
      `INSERT INTO student_certifications (id, student_id, name, issuer, issue_month, sort_order)
       VALUES ($1,$2,'Google Data Analytics','Google','2026-05-01',1)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, issuer = EXCLUDED.issuer, updated_at = NOW()`,
      [plus4CertId, p4],
    );
    created.ids.plus4Certification = plus4CertId;

    const certId = stableId('cert-a2-aws');
    await client.query(
      `INSERT INTO student_certifications (id, student_id, name, issuer, issue_month, sort_order)
       VALUES ($1,$2,'AWS Cloud Practitioner','Amazon Web Services','2026-08-01',2)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, issuer = EXCLUDED.issuer, updated_at = NOW()`,
      [certId, a2],
    );
    created.ids.alias2Certification = certId;

    const docId = stableId('doc-a2-unverified');
    if (alias2Doc?.file_url) {
      await client.query(
        `INSERT INTO student_documents (id, student_id, document_type, document_name, file_url, file_size, is_verified)
         VALUES ($1,$2,'other','ZZ-QA-SHOWCASE unverified ID proof',$3,$4,false)
         ON CONFLICT (id) DO UPDATE SET document_name = EXCLUDED.document_name, is_verified = false`,
        [docId, a2, alias2Doc.file_url, alias2Doc.file_size],
      );
      created.ids.alias2Document = docId;
      const plus4DocId = stableId('doc-p4-verified');
      await client.query(
        `INSERT INTO student_documents (id, student_id, document_type, document_name, file_url, file_size, is_verified)
         VALUES ($1,$2,'academic','ZZ-QA-SHOWCASE Karthik grade card',$3,$4,true)
         ON CONFLICT (id) DO UPDATE SET document_name = EXCLUDED.document_name, is_verified = true`,
        [plus4DocId, p4, alias2Doc.file_url, alias2Doc.file_size],
      );
      created.ids.plus4Document = plus4DocId;
    }

    const feedbackId = stableId('feedback-a2-student');
    await client.query(
      `INSERT INTO internship_feedback (
          id, program_application_id, tenant_id, student_profile_id, job_id, employer_id,
          author_role, author_user_id, rating, feedback_text
        ) VALUES ($1,$2,$3,$4,$5,$6,'student',$7,5,$8)
        ON CONFLICT (program_application_id, author_role) DO UPDATE SET
          student_profile_id = EXCLUDED.student_profile_id,
          author_user_id = EXCLUDED.author_user_id,
          rating = EXCLUDED.rating, feedback_text = EXCLUDED.feedback_text, updated_at = NOW()`,
      [
        feedbackId,
        daiApp.id,
        TENANT_ID,
        p4,
        '756091c9-a6d7-493b-975c-9a0b5e97b091',
        employer.id,
        plus4.user_id,
        'Synthetic student feedback: the Data Analyst Intern work was well scoped and the supervisor reviews were useful.',
      ],
    );
    created.ids.studentFeedback = feedbackId;

    const mentorRows = [
      { id: stableId('mentor-draft'), title: `${PREFIX} Draft mentorship request`, status: 'draft' },
      { id: stableId('mentor-rejected'), title: `${PREFIX} Rejected mentorship request`, status: 'rejected' },
      { id: stableId('mentor-closed'), title: `${PREFIX} Closed mentorship request`, status: 'closed' },
    ];
    for (const row of mentorRows) {
      await client.query(
        `INSERT INTO student_mentorship_requests (id, tenant_id, student_profile_id, title, summary, status, college_note)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, title = EXCLUDED.title, updated_at = NOW()`,
        [
          row.id,
          TENANT_ID,
          a2,
          row.title,
          'Synthetic mentorship showcase row for status filters.',
          row.status,
          row.status === 'rejected' ? 'Showcase rejection example' : null,
        ],
      );
    }
    created.ids.mentorship = mentorRows.map((r) => r.id);

    const clarBatchId = stableId('clar-batch-2');
    const clarQ1 = stableId('clar-q-unanswered');
    const clarQ2 = stableId('clar-q-answered');
    await client.query(
      `INSERT INTO clarification_batches (id, tenant_id, company, posted_by, posted_at, created_by)
       VALUES ($1,$2,'Brightpath Labs (Testing)','Placement Office', CURRENT_DATE, $3)
       ON CONFLICT (id) DO NOTHING`,
      [clarBatchId, TENANT_ID, alias4.id],
    );
    await client.query(
      `INSERT INTO clarification_questions (id, batch_id, question_text, answer_text, answered_by, answered_at)
       VALUES ($1,$2,'Will the showcase drive include a coding round?', NULL, NULL, NULL)
       ON CONFLICT (id) DO NOTHING`,
      [clarQ1, clarBatchId],
    );
    await client.query(
      `INSERT INTO clarification_questions (id, batch_id, question_text, answer_text, answered_by, answered_at)
       VALUES ($1,$2,'Is relocation support available for Pune joiners?','Yes, a one-time relocation allowance is available.','Placement Office', NOW())
       ON CONFLICT (id) DO NOTHING`,
      [clarQ2, clarBatchId],
    );
    created.ids.clarifications = [clarBatchId, clarQ1, clarQ2];

    const calFestival = stableId('cal-festival');
    const calOther = stableId('cal-other');
    await client.query(
      `INSERT INTO college_calendar (id, tenant_id, title, event_type, start_date, end_date, description, source_uid)
       VALUES ($1,$2,$3,'festival','2027-03-22','2027-03-22','Synthetic festival showcase event',$4)
       ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title`,
      [calFestival, TENANT_ID, `${PREFIX} Holi campus holiday`, 'zz-qa-showcase-festival'],
    );
    await client.query(
      `INSERT INTO college_calendar (id, tenant_id, title, event_type, start_date, end_date, description, source_uid)
       VALUES ($1,$2,$3,'other','2027-03-25','2027-03-25','Synthetic other showcase event',$4)
       ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title`,
      [calOther, TENANT_ID, `${PREFIX} Alumni meetup`, 'zz-qa-showcase-other'],
    );
    created.ids.calendar = [calFestival, calOther];

    const notes = [
      { id: stableId('n-a2-offer'), userId: alias2.user_id, title: `${PREFIX} Offer reminder`, message: 'A pending offer still needs your response.', type: 'offer', link: '/dashboard/student/offers', isRead: false, starred: true },
      { id: stableId('n-a2-app'), userId: alias2.user_id, title: `${PREFIX} Application update`, message: 'Your showcase drive application is under review.', type: 'application', link: '/dashboard/student/applications/drives', isRead: true, starred: false },
      { id: stableId('n-a2-success'), userId: alias2.user_id, title: `${PREFIX} Profile saved`, message: 'Showcase success notification.', type: 'success', link: '/dashboard/student/profile', isRead: true, starred: false },
      { id: stableId('n-a2-warn'), userId: alias2.user_id, title: `${PREFIX} Deadline approaching`, message: 'A showcase deadline is approaching.', type: 'warning', link: '/dashboard/student/drives', isRead: false, starred: false },
      { id: stableId('n-a6-info'), userId: alias2.user_id, title: `${PREFIX} Browse unused listings`, message: 'Use unused showcase listings to test Apply and Not interested.', type: 'info', link: '/dashboard/student/internships', isRead: false, starred: false },
      { id: stableId('n-p4-lock'), userId: plus4.user_id, title: `${PREFIX} Internship selected`, message: 'Data Analyst Intern is selected. Other internships are locked.', type: 'application', link: '/dashboard/student/internships', isRead: false, starred: true },
      { id: stableId('n-p4-offer'), userId: plus4.user_id, title: `${PREFIX} Offer accepted`, message: 'Accepted offers and placed status now restrict new campus applications.', type: 'offer', link: '/dashboard/student/offers', isRead: false, starred: false },
      { id: stableId('n-a3-job'), userId: alias3.user_id, title: `${PREFIX} New alumni role`, message: 'A new alumni showcase job is open.', type: 'drive', link: '/dashboard/alumni/jobs', isRead: false, starred: false },
    ];
    for (const note of notes) await upsertNotification(client, note);
    created.ids.notifications = notes.map((n) => n.id);

    const settingsRow = await one(client, `SELECT settings FROM tenants WHERE id = $1`, [TENANT_ID]);
    const settings = settingsRow.settings || {};
    const threads = Array.isArray(settings.discussionsThreads) ? settings.discussionsThreads : [];
    if (!threads.some((t) => t.id === 'd-westbridge-showcase-internships')) {
      settings.discussionsThreads = [
        {
          id: 'd-westbridge-showcase-internships',
          company: 'Brightpath Labs (Testing)',
          campus: 'Westbridge Institute (Testing)',
          topic: `${PREFIX} Internship joining formalities`,
          lastActivity: 'Just now',
          replies: [
            { by: 'Placement Office', text: 'Please keep joining documents ready after internship selection.', role: 'college' },
            { by: 'Brightpath Labs (Testing)', text: 'Selected interns will receive the reporting checklist here.', role: 'company' },
          ],
        },
        ...threads,
      ];
      await client.query(`UPDATE tenants SET settings = $1::jsonb, updated_at = NOW() WHERE id = $2`, [
        JSON.stringify(settings),
        TENANT_ID,
      ]);
    }

    const plus4Name = await one(client, `SELECT first_name, last_name FROM users WHERE id = $1`, [plus4.user_id]);
    const students = {
      a2: { id: a2, roll: alias2.roll_number, name: `${alias2.first_name} ${alias2.last_name}`.trim(), systemId: `WBI-${alias2.roll_number}` },
      a3: { id: a3, roll: alias3.roll_number, name: `${alias3.first_name} ${alias3.last_name}`.trim(), systemId: `WBI-${alias3.roll_number}` },
      p4: { id: p4, roll: plus4.roll_number, name: `${plus4Name.first_name} ${plus4Name.last_name}`.trim(), systemId: `WBI-${plus4.roll_number}` },
    };
    const keepJobs = {
      dai: await one(client, `SELECT id FROM job_postings WHERE title = 'Data Analyst Intern' AND employer_id = $1 AND COALESCE(is_deleted,false)=false`, [employer.id]),
      testingIntern: await one(client, `SELECT id FROM job_postings WHERE title = 'Software Testing Intern' AND employer_id = $1 AND COALESCE(is_deleted,false)=false`, [employer.id]),
      platform: await one(client, `SELECT id FROM job_postings WHERE title = 'Software Engineer, Platform' AND employer_id = $1 AND COALESCE(is_deleted,false)=false`, [employer.id]),
      backend: await one(client, `SELECT id FROM job_postings WHERE title = 'Senior Backend Engineer' AND employer_id = $1 AND COALESCE(is_deleted,false)=false`, [employer.id]),
    };
    const graduateDrive = await one(
      client,
      `SELECT id FROM placement_drives WHERE tenant_id = $1 AND title = 'Graduate Software Engineer Drive' AND COALESCE(is_deleted,false)=false`,
      [TENANT_ID],
    );
    const keepApps = {
      testingIntern: await one(client, `SELECT id FROM program_applications WHERE student_id = $1 AND job_id = $2 AND COALESCE(is_deleted,false)=false`, [a2, keepJobs.testingIntern.id]),
      platform: await one(client, `SELECT id FROM program_applications WHERE student_id = $1 AND job_id = $2 AND COALESCE(is_deleted,false)=false`, [a3, keepJobs.platform.id]),
      backend: await one(client, `SELECT id FROM program_applications WHERE student_id = $1 AND job_id = $2 AND COALESCE(is_deleted,false)=false`, [a3, keepJobs.backend.id]),
      graduate: await one(client, `SELECT id FROM applications WHERE student_id = $1 AND drive_id = $2 AND COALESCE(is_deleted,false)=false`, [a2, graduateDrive.id]),
    };
    if (!keepJobs.dai || !keepJobs.testingIntern || !keepJobs.platform || !keepJobs.backend || !graduateDrive || !keepApps.testingIntern || !keepApps.platform || !keepApps.backend || !keepApps.graduate) {
      throw new Error('Keep-list assessment targets are missing.');
    }

    await client.query(
      `UPDATE employer_assessment_rows
       SET student_profile_id = $2, application_id = $3, roll_number = $4, candidate_name = $5,
           hiring_result = 'Select', remarks = $6
       WHERE id = $1`,
      [
        DAI_ASSESS_ROW_ID,
        p4,
        daiApp.id,
        students.p4.roll,
        students.p4.name,
        'Corrected after the Data Analyst Intern selection moved to Karthik Iyer.',
      ],
    );
    writeAssessmentCsv('Brightpath_Westbridge_DAI_results.csv', [
      {
        student_system_id: students.p4.systemId,
        college_roll_no: students.p4.roll,
        placement_drive_id: '',
        job_id: keepJobs.dai.id,
        tenant_id: TENANT_ID,
        college_id: TENANT_ID,
        employer_id: employer.id,
        candidate_name: students.p4.name,
        hiring_result: 'Select',
        remarks: 'Internship selection for Karthik Iyer',
      },
    ]);

    const csvRow = (student, extra) => ({
      student_system_id: student.systemId,
      college_roll_no: student.roll,
      placement_drive_id: extra.driveId || '',
      job_id: extra.jobId || '',
      tenant_id: TENANT_ID,
      college_id: TENANT_ID,
      employer_id: extra.employerId,
      candidate_name: student.name,
      hiring_result: extra.hiringResult,
      remarks: extra.remarks || '',
    });

    const assessmentUploads = [
      {
        id: stableId('assess-bp-competition'),
        employerId: employer.id,
        uploadedBy: employer.user_id,
        jobId: stableId('job-intern-competition'),
        fileName: 'Brightpath_Westbridge_competition_intern_results.csv',
        rows: [
          { student: students.a2, applicationId: stableId('pa-a2-intern-competition'), hiringResult: 'Shortlist', remarks: 'Campus interview shortlist' },
          { student: students.p4, applicationId: stableId('pa-p4-intern-competition'), hiringResult: 'Shortlist', remarks: 'Campus interview shortlist' },
        ],
      },
      {
        id: stableId('assess-bp-testing-intern'),
        employerId: employer.id,
        uploadedBy: employer.user_id,
        jobId: keepJobs.testingIntern.id,
        fileName: 'Brightpath_Westbridge_testing_intern_results.csv',
        rows: [
          { student: students.a2, applicationId: keepApps.testingIntern.id, hiringResult: 'Shortlist', remarks: 'Keep-list internship shortlist' },
        ],
      },
      {
        id: stableId('assess-bp-shortlisted-drive'),
        employerId: employer.id,
        uploadedBy: employer.user_id,
        driveId: stableId('drive-alias2-shortlisted'),
        fileName: 'Brightpath_Westbridge_shortlisted_drive_results.csv',
        rows: [
          { student: students.a2, applicationId: stableId('da-a2-shortlisted'), hiringResult: 'Shortlist', remarks: 'Drive interview shortlist' },
        ],
      },
      {
        id: stableId('assess-bp-graduate-drive'),
        employerId: employer.id,
        uploadedBy: employer.user_id,
        driveId: graduateDrive.id,
        fileName: 'Brightpath_Westbridge_graduate_drive_results.csv',
        rows: [
          { student: students.a2, applicationId: keepApps.graduate.id, hiringResult: 'Select', remarks: 'Drive selection already recorded on the application' },
        ],
      },
      {
        id: stableId('assess-bp-plus4-drive'),
        employerId: employer.id,
        uploadedBy: employer.user_id,
        driveId: stableId('drive-plus4-shortlisted'),
        fileName: 'Brightpath_Westbridge_plus4_drive_results.csv',
        rows: [
          { student: students.p4, applicationId: stableId('da-p4-shortlisted'), hiringResult: 'Shortlist', remarks: 'Placed student remaining shortlist example' },
        ],
      },
      {
        id: stableId('assess-bp-alumni-jobs'),
        employerId: employer.id,
        uploadedBy: employer.user_id,
        jobId: keepJobs.backend.id,
        fileName: 'Brightpath_Westbridge_senior_backend_results.csv',
        rows: [
          { student: students.a3, applicationId: keepApps.backend.id, hiringResult: 'Select', remarks: 'Alumni job selection' },
        ],
      },
      {
        id: stableId('assess-bp-platform-job'),
        employerId: employer.id,
        uploadedBy: employer.user_id,
        jobId: keepJobs.platform.id,
        fileName: 'Brightpath_Westbridge_platform_results.csv',
        rows: [
          { student: students.a3, applicationId: keepApps.platform.id, hiringResult: 'Shortlist', remarks: 'Alumni job shortlist' },
        ],
      },
      {
        id: stableId('assess-qa-intern'),
        employerId: secondEmployer.id,
        uploadedBy: secondEmployer.user_id,
        jobId: stableId('job-qa-intern'),
        fileName: 'QATestCo_Westbridge_intern_results.csv',
        rows: [
          { student: students.a2, applicationId: stableId('pa-a2-qa-intern'), hiringResult: 'Shortlist', remarks: 'Second employer shortlist; Meera stays unrestricted' },
        ],
      },
      {
        id: stableId('assess-qa-drive'),
        employerId: secondEmployer.id,
        uploadedBy: secondEmployer.user_id,
        driveId: stableId('drive-qa-campus'),
        fileName: 'QATestCo_Westbridge_drive_results.csv',
        rows: [
          { student: students.a2, applicationId: stableId('da-a2-qa-drive'), hiringResult: 'Shortlist', remarks: 'Second employer drive shortlist' },
        ],
      },
      {
        id: stableId('assess-qa-role'),
        employerId: secondEmployer.id,
        uploadedBy: secondEmployer.user_id,
        jobId: stableId('job-qa-role'),
        fileName: 'QATestCo_Westbridge_jobs_results.csv',
        rows: [
          { student: students.a3, applicationId: stableId('pa-a3-qa-role'), hiringResult: 'Shortlist', remarks: 'Alumni shortlist on QA Test Co full-time role; Brightpath already holds the alumni jobs claim' },
        ],
      },
    ];

    created.ids.assessmentUploads = [];
    created.ids.assessmentCsvFiles = [];
    await client.query(
      `DELETE FROM employer_assessment_rows WHERE upload_id = ANY($1::uuid[])`,
      [[stableId('assess-qa-intern'), stableId('assess-qa-drive'), stableId('assess-qa-role')]],
    );
    const uploadBase = Date.now();
    for (const [index, upload] of assessmentUploads.entries()) {
      upload.createdAt = new Date(uploadBase + index * 1000).toISOString();
      const csvRows = upload.rows.map((row) =>
        csvRow(row.student, {
          driveId: upload.driveId,
          jobId: upload.jobId,
          employerId: upload.employerId,
          hiringResult: row.hiringResult,
          remarks: row.remarks,
        }),
      );
      created.ids.assessmentCsvFiles.push(writeAssessmentCsv(upload.fileName, csvRows));
      await upsertAssessmentUpload(client, { ...upload, rowCount: upload.rows.length });
      created.ids.assessmentUploads.push(upload.id);
      for (const row of upload.rows) {
        await upsertAssessmentRow(client, {
          id: stableId(`assess-row-${upload.id}-${row.student.id}`),
          uploadId: upload.id,
          studentId: row.student.id,
          applicationId: row.applicationId,
          rollNumber: row.student.roll,
          hiringResult: row.hiringResult,
          remarks: row.remarks,
          candidateName: row.student.name,
          driveId: upload.driveId || null,
        });
      }
    }
    created.ids.assessmentCsvFiles.push(
      writeAssessmentCsv('QATestCo_Westbridge_intern_fcfs_reject_sample.csv', [
        csvRow(students.p4, {
          jobId: stableId('job-qa-intern'),
          employerId: secondEmployer.id,
          hiringResult: 'Select',
          remarks: 'Sample only. Karthik is already confirmed by Brightpath, so a Select row is rejected.',
        }),
      ]),
    );
    created.ids.daiAssessmentUploadId = DAI_UPLOAD_ID;
    created.modified.daiAssessment = {
      fromStudentId: created.previous.daiAssessment?.student_profile_id || null,
      toStudentId: p4,
      hiringResult: 'Select',
    };

    if (alias6User?.id || alias6Profile?.id) {
      await deleteAlias6Account(client, alias6User?.id || null, alias6Profile?.id || null);
    }

    const alias2Lock = await one(
      client,
      `SELECT COUNT(*)::int AS n FROM program_applications pa
       JOIN job_postings jp ON jp.id = pa.job_id
       WHERE pa.student_id = $1 AND jp.job_type = 'internship' AND LOWER(TRIM(pa.status)) = 'selected'
         AND COALESCE(pa.is_deleted,false)=false`,
      [a2],
    );
    if (alias2Lock.n !== 0) throw new Error('alias2 must stay unlocked.');
    const plus4Lock = await one(
      client,
      `SELECT pa.status, sp.graduation_year, sp.batch_year, sp.joining_academic_year, sp.placement_status, sp.is_alumni
       FROM program_applications pa
       JOIN job_postings jp ON jp.id = pa.job_id
       JOIN student_profiles sp ON sp.id = pa.student_id
       WHERE pa.id = $1`,
      [daiApp.id],
    );
    if (
      plus4Lock?.status !== 'selected' ||
      Number(plus4Lock.graduation_year) !== 2026 ||
      Number(plus4Lock.batch_year) !== 2022 ||
      String(plus4Lock.joining_academic_year || '') !== '2022' ||
      plus4Lock.placement_status !== 'placed' ||
      plus4Lock.is_alumni
    ) {
      throw new Error('plus4 lock/placement preservation check failed.');
    }
    const alias2Verified = await one(client, `SELECT is_verified FROM student_profiles WHERE id = $1`, [a2]);
    if (alias2Verified?.is_verified !== false) throw new Error('alias2 unverified profile check failed.');
    const alias6Gone = await one(client, `SELECT id FROM users WHERE email = $1`, [ALIAS6_EMAIL]);
    if (alias6Gone) throw new Error('alias6 was not removed.');
    const competition = await one(
      client,
      `SELECT COUNT(*)::int AS n FROM program_applications
       WHERE job_id = $1 AND student_id = ANY($2::uuid[]) AND COALESCE(is_deleted,false)=false`,
      [stableId('job-intern-competition'), [a2, p4]],
    );
    if (competition.n !== 2) throw new Error('FCFS competition applications missing.');
    const qaApproved = await one(
      client,
      `SELECT status FROM employer_approvals WHERE tenant_id = $1 AND employer_id = $2`,
      [TENANT_ID, secondEmployer.id],
    );
    if (qaApproved?.status !== 'approved') throw new Error('QA Test Co Westbridge approval missing.');
    const invalidAlumniCampus = await one(
      client,
      `SELECT COUNT(*)::int AS n
       FROM (
         SELECT pa.student_id
         FROM program_applications pa
         JOIN job_postings jp ON jp.id = pa.job_id
         JOIN student_profiles sp ON sp.id = pa.student_id
         WHERE sp.tenant_id = $1 AND COALESCE(pa.is_deleted,false)=false
           AND (
             (COALESCE(sp.is_alumni,false) AND jp.job_type IN ('internship','short_project','hackathon'))
             OR (NOT COALESCE(sp.is_alumni,false) AND jp.job_type IN ('full_time','contract'))
           )
         UNION ALL
         SELECT a.student_id
         FROM applications a
         JOIN student_profiles sp ON sp.id = a.student_id
         WHERE sp.tenant_id = $1 AND COALESCE(sp.is_alumni,false) AND COALESCE(a.is_deleted,false)=false
       ) bad`,
      [TENANT_ID],
    );
    if (invalidAlumniCampus.n !== 0) {
      throw new Error('Showcase still has campus/alumni applications that the student portal would reject.');
    }
    const daiAssess = await one(
      client,
      `SELECT student_profile_id, hiring_result, roll_number FROM employer_assessment_rows WHERE id = $1`,
      [DAI_ASSESS_ROW_ID],
    );
    if (daiAssess?.student_profile_id !== p4 || daiAssess.hiring_result !== 'Select' || daiAssess.roll_number !== students.p4.roll) {
      throw new Error('Data Analyst Intern assessment row was not corrected.');
    }
    const alias2SelectAssess = await one(
      client,
      `SELECT COUNT(*)::int AS n
       FROM employer_assessment_rows ear
       JOIN employer_assessment_uploads eau ON eau.id = ear.upload_id
       WHERE ear.student_profile_id = $1 AND LOWER(TRIM(COALESCE(ear.hiring_result,''))) = 'select'
         AND COALESCE(eau.is_deleted,false)=false AND eau.tenant_id = $2`,
      [a2, TENANT_ID],
    );
    if (alias2SelectAssess.n !== 1) {
      throw new Error('alias2 should keep only the existing Graduate Software Engineer Drive Select assessment.');
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }

  const counts = {
    unusedInternshipsAlias2: (
      await one(
        client,
        `SELECT COUNT(*)::int AS n
         FROM job_postings jp
         JOIN job_posting_visibility jpv ON jpv.job_id = jp.id AND jpv.tenant_id = $1
         WHERE jp.title LIKE $2 AND jp.job_type = 'internship' AND jp.status = 'published' AND jpv.college_status = 'approved'
           AND NOT EXISTS (SELECT 1 FROM program_applications pa WHERE pa.job_id = jp.id AND pa.student_id = $3 AND COALESCE(pa.is_deleted,false)=false)
           AND NOT EXISTS (SELECT 1 FROM student_application_drafts d WHERE d.job_id = jp.id AND d.student_id = $3)
           AND NOT EXISTS (SELECT 1 FROM student_opportunity_exclusions e WHERE e.job_id = jp.id AND e.student_id = $3)`,
        [TENANT_ID, `${PREFIX}%`, (await one(client, `SELECT sp.id FROM student_profiles sp JOIN users u ON u.id = sp.user_id WHERE u.email = $1`, [ALIAS2_EMAIL])).id],
      )
    ).n,
    unusedProjects: (
      await one(
        client,
        `SELECT COUNT(*)::int AS n FROM job_postings jp
         JOIN job_posting_visibility jpv ON jpv.job_id = jp.id AND jpv.tenant_id = $1
         WHERE jp.title LIKE $2 AND jp.job_type = 'short_project' AND jp.status = 'published' AND jpv.college_status = 'approved'
           AND NOT EXISTS (SELECT 1 FROM program_applications pa WHERE pa.job_id = jp.id AND COALESCE(pa.is_deleted,false)=false)`,
        [TENANT_ID, `${PREFIX}%`],
      )
    ).n,
    unusedHackathons: (
      await one(
        client,
        `SELECT COUNT(*)::int AS n FROM job_postings jp
         JOIN job_posting_visibility jpv ON jpv.job_id = jp.id AND jpv.tenant_id = $1
         WHERE jp.title LIKE $2 AND jp.job_type = 'hackathon' AND jp.status = 'published' AND jpv.college_status = 'approved'
           AND NOT EXISTS (SELECT 1 FROM program_applications pa WHERE pa.job_id = jp.id AND COALESCE(pa.is_deleted,false)=false)`,
        [TENANT_ID, `${PREFIX}%`],
      )
    ).n,
    unusedAlumniJobs: (
      await one(
        client,
        `SELECT COUNT(*)::int AS n FROM job_postings jp
         JOIN job_posting_visibility jpv ON jpv.job_id = jp.id AND jpv.tenant_id = $1
         WHERE jp.title LIKE $2 AND jp.job_type IN ('full_time','contract') AND jp.status = 'published' AND jpv.college_status = 'approved'
           AND NOT EXISTS (SELECT 1 FROM program_applications pa WHERE pa.job_id = jp.id)
           AND NOT EXISTS (SELECT 1 FROM student_opportunity_exclusions e WHERE e.job_id = jp.id)`,
        [TENANT_ID, `${PREFIX}%`],
      )
    ).n,
    unusedApprovedDrivesAlias2: (
      await one(
        client,
        `SELECT COUNT(*)::int AS n FROM placement_drives d
         WHERE d.tenant_id = $1 AND d.title LIKE $2 AND d.status IN ('approved','scheduled')
           AND NOT EXISTS (
             SELECT 1 FROM applications a
             JOIN student_profiles sp ON sp.id = a.student_id
             JOIN users u ON u.id = sp.user_id
             WHERE a.drive_id = d.id AND u.email = $3 AND COALESCE(a.is_deleted,false)=false
           )
           AND NOT EXISTS (
             SELECT 1 FROM student_application_drafts df
             JOIN student_profiles sp ON sp.id = df.student_id
             JOIN users u ON u.id = sp.user_id
             WHERE df.drive_id = d.id AND u.email = $3
           )
           AND NOT EXISTS (
             SELECT 1 FROM student_opportunity_exclusions e
             JOIN student_profiles sp ON sp.id = e.student_id
             JOIN users u ON u.id = sp.user_id
             WHERE e.drive_id = d.id AND u.email = $3
           )`,
        [TENANT_ID, `${PREFIX}%`, ALIAS2_EMAIL],
      )
    ).n,
  };

  created.counts = counts;
  created.ids.alias6UserId = null;
  created.ids.alias6StudentId = null;
  created.ids.alias6CvId = null;
  fs.mkdirSync(MANIFEST_DIR, { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(created, null, 2));
  console.log(JSON.stringify({ ok: true, alias6Removed: true, counts, manifest: MANIFEST_PATH }, null, 2));
  await client.end();
}

main().catch((err) => {
  console.error(String(err.message || err));
  process.exit(1);
});
