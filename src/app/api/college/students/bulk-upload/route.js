import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { transaction, query } from '@/lib/db';
import { parseCsvLine } from '@/lib/csvParse';
import { parseStudentRow, validateStudentCsvHeaders } from '@/lib/collegeStudentsCsv';
import { prepareImportedStudentPhoto } from '@/lib/studentImportPhoto';
import { sendMail, sendStudentWelcomeEmails } from '@/lib/mailer';
import { mirrorInAppAlertToYopmail } from '@/lib/notificationService';
import { getSandboxDefaultPassword, getSandboxPasswordHash } from '@/lib/sandboxCredentials';
import {
  assertEmailAvailable,
  formatEmailDifferentTenantMessage,
  formatEmailInUseMessage,
} from '@/lib/userEmail';
import { parseStudentFullName, resolveStudentRollNumber } from '@/lib/validators';
import { resolveCollegeAdminTenantFromSession } from '@/lib/sessionTenant';

export const dynamic = 'force-dynamic';
import { withApiHandlers } from '@/lib/platformErrorRoute';
export const revalidate = 0;

async function __platform_POST(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'college_admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const tenantId = await resolveCollegeAdminTenantFromSession(session);
    if (!tenantId) {
      return NextResponse.json({ error: 'Tenant context missing' }, { status: 400 });
    }

    const formData = await req.formData();
    const file = formData.get('file');
    if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 });

    const text = await file.text();
    const allLines = text.split(/\r?\n/).filter((line) => line.trim() !== '');
    if (allLines.length < 2) return NextResponse.json({ error: 'File is empty' }, { status: 400 });

    const headerRow = parseCsvLine(allLines[0]);
    const headerCheck = validateStudentCsvHeaders(headerRow);
    if (!headerCheck.ok) {
      return NextResponse.json(
        {
          error: headerCheck.error,
          hint: 'Download the import template from Students and match its column headers exactly.',
        },
        { status: 400 },
      );
    }
    const idx = headerCheck.idx;

    let starterPassword;
    let starterPasswordHash;
    try {
      starterPassword = getSandboxDefaultPassword();
      starterPasswordHash = getSandboxPasswordHash();
    } catch (e) {
      console.error('Bulk upload: starting password not configured:', e.message);
      return NextResponse.json(
        { error: 'Student accounts cannot be created right now. Please contact PlacementHub support.' },
        { status: 503 },
      );
    }

    const results = await transaction(async (client) => {
      let processed = 0;
      const errors = [];
      const credentials = [];

      const shortRes = await client.query(
        'SELECT short_code, name FROM tenants WHERE id = $1',
        [tenantId],
      );
      const shortCode = shortRes.rows[0]?.short_code || '';
      const collegeName = shortRes.rows[0]?.name || '';

      for (let i = 1; i < allLines.length; i++) {
        const cells = parseCsvLine(allLines[i]);
        if (cells.every((c) => !String(c || '').trim())) continue;

        const line = i + 1;
        const parsed = parseStudentRow(cells, idx, line, { strictNoBlanks: true });
        if (!parsed.ok) {
          errors.push(parsed.error);
          continue;
        }

        const s = parsed.student;
        const email = s.email;
        const name = s.name;
        const rollRaw = s.roll;

        const nameParsed = parseStudentFullName(name);
        if (nameParsed.error) {
          errors.push(`Row ${line}: ${nameParsed.error}`);
          continue;
        }

        const rollResolved = resolveStudentRollNumber(rollRaw, shortCode);
        if (rollResolved.error) {
          errors.push(`Row ${line}: ${rollResolved.error}`);
          continue;
        }
        const roll = rollResolved.rollNumber;
        const rowSystemId = rollResolved.systemId;

        // Each row gets its own savepoint, so a failed row is undone without affecting the others.
        await client.query('SAVEPOINT import_row');
        const credentialsBefore = credentials.length;

        try {
          const { firstName, lastName, fullName } = nameParsed;

          const existingByRoll = await client.query(
            `SELECT u.id, u.tenant_id, u.email, u.first_name, u.last_name, sp.roll_number
             FROM student_profiles sp
             JOIN users u ON u.id = sp.user_id
             WHERE sp.tenant_id = $1 AND LOWER(sp.roll_number) = LOWER($2)
             LIMIT 1`,
            [tenantId, roll],
          );

          let userId;

          if (existingByRoll.rows.length) {
            const ex = existingByRoll.rows[0];
            const existingName = [ex.first_name, ex.last_name].filter(Boolean).join(' ');
            if (existingName.toLowerCase() !== fullName.toLowerCase()) {
              throw new Error(
                `Roll No "${roll}" already belongs to "${existingName}" — Name cannot be changed via import. ` +
                  `To update placement results, keep Name and Email unchanged.`,
              );
            }
            if (ex.email.toLowerCase() !== email.toLowerCase()) {
              throw new Error(
                `Roll No "${roll}" is linked to email "${ex.email}" — Email cannot be changed via import. ` +
                  `Use the correct email for this student.`,
              );
            }

            userId = ex.id;
            await client.query(
              'UPDATE users SET role = $1, is_active = true, updated_at = NOW() WHERE id = $2',
              ['student', userId],
            );
          } else {
            try {
              await assertEmailAvailable(client, email, { tenantId });
            } catch (e) {
              if (e.message === 'EMAIL_DIFFERENT_TENANT') {
                throw new Error(formatEmailDifferentTenantMessage(email));
              }
              if (e.message === 'EMAIL_EXISTS') {
                throw new Error(formatEmailInUseMessage(e.existing, { email }));
              }
              throw e;
            }

            const newUser = await client.query(
              `INSERT INTO users (tenant_id, email, communication_email, password_hash, role, first_name, last_name, is_verified, is_active, email_verified_at)
               VALUES ($1, $2, $2, $3, 'student', $4, $5, true, true, NOW()) RETURNING id`,
              [tenantId, email, starterPasswordHash, firstName || 'Student', lastName],
            );
            userId = newUser.rows[0].id;
            credentials.push({
              email,
              tempPass: starterPassword,
              firstName: firstName || 'Student',
              systemId: rowSystemId,
              collegeName,
            });
          }

          let importedPhoto = null;
          if (s.photo) {
            const currentPhoto = await client.query(`SELECT avatar_url FROM users WHERE id = $1`, [userId]);
            importedPhoto = await prepareImportedStudentPhoto({
              incoming: s.photo,
              userId,
              current: currentPhoto.rows[0]?.avatar_url || '',
            });
          }

          // Optional columns are written only when the cell is filled.
          const batchValue = s.joiningAcademicYear || s.batch || null;
          const auxPatch = {};
          if (batchValue) {
            auxPatch.batchLabel = batchValue;
            auxPatch.joiningAcademicYear = batchValue;
          }
          if (s.academicYear) auxPatch.academicYearLabel = s.academicYear;
          if (s.semester) auxPatch.semester = s.semester;
          if (s.disabilityStatus) auxPatch.disabilityStatus = s.disabilityStatus;
          if (s.internshipStatus) auxPatch.internshipStatus = s.internshipStatus;
          if (s.importRemarks) auxPatch.importRemarks = s.importRemarks;
          const auxProfile = JSON.stringify(auxPatch);
          const semesterNumber = s.semester ? Number(s.semester) : null;
          const verifiedProvided = s.verified !== null && s.verified !== undefined;

          const savedProfile = await client.query(
            `INSERT INTO student_profiles (
              user_id, tenant_id, roll_number, department, branch, cgpa, gender, category,
              placement_status, is_verified, batch_year, graduation_year, joining_academic_year,
              semester_number, aux_profile
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::boolean, false), $11, $12, $13, $14, $15::jsonb)
            ON CONFLICT (user_id) DO UPDATE SET
              department = COALESCE(EXCLUDED.department, student_profiles.department),
              branch = COALESCE(EXCLUDED.branch, student_profiles.branch),
              cgpa = COALESCE(EXCLUDED.cgpa, student_profiles.cgpa),
              gender = COALESCE(EXCLUDED.gender, student_profiles.gender),
              category = COALESCE(EXCLUDED.category, student_profiles.category),
              placement_status = COALESCE(EXCLUDED.placement_status, student_profiles.placement_status),
              is_verified = CASE WHEN $16::boolean THEN EXCLUDED.is_verified ELSE student_profiles.is_verified END,
              batch_year = COALESCE(EXCLUDED.batch_year, student_profiles.batch_year),
              graduation_year = COALESCE(EXCLUDED.graduation_year, student_profiles.graduation_year),
              joining_academic_year = COALESCE(EXCLUDED.joining_academic_year, student_profiles.joining_academic_year),
              semester_number = COALESCE(EXCLUDED.semester_number, student_profiles.semester_number),
              aux_profile = (
                CASE
                  WHEN EXCLUDED.aux_profile ? 'academicYearLabel'
                    THEN COALESCE(student_profiles.aux_profile, '{}'::jsonb) - 'academicYear'
                  ELSE COALESCE(student_profiles.aux_profile, '{}'::jsonb)
                END
              ) || EXCLUDED.aux_profile,
              archived_at = NULL,
              archived_by = NULL,
              updated_at = NOW()
            RETURNING id`,
            [
              userId,
              tenantId,
              roll,
              s.dept,
              s.specialization,
              s.cgpa,
              s.gender,
              s.diversityCategory,
              s.jobStatus,
              verifiedProvided ? s.verified : null,
              s.batchYear,
              s.graduationYear,
              batchValue,
              semesterNumber,
              auxProfile,
              verifiedProvided,
            ],
          );

          if (importedPhoto) {
            await client.query(
              `UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2 AND role = 'student'`,
              [importedPhoto, userId],
            );
          }

          if (Array.isArray(s.skills) && s.skills.length) {
            const studentProfileId = savedProfile.rows[0]?.id;
            if (studentProfileId) {
              await client.query(`DELETE FROM student_skills WHERE student_id = $1::uuid`, [studentProfileId]);
              for (const skill of s.skills) {
                await client.query(
                  `INSERT INTO student_skills (student_id, skill_name, proficiency) VALUES ($1::uuid, $2, 'intermediate')`,
                  [studentProfileId, skill],
                );
              }
            }
          }

          await client.query('RELEASE SAVEPOINT import_row');
          processed++;
        } catch (e) {
          await client.query('ROLLBACK TO SAVEPOINT import_row');
          await client.query('RELEASE SAVEPOINT import_row');
          credentials.length = credentialsBefore;
          errors.push(`Row ${line} (${email}): ${e.message}`);
        }
      }

      return { processed, errors, credentials };
    });

    for (const c of results.credentials) {
      try {
        await sendStudentWelcomeEmails({
          loginEmail: c.email,
          firstName: c.firstName,
          tempPass: c.tempPass,
          systemId: c.systemId,
          collegeName: c.collegeName,
        });
      } catch (mailErr) {
        console.error('[BulkUpload] Welcome email failed:', c.email, mailErr.message);
      }
    }

    try {
      const adminEmail = session.user.communication_email || session.user.email;
      const emailSubject = `Student Import Complete — ${results.processed} success`;
      const emailText =
        `Hello,\n\n` +
        (results.processed > 0
          ? `Your student import for ${results.processed} student(s) has been processed.\n`
          : `Your student import finished but no students were imported.\n`) +
        (results.errors.length
          ? `\nErrors found:\n${results.errors.join('\n')}\n\nTip: Only Name, Roll and Email are required. Blank optional columns are left as they are. Verified, when filled, must be Yes or No. Use the latest import template from Students → Import.\n`
          : '\nNo errors encountered.\n') +
        `\nThank you,\nPlacementHub Team`;

      await query(
        `INSERT INTO notifications (user_id, title, message, type, is_read, created_at)
         VALUES ($1, $2, $3, 'info', false, NOW())`,
        [session.user.id, emailSubject, emailText],
      );

      await mirrorInAppAlertToYopmail({
        title: emailSubject,
        message: emailText,
        type: 'info',
        link: '/dashboard/alerts',
        audience: '1 college admin',
        recipientEmail: adminEmail,
        userId: session.user.id,
      });

      await query(
        `INSERT INTO audit_logs (user_id, tenant_id, action, entity_type, new_values, created_at)
         VALUES ($1, $2, $3, $4, $5, NOW())`,
        [
          session.user.id,
          tenantId,
          'student_bulk_import',
          'student_profile',
          JSON.stringify({
            count: results.processed,
            errorCount: results.errors.length,
            summary: emailSubject,
          }),
        ],
      );

      await sendMail({
        to: adminEmail,
        subject: emailSubject,
        text: emailText,
        context: 'college_student_bulk_import',
        userId: session.user.id,
        recipientUserId: session.user.id,
      });
    } catch (notifyError) {
      console.error('Notification/Audit error after bulk upload:', notifyError);
    }

    return NextResponse.json({
      success: true,
      message: `Successfully processed ${results.processed} student(s)${
        results.errors.length ? ` with ${results.errors.length} error(s)` : ''
      }`,
      processed: results.processed,
      errors: results.errors.length ? results.errors : undefined,
      newUserCredentials: results.credentials.length ? results.credentials : undefined,
    });
  } catch (error) {
    console.error('Bulk upload error:', error);
    return NextResponse.json(
      {
        error: 'Internal Server Error',
        details: error.message,
        stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      },
      { status: 500 },
    );
  }
}


const __platformApiHandlers = withApiHandlers({
  POST: __platform_POST,
}, { context: 'api_college_students_bulk_upload' });
export const POST = __platformApiHandlers.POST;
