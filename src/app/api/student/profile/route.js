import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query, transaction } from '@/lib/db';
import { profileFromDb, payloadToDbParts } from '@/lib/studentProfileDbMap';
import { resolveStudentResumeUrl, resolveStudentResumeFileName } from '@/lib/studentResumeUrl';
import { validateStudentAcademicScores } from '@/lib/validators';
import { validateStudentProfileSaveFields } from '@/lib/apiInputValidation';
import { pickStudentProfileSaveFields, pickStudentProfileSection } from '@/lib/studentProfileSaveSections';
import { resolveAlumniStudentFlag } from '@/lib/studentAlumniServer';
import {
  applyCollegeControlledProfileFields,
  checkStudentCollegeFieldViolations,
  mergeStudentAuxProfilePreservingCollegeFields,
} from '@/lib/studentCollegeControlledFields';
import { clearStudentCollegeProfileVerification } from '@/lib/studentCollegeProfileVerification';
import { getGenderValidationError } from '@/lib/studentGender';
import { hasColumn } from '@/lib/migrationReady';
import {
  JOB_TYPES_UNAVAILABLE_MESSAGE,
  PREFERENCE_CONFLICT_MESSAGE,
  TRAVEL_UNAVAILABLE_MESSAGE,
  baselineWithOmittedPreferenceKeys,
  jobTypesRequested,
  normalizeWillingToTravel,
  preferencesEqual,
  snapshotPreferences,
  storedPreferenceList,
  travelValueRequested,
  validateJobTypes,
  validateWillingToTravel,
} from '@/lib/studentJobPreferences';

export const dynamic = 'force-dynamic';
import { withApiHandlers } from '@/lib/platformErrorRoute';
export const revalidate = 0;




async function ensureStudentProfileRow(userId) {
  const ins = await query(
    `INSERT INTO student_profiles (user_id, tenant_id, batch_year, graduation_year)
     SELECT u.id, u.tenant_id,
            EXTRACT(YEAR FROM NOW())::int - 4,
            EXTRACT(YEAR FROM NOW())::int
     FROM users u
     WHERE u.id = $1::uuid AND u.role = 'student'
       AND NOT EXISTS (SELECT 1 FROM student_profiles sp WHERE sp.user_id = u.id)
     RETURNING id`,
    [userId]
  );
  return ins.rows[0]?.id || null;
}

async function hasAuxProfileColumn() {
  const res = await query(
    `SELECT 1
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'student_profiles'
       AND column_name = 'aux_profile'
     LIMIT 1`
  );
  return res.rows.length > 0;
}

async function __platform_GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || session.user.role !== 'student') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureStudentProfileRow(session.user.id);

    const row = await query(
      `SELECT sp.*, u.email AS account_email, u.communication_email, u.phone AS user_phone, u.avatar_url
       FROM student_profiles sp
       INNER JOIN users u ON u.id = sp.user_id
       WHERE sp.user_id = $1::uuid`,
      [session.user.id]
    );

    if (!row.rows.length) {
      return NextResponse.json({ error: 'Student profile not found' }, { status: 404 });
    }

    const sp = row.rows[0];
    const skills = await query(
      `SELECT skill_name FROM student_skills WHERE student_id = $1::uuid ORDER BY created_at ASC`,
      [sp.id]
    );
    const projects = await query(
      `SELECT title, description, tech_stack, project_url, github_url, start_date, end_date
       FROM student_projects
       WHERE student_id = $1::uuid
       ORDER BY COALESCE(end_date, start_date) DESC NULLS LAST, created_at DESC`,
      [sp.id]
    );
    const documents = await query(
      `SELECT document_type, document_name, file_url, uploaded_at
       FROM student_documents
       WHERE student_id = $1::uuid
       ORDER BY uploaded_at DESC`,
      [sp.id],
    );
    const documentRows = documents.rows.map((row) => ({
      type: row.document_type,
      name: row.document_name,
      url: row.file_url,
      uploadedAt: row.uploaded_at,
    }));

    const profile = profileFromDb({
      sp,
      skills: skills.rows,
      projects: projects.rows,
      accountEmail: sp.account_email,
      communicationEmail: sp.communication_email,
      userPhone: sp.user_phone,
      avatarUrl: sp.avatar_url,
    });
    profile.resumeUrl = resolveStudentResumeUrl({
      resumeUrl: sp.resume_url,
      documents: documentRows,
    });
    profile.cvFileName = resolveStudentResumeFileName({
      resumeUrl: profile.resumeUrl || sp.resume_url,
      documents: documentRows,
      cvFileName: profile.cvFileName,
    });

    const isAlumni = await resolveAlumniStudentFlag(session.user.id, session.user);
    profile.isAlumni = isAlumni;

    return NextResponse.json({ profile, isAlumni });
  } catch (e) {
    console.error('GET /api/student/profile', e);
    return NextResponse.json({ error: 'Failed to load profile' }, { status: 500 });
  }
}

