/** Apply parsed admin student fields to users + student_profiles (+ skills). */
import { normalizeJobTypes, normalizeWillingToTravel } from '@/lib/studentJobPreferences';

async function preferenceColumnsReady(client) {
  const result = await client.query(
    `SELECT COUNT(*)::int AS n
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'student_profiles'
       AND column_name IN ('preferred_job_titles', 'preferred_work_modes')`,
  );
  return result.rows[0]?.n === 2;
}

async function travelColumnReady(client) {
  const result = await client.query(
    `SELECT 1
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'student_profiles'
       AND column_name = 'willing_to_travel'
     LIMIT 1`,
  );
  return result.rows.length > 0;
}

async function jobTypesColumnReady(client) {
  const result = await client.query(
    `SELECT 1
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'student_profiles'
       AND column_name = 'preferred_job_types'
     LIMIT 1`,
  );
  return result.rows.length > 0;
}

/** College re-add of an existing roll must not wipe stored preferences. */
export async function copyStoredPreferencesOntoProfile(client, profileId, profile) {
  const titlesReady = await preferenceColumnsReady(client);
  const travelReady = await travelColumnReady(client);
  const jobTypesReady = await jobTypesColumnReady(client);
  const cols = ['expected_salary_min', 'expected_salary_max', 'preferred_locations', 'willing_to_relocate'];
  if (titlesReady) cols.push('preferred_job_titles', 'preferred_work_modes');
  if (travelReady) cols.push('willing_to_travel');
  if (jobTypesReady) cols.push('preferred_job_types');
  const stored = await client.query(
    `SELECT ${cols.join(', ')} FROM student_profiles WHERE id = $1::uuid`,
    [profileId],
  );
  const row = stored.rows[0];
  if (!row) return;
  profile.expected_salary_min = row.expected_salary_min;
  profile.expected_salary_max = row.expected_salary_max;
  profile.preferred_locations = row.preferred_locations;
  profile.willing_to_relocate = row.willing_to_relocate !== false;
  if (titlesReady) {
    profile.preferred_job_titles = row.preferred_job_titles;
    profile.preferred_work_modes = row.preferred_work_modes;
  }
  if (travelReady) profile.willing_to_travel = row.willing_to_travel;
  if (jobTypesReady) profile.preferred_job_types = row.preferred_job_types;
}

function listOrNull(list) {
  return Array.isArray(list) && list.length ? list : null;
}

export async function applyCollegeStudentUserFields(client, userId, userFields) {
  if (!userId || !userFields) return;
  const phone = userFields.phone ?? null;
  const communicationEmail = userFields.communication_email ?? null;
  const avatarUrl = userFields.avatar_url ?? null;
  await client.query(
    `UPDATE users SET
       phone = COALESCE($2, phone),
       communication_email = COALESCE($3, communication_email),
       avatar_url = COALESCE($4, avatar_url),
       updated_at = NOW()
     WHERE id = $1::uuid`,
    [userId, phone, communicationEmail, avatarUrl],
  );
}

export async function upsertCollegeStudentProfileRow(
  client,
  { userId, tenantId, rollNumber, profile, auxProfile, existingAux },
) {
  const mergedAux = {
    ...(existingAux && typeof existingAux === 'object' ? existingAux : {}),
    ...auxProfile,
  };
  const ready = await preferenceColumnsReady(client);
  const travelReady = await travelColumnReady(client);
  const jobTypesReady = await jobTypesColumnReady(client);
  let extraCols = '';
  let extraVals = '';
  let extraUpdate = '';
  const extraParams = [];
  let nextParam = 33;
  if (ready) {
    extraCols += ', preferred_job_titles, preferred_work_modes';
    extraVals += `, $${nextParam}, $${nextParam + 1}`;
    extraUpdate += `,
       preferred_job_titles = EXCLUDED.preferred_job_titles,
       preferred_work_modes = EXCLUDED.preferred_work_modes`;
    extraParams.push(listOrNull(profile.preferred_job_titles), listOrNull(profile.preferred_work_modes));
    nextParam += 2;
  }
  if (travelReady) {
    extraCols += ', willing_to_travel';
    extraVals += `, $${nextParam}`;
    extraUpdate += `,
       willing_to_travel = EXCLUDED.willing_to_travel`;
    extraParams.push(normalizeWillingToTravel(profile.willing_to_travel));
    nextParam += 1;
  }
  if (jobTypesReady) {
    extraCols += ', preferred_job_types';
    extraVals += `, $${nextParam}`;
    extraUpdate += `,
       preferred_job_types = EXCLUDED.preferred_job_types`;
    extraParams.push(listOrNull(normalizeJobTypes(profile.preferred_job_types)));
  }

  const result = await client.query(
    `INSERT INTO student_profiles (
       user_id, tenant_id, roll_number, enrollment_number, department, branch,
       batch_year, graduation_year, joining_academic_year, semester_number, program_duration_years,
       cgpa, tenth_percentage, twelfth_percentage,
       diploma_percentage, backlogs_active, backlogs_history, gender, category,
       date_of_birth, placement_status, is_verified, bio, linkedin_url, github_url,
       portfolio_url, resume_url, expected_salary_min, expected_salary_max,
       preferred_locations, willing_to_relocate, aux_profile${extraCols}
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17,
       $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32::jsonb${extraVals}
     )
     ON CONFLICT (user_id) DO UPDATE SET
       department = EXCLUDED.department,
       branch = EXCLUDED.branch,
       enrollment_number = COALESCE(EXCLUDED.enrollment_number, student_profiles.enrollment_number),
       batch_year = EXCLUDED.batch_year,
       graduation_year = EXCLUDED.graduation_year,
       joining_academic_year = EXCLUDED.joining_academic_year,
       semester_number = EXCLUDED.semester_number,
       program_duration_years = EXCLUDED.program_duration_years,
       cgpa = EXCLUDED.cgpa,
       tenth_percentage = EXCLUDED.tenth_percentage,
       twelfth_percentage = EXCLUDED.twelfth_percentage,
       diploma_percentage = EXCLUDED.diploma_percentage,
       backlogs_active = EXCLUDED.backlogs_active,
       backlogs_history = EXCLUDED.backlogs_history,
       gender = EXCLUDED.gender,
       category = EXCLUDED.category,
       date_of_birth = COALESCE(EXCLUDED.date_of_birth, student_profiles.date_of_birth),
       placement_status = EXCLUDED.placement_status,
       is_verified = EXCLUDED.is_verified,
       bio = EXCLUDED.bio,
       linkedin_url = EXCLUDED.linkedin_url,
       github_url = EXCLUDED.github_url,
       portfolio_url = EXCLUDED.portfolio_url,
       resume_url = EXCLUDED.resume_url,
       expected_salary_min = EXCLUDED.expected_salary_min,
       expected_salary_max = EXCLUDED.expected_salary_max,
       preferred_locations = EXCLUDED.preferred_locations,
       willing_to_relocate = EXCLUDED.willing_to_relocate,
       aux_profile = EXCLUDED.aux_profile${extraUpdate},
       archived_at = NULL,
       archived_by = NULL,
       updated_at = NOW()
     RETURNING id, aux_profile`,
    [
      userId,
      tenantId,
      rollNumber,
      profile.enrollment_number,
      profile.department,
      profile.branch,
      profile.batch_year,
      profile.graduation_year,
      profile.joining_academic_year,
      profile.semester_number ?? null,
      profile.program_duration_years ?? 4,
      profile.cgpa,
      profile.tenth_percentage,
      profile.twelfth_percentage,
      profile.diploma_percentage,
      profile.backlogs_active,
      profile.backlogs_history,
      profile.gender,
      profile.category,
      profile.date_of_birth || null,
      profile.placement_status,
      profile.is_verified,
      profile.bio,
      profile.linkedin_url,
      profile.github_url,
      profile.portfolio_url,
      profile.resume_url,
      profile.expected_salary_min,
      profile.expected_salary_max,
      listOrNull(profile.preferred_locations),
      profile.willing_to_relocate,
      JSON.stringify(mergedAux),
      ...extraParams,
    ],
  );
  return result.rows[0];
}