async function __platform_PUT(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id || session.user.role !== 'student') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));

    const forbiddenNameFields = ['firstName', 'lastName', 'first_name', 'last_name', 'name', 'fullName'];
    for (const field of forbiddenNameFields) {
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        return NextResponse.json(
          { error: 'Your name cannot be changed here. Contact your placement office or super admin.' },
          { status: 403 }
        );
      }
    }

    await ensureStudentProfileRow(session.user.id);

    // The stored profile (same read as GET). Fields not in this request keep these values: partial saves.
    const existingRes = await query(
      `SELECT sp.*, u.email AS account_email, u.communication_email, u.phone AS user_phone, u.avatar_url
       FROM student_profiles sp
       INNER JOIN users u ON u.id = sp.user_id
       WHERE sp.user_id = $1::uuid`,
      [session.user.id],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      return NextResponse.json({ error: 'Student profile not found' }, { status: 404 });
    }

    const collegeFieldErr = checkStudentCollegeFieldViolations(body, existing);
    if (collegeFieldErr) {
      return NextResponse.json({ error: collegeFieldErr }, { status: 403 });
    }

    // Only the fields this save sent (each profile section saves its own fields).
    const incoming = pickStudentProfileSaveFields(body);
    const sent = (key) => Object.prototype.hasOwnProperty.call(incoming, key);
    if (!Object.keys(incoming).length) {
      return NextResponse.json({ error: 'Nothing to save. Change a section and save it again.' }, { status: 400 });
    }

    if (sent('gender')) {
      const genderErr = getGenderValidationError(incoming.gender);
      if (genderErr) {
        return NextResponse.json({ error: genderErr }, { status: 400 });
      }
    }

    // Percentages: the same rule as before. CGPA is college-controlled and is not checked on a student save.
    if (sent('tenthPercentage') || sent('twelfthPercentage') || sent('diplomaPercentage')) {
      const academicErr = validateStudentAcademicScores({
        cgpa: null,
        tenthPercentage: incoming.tenthPercentage,
        twelfthPercentage: incoming.twelfthPercentage,
        diplomaPercentage: incoming.diplomaPercentage,
      });
      if (academicErr) {
        return NextResponse.json({ error: academicErr }, { status: 400 });
      }
    }

    const preferenceColumnsReady =
      (await hasColumn('student_profiles', 'preferred_job_titles')) &&
      (await hasColumn('student_profiles', 'preferred_work_modes'));
    const travelColumnReady = await hasColumn('student_profiles', 'willing_to_travel');
    const jobTypesColumnReady = await hasColumn('student_profiles', 'preferred_job_types');
    if (
      !preferenceColumnsReady &&
      ((sent('preferredJobTitles') && storedPreferenceList(incoming.preferredJobTitles).length) ||
        (sent('preferredWorkModes') && storedPreferenceList(incoming.preferredWorkModes).length))
    ) {
      return NextResponse.json(
        { error: 'Job preference fields are not available on this database yet.' },
        { status: 503 },
      );
    }
    if (sent('preferredJobTypes')) {
      const jobTypeCheck = validateJobTypes(incoming.preferredJobTypes);
      if (!jobTypeCheck.ok) {
        return NextResponse.json({ error: jobTypeCheck.error }, { status: 400 });
      }
      if (!jobTypesColumnReady && jobTypesRequested(incoming.preferredJobTypes)) {
        return NextResponse.json({ error: JOB_TYPES_UNAVAILABLE_MESSAGE }, { status: 503 });
      }
    }
    if (sent('willingToTravel')) {
      const travelCheck = validateWillingToTravel(incoming.willingToTravel);
      if (!travelCheck.ok) {
        return NextResponse.json({ error: travelCheck.error }, { status: 400 });
      }
      if (!travelColumnReady && travelValueRequested(incoming.willingToTravel)) {
        return NextResponse.json({ error: TRAVEL_UNAVAILABLE_MESSAGE }, { status: 503 });
      }
    }

    const incomingForValidation = {
      ...incoming,
      _storedPreferredLocations: storedPreferenceList(existing.preferred_locations),
      _storedPreferredJobTitles: storedPreferenceList(existing.preferred_job_titles),
    };
    if (sent('expectedSalaryMin') || sent('expectedSalaryMax')) {
      incomingForValidation.expectedSalaryMin = sent('expectedSalaryMin')
        ? incoming.expectedSalaryMin
        : existing.expected_salary_min;
      incomingForValidation.expectedSalaryMax = sent('expectedSalaryMax')
        ? incoming.expectedSalaryMax
        : existing.expected_salary_max;
    }

    // Every other rule, for the sent fields only (salary, backlogs, education, emails, phones).
    const fieldErr = validateStudentProfileSaveFields(incomingForValidation);
    if (fieldErr) {
      return NextResponse.json({ error: fieldErr }, { status: 400 });
    }

    const [storedSkills, storedProjects] = await Promise.all([
      query(`SELECT skill_name FROM student_skills WHERE student_id = $1::uuid ORDER BY created_at ASC`, [existing.id]),
      query(
        `SELECT title, description, tech_stack, project_url, github_url, start_date, end_date
         FROM student_projects
         WHERE student_id = $1::uuid
         ORDER BY COALESCE(end_date, start_date) DESC NULLS LAST, created_at DESC`,
        [existing.id],
      ),
    ]);
    const storedProfile = profileFromDb({
      sp: existing,
      skills: storedSkills.rows,
      projects: storedProjects.rows,
      accountEmail: existing.account_email,
      communicationEmail: existing.communication_email,
      userPhone: existing.user_phone,
      avatarUrl: existing.avatar_url,
    });
    const merged = { ...pickStudentProfileSection(storedProfile, null), ...incoming };

    let parts = payloadToDbParts(merged);
    parts = applyCollegeControlledProfileFields(parts, existing);
    parts.aux_profile = mergeStudentAuxProfilePreservingCollegeFields(
      existing.aux_profile,
      parts.aux_profile,
    );
    if (!sent('preferredLocations')) parts.preferred_locations = existing.preferred_locations ?? null;
    if (!sent('willingToRelocate')) parts.willing_to_relocate = existing.willing_to_relocate !== false;
    if (!sent('willingToTravel')) parts.willing_to_travel = normalizeWillingToTravel(existing.willing_to_travel);
    if (!sent('expectedSalaryMin')) parts.expected_salary_min = existing.expected_salary_min;
    if (!sent('expectedSalaryMax')) parts.expected_salary_max = existing.expected_salary_max;
    if (!sent('preferredJobTitles')) parts.preferred_job_titles = existing.preferred_job_titles ?? null;
    if (!sent('preferredWorkModes')) parts.preferred_work_modes = existing.preferred_work_modes ?? null;
    if (!sent('preferredJobTypes')) parts.preferred_job_types = existing.preferred_job_types ?? null;

    const isAlumni = await resolveAlumniStudentFlag(session.user.id, session.user);

    const auxProfileAvailable = await hasAuxProfileColumn();

    await transaction(async (client) => {
      const idRes = await client.query(`SELECT id FROM student_profiles WHERE user_id = $1::uuid`, [
        session.user.id,
      ]);
      if (!idRes.rows.length) {
        throw new Error('Student profile missing');
      }
      const studentProfileId = idRes.rows[0].id;

      const lockCols = [
        'expected_salary_min',
        'expected_salary_max',
        'preferred_locations',
        'willing_to_relocate',
      ];
      if (preferenceColumnsReady) lockCols.push('preferred_job_titles', 'preferred_work_modes');
      if (travelColumnReady) lockCols.push('willing_to_travel');
      if (jobTypesColumnReady) lockCols.push('preferred_job_types');
      const locked = await client.query(
        `SELECT ${lockCols.join(', ')} FROM student_profiles WHERE id = $1::uuid FOR UPDATE`,
        [studentProfileId],
      );
      const currentPrefs = locked.rows[0] || existing;
      const preferenceKeysSent =
        sent('expectedSalaryMin') ||
        sent('expectedSalaryMax') ||
        sent('preferredLocations') ||
        sent('preferredJobTitles') ||
        sent('preferredWorkModes') ||
        sent('preferredJobTypes') ||
        sent('willingToRelocate') ||
        sent('willingToTravel');
      if (!preferenceKeysSent) {
        parts.expected_salary_min = currentPrefs.expected_salary_min;
        parts.expected_salary_max = currentPrefs.expected_salary_max;
        parts.preferred_locations = currentPrefs.preferred_locations ?? null;
        parts.willing_to_relocate = currentPrefs.willing_to_relocate !== false;
        parts.willing_to_travel = normalizeWillingToTravel(currentPrefs.willing_to_travel);
        parts.preferred_job_titles = currentPrefs.preferred_job_titles ?? null;
        parts.preferred_work_modes = currentPrefs.preferred_work_modes ?? null;
        parts.preferred_job_types = currentPrefs.preferred_job_types ?? null;
      } else if (body.preferencesBaseline) {
        const current = snapshotPreferences({
          expectedSalaryMin: currentPrefs.expected_salary_min ?? '',
          expectedSalaryMax: currentPrefs.expected_salary_max ?? '',
          preferredLocations: currentPrefs.preferred_locations,
          preferredJobTitles: currentPrefs.preferred_job_titles,
          preferredWorkModes: currentPrefs.preferred_work_modes,
          preferredJobTypes: currentPrefs.preferred_job_types,
          willingToRelocate: currentPrefs.willing_to_relocate !== false,
          willingToTravel: normalizeWillingToTravel(currentPrefs.willing_to_travel),
        });
        const baseline = snapshotPreferences(
          baselineWithOmittedPreferenceKeys(body.preferencesBaseline, current),
        );
        const incomingPrefs = snapshotPreferences({
          expectedSalaryMin: sent('expectedSalaryMin') ? incoming.expectedSalaryMin : current.expectedSalaryMin,
          expectedSalaryMax: sent('expectedSalaryMax') ? incoming.expectedSalaryMax : current.expectedSalaryMax,
          preferredLocations: sent('preferredLocations') ? incoming.preferredLocations : current.preferredLocations,
          preferredJobTitles: sent('preferredJobTitles') ? incoming.preferredJobTitles : current.preferredJobTitles,
          preferredWorkModes: sent('preferredWorkModes') ? incoming.preferredWorkModes : current.preferredWorkModes,
          preferredJobTypes: sent('preferredJobTypes') ? incoming.preferredJobTypes : current.preferredJobTypes,
          willingToRelocate: sent('willingToRelocate') ? incoming.willingToRelocate : current.willingToRelocate,
          willingToTravel: sent('willingToTravel') ? incoming.willingToTravel : current.willingToTravel,
        });
        if (!preferencesEqual(current, baseline) && !preferencesEqual(incomingPrefs, current)) {
          const conflict = new Error(PREFERENCE_CONFLICT_MESSAGE);
          conflict.status = 409;
          throw conflict;
        }
      }

      const extraSets = [];
      const extraParams = [];
      let nextParam = auxProfileAvailable ? 21 : 20;
      if (preferenceColumnsReady) {
        extraSets.push(`preferred_job_titles = $${nextParam++}`, `preferred_work_modes = $${nextParam++}`);
        extraParams.push(parts.preferred_job_titles, parts.preferred_work_modes);
      }
      if (travelColumnReady) {
        extraSets.push(`willing_to_travel = $${nextParam++}`);
        extraParams.push(parts.willing_to_travel);
      }
      if (jobTypesColumnReady) {
        extraSets.push(`preferred_job_types = $${nextParam++}`);
        extraParams.push(parts.preferred_job_types);
      }
      const extraSql = extraSets.length ? `${extraSets.join(', ')},` : '';

      if (auxProfileAvailable) {
        await client.query(
          `UPDATE student_profiles SET
             department = $1,
             branch = $2,
             batch_year = $3,
             graduation_year = $4,
             tenth_percentage = $5,
             twelfth_percentage = $6,
             diploma_percentage = $7,
             backlogs_active = $8,
             backlogs_history = $9,
             gender = $10,
             bio = $11,
             linkedin_url = $12,
             github_url = $13,
             portfolio_url = $14,
             expected_salary_min = $15,
             expected_salary_max = $16,
             preferred_locations = $17,
             willing_to_relocate = $18,
             aux_profile = $19::jsonb,
             ${extraSql}
             updated_at = NOW()
           WHERE user_id = $20::uuid`,
          [
            parts.department,
            parts.branch,
            parts.batch_year,
            parts.graduation_year,
            parts.tenth_percentage,
            parts.twelfth_percentage,
            parts.diploma_percentage,
            parts.backlogs_active,
            parts.backlogs_history,
            parts.gender,
            parts.bio,
            parts.linkedin_url,
            parts.github_url,
            parts.portfolio_url,
            parts.expected_salary_min,
            parts.expected_salary_max,
            parts.preferred_locations,
            parts.willing_to_relocate,
            JSON.stringify(parts.aux_profile),
            session.user.id,
            ...extraParams,
          ]
        );
      } else {
        await client.query(
          `UPDATE student_profiles SET
             department = $1,
             branch = $2,
             batch_year = $3,
             graduation_year = $4,
             tenth_percentage = $5,
             twelfth_percentage = $6,
             diploma_percentage = $7,
             backlogs_active = $8,
             backlogs_history = $9,
             gender = $10,
             bio = $11,
             linkedin_url = $12,
             github_url = $13,
             portfolio_url = $14,
             expected_salary_min = $15,
             expected_salary_max = $16,
             preferred_locations = $17,
             willing_to_relocate = $18,
             ${extraSql}
             updated_at = NOW()
           WHERE user_id = $19::uuid`,
          [
            parts.department,
            parts.branch,
            parts.batch_year,
            parts.graduation_year,
            parts.tenth_percentage,
            parts.twelfth_percentage,
            parts.diploma_percentage,
            parts.backlogs_active,
            parts.backlogs_history,
            parts.gender,
            parts.bio,
            parts.linkedin_url,
            parts.github_url,
            parts.portfolio_url,
            parts.expected_salary_min,
            parts.expected_salary_max,
            parts.preferred_locations,
            parts.willing_to_relocate,
            session.user.id,
            ...extraParams,
          ]
        );
      }

      await client.query(`UPDATE users SET phone = $1, communication_email = $2, updated_at = NOW() WHERE id = $3::uuid`, [
        parts.user_phone,
        parts.user_communication_email,
        session.user.id,
      ]);

      // Student-edited fields require college/committee to re-mark Verified (informational only).
      await clearStudentCollegeProfileVerification(String(studentProfileId), client);

      // Skills and projects are rewritten only when their section was saved; otherwise they stay as they are.
      if (sent('skills')) {
        await client.query(`DELETE FROM student_skills WHERE student_id = $1::uuid`, [studentProfileId]);
        for (const skill of parts.skills) {
          await client.query(
            `INSERT INTO student_skills (student_id, skill_name, proficiency) VALUES ($1::uuid, $2, 'intermediate')`,
            [studentProfileId, skill]
          );
        }
      }

      if (sent('projects')) await client.query(`DELETE FROM student_projects WHERE student_id = $1::uuid`, [studentProfileId]);
      for (const project of sent('projects') ? parts.projects : []) {
        await client.query(
          `INSERT INTO student_projects
             (student_id, title, description, tech_stack, project_url, github_url, start_date, end_date)
           VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8)`,
          [
            studentProfileId,
            project.title || 'Untitled project',
            project.description || null,
            project.techStack.length ? project.techStack : null,
            project.projectUrl || null,
            project.githubUrl || null,
            project.startDate || null,
            project.endDate || null,
          ]
        );
      }
    });

    const refreshed = await query(
      `SELECT sp.*, u.email AS account_email, u.communication_email, u.phone AS user_phone, u.avatar_url
       FROM student_profiles sp
       INNER JOIN users u ON u.id = sp.user_id
       WHERE sp.user_id = $1::uuid`,
      [session.user.id]
    );
    const sp = refreshed.rows[0];
    const skills = await query(
      `SELECT skill_name FROM student_skills WHERE student_id = $1::uuid ORDER BY created_at ASC`,
      [sp.id]
    );
    const projects = await query(
      `SELECT title, description, tech_stack, project_url, github_url, start_date, end_date
       FROM student_projects
       WHERE student_id = $1::uuid
       ORDER BY COALESCE(end_date, start_date) DESC NULLS LAST, created_at DESC`,
      [sp.id]
    );
    const profile = profileFromDb({
      sp,
      skills: skills.rows,
      projects: projects.rows,
      accountEmail: sp.account_email,
      communicationEmail: sp.communication_email,
      userPhone: sp.user_phone,
      avatarUrl: sp.avatar_url,
    });
    profile.isAlumni = isAlumni;

    return NextResponse.json({ profile, isAlumni });
  } catch (e) {
    if (e?.status === 409) {
      return NextResponse.json({ error: e.message || PREFERENCE_CONFLICT_MESSAGE }, { status: 409 });
    }
    console.error('PUT /api/student/profile', e);
    return NextResponse.json({ error: 'Failed to save profile' }, { status: 500 });
  }
}


const __platformApiHandlers = withApiHandlers({
  GET: __platform_GET,
  PUT: __platform_PUT,
}, { context: 'api_student_profile' });
export const GET = __platformApiHandlers.GET;
export const PUT = __platformApiHandlers.PUT;