export async function updateCollegeStudentProfileRow(
  client,
  { profileId, tenantId, profile, auxProfile },
) {
  const existing = await client.query(
    `SELECT aux_profile FROM student_profiles WHERE id = $1::uuid AND tenant_id = $2::uuid`,
    [profileId, tenantId],
  );
  if (!existing.rows.length) return null;

  const existingAux = existing.rows[0].aux_profile;
  const mergedAux = {
    ...(existingAux && typeof existingAux === 'object' ? existingAux : {}),
    ...auxProfile,
  };
  const ready = await preferenceColumnsReady(client);
  const travelReady = await travelColumnReady(client);
  const jobTypesReady = await jobTypesColumnReady(client);
  const extraParams = [];
  let extraSql = '';
  let nextParam = 32;
  if (ready) {
    extraSql += `preferred_job_titles = $${nextParam}, preferred_work_modes = $${nextParam + 1},`;
    extraParams.push(listOrNull(profile.preferred_job_titles), listOrNull(profile.preferred_work_modes));
    nextParam += 2;
  }
  if (travelReady) {
    extraSql += `willing_to_travel = $${nextParam},`;
    extraParams.push(normalizeWillingToTravel(profile.willing_to_travel));
    nextParam += 1;
  }
  if (jobTypesReady) {
    extraSql += `preferred_job_types = $${nextParam},`;
    extraParams.push(listOrNull(normalizeJobTypes(profile.preferred_job_types)));
  }

  await client.query(
    `UPDATE student_profiles SET
       department = $3,
       branch = $4,
       enrollment_number = $5,
       batch_year = $6,
       graduation_year = $7,
       joining_academic_year = $8,
       semester_number = $9,
       program_duration_years = $10,
       cgpa = $11,
       tenth_percentage = $12,
       twelfth_percentage = $13,
       diploma_percentage = $14,
       backlogs_active = $15,
       backlogs_history = $16,
       gender = $17,
       category = $18,
       date_of_birth = $19,
       placement_status = $20,
       is_verified = $21,
       bio = $22,
       linkedin_url = $23,
       github_url = $24,
       portfolio_url = $25,
       resume_url = $26,
       expected_salary_min = $27,
       expected_salary_max = $28,
       preferred_locations = $29,
       willing_to_relocate = $30,
       aux_profile = $31::jsonb,
       ${extraSql}
       updated_at = NOW()
     WHERE id = $1::uuid AND tenant_id = $2::uuid`,
    [
      profileId,
      tenantId,
      profile.department,
      profile.branch,
      profile.enrollment_number,
      profile.batch_year,
      profile.graduation_year,
      profile.joining_academic_year,
      profile.semester_number ?? null,
      profile.program_duration_years ?? 4,
      profile.cgpa,
      profile.tenth_percentage,
      profile.twelfth_percentage,
      profile.diploma_percentage,
      profile.backlogs_active,
      profile.backlogs_history,
      profile.gender,
      profile.category,
      profile.date_of_birth || null,
      profile.placement_status,
      profile.is_verified,
      profile.bio,
      profile.linkedin_url,
      profile.github_url,
      profile.portfolio_url,
      profile.resume_url,
      profile.expected_salary_min,
      profile.expected_salary_max,
      listOrNull(profile.preferred_locations),
      profile.willing_to_relocate,
      JSON.stringify(mergedAux),
      ...extraParams,
    ],
  );
  return profileId;
}

export async function replaceStudentSkills(client, profileId, skills) {
  await client.query('DELETE FROM student_skills WHERE student_id = $1::uuid', [profileId]);
  for (const skill of skills) {
    await client.query(
      'INSERT INTO student_skills (student_id, skill_name) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [profileId, skill.trim()],
    );
  }
}
