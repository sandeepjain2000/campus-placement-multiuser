import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query, transaction } from '@/lib/db';
import { getOrCreateStudentProfileId } from '@/lib/studentServer';
import { getObjectBufferFromKey, isS3Configured, uploadStudentDocumentBuffer } from '@/lib/s3';
import { extractS3KeyFromFileUrl } from '@/lib/studentCvPresign';
import { isStudentCvsTableReady, mapStudentCvRow, syncDefaultCvOnProfile } from '@/lib/studentCv';
import { clearStudentCollegeProfileVerification } from '@/lib/studentCollegeProfileVerification';
import { readValidatedCvFile } from '@/lib/studentCvUploadHandler';
import { hasStoredReviewTable } from '@/lib/resumeReview/storedReviewTable';

/**
 * POST /api/student/cv-replace/{id} — replace the file of one of the student's own active CVs.
 *
 * Applications reference a CV only by `student_cv_id`, and employer, college and student views serve archived
 * rows. So a replacement is a NEW row (same label, same default status, unverified, no review) and the old row
 * is archived in the same transaction: submitted applications keep pointing at the original file.
 *
 * Also in that transaction: the old CV's stored review is deleted (as on archive), unsubmitted application
 * drafts move to the new CV (submitting needs an active CV), the profile résumé follows the default, and the
 * college Verified badge is cleared (as on every upload).
 *
 * A file whose bytes are identical to the current file changes nothing (`unchanged: true`): its review and its
 * one AI-assisted review stay as they are.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CV_COLUMNS = 'id, label, file_size, is_default, archived_at, created_at, updated_at';

class ReplaceConflict extends Error {}

async function tableExists(name) {
  try {
    const r = await query(`SELECT to_regclass($1) IS NOT NULL AS present`, [`public.${name}`]);
    return r.rows[0]?.present === true;
  } catch {
    return false;
  }
}

/** True only when the stored object is readable and byte-identical. Any doubt means "different". */
export async function isSameCvContent(existing, buffer, getObject = getObjectBufferFromKey) {
  if (existing.file_size != null && Number(existing.file_size) !== buffer.length) return false;
  const key = extractS3KeyFromFileUrl(existing.file_url);
  if (!key) return false;
  try {
    const got = await getObject(key);
    return Buffer.isBuffer(got?.buffer) && got.buffer.equals(buffer);
  } catch {
    return false;
  }
}

export async function handleStudentCvReplacePost(req, cvId) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'student') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!(await isStudentCvsTableReady())) {
    return NextResponse.json(
      { error: 'CV management is not available until migration 099_student_cvs.sql is applied.' },
      { status: 503 },
    );
  }
  if (!isS3Configured()) {
    return NextResponse.json({ error: 'Cloud storage not configured' }, { status: 503 });
  }
  if (!UUID.test(String(cvId || ''))) {
    return NextResponse.json({ error: 'CV not found' }, { status: 404 });
  }

  const formData = await req.formData();
  const checked = await readValidatedCvFile(formData.get('file'));
  if (!checked.ok) {
    return NextResponse.json({ error: checked.error }, { status: 400 });
  }
  const { buffer, validated, extension } = checked;

  const userId = session.user.id || session.user.sub;
  const studentId = await getOrCreateStudentProfileId(userId);
  if (!studentId) {
    return NextResponse.json({ error: 'Student profile required' }, { status: 400 });
  }

  const found = await query(
    `SELECT ${CV_COLUMNS}, file_url FROM student_cvs WHERE id = $1::uuid AND student_id = $2::uuid`,
    [cvId, studentId],
  );
  const existing = found.rows[0];
  if (!existing) {
    return NextResponse.json({ error: 'CV not found' }, { status: 404 });
  }
  if (existing.archived_at) {
    return NextResponse.json({ error: 'Archived CVs cannot be replaced' }, { status: 400 });
  }

  if (await isSameCvContent(existing, buffer)) {
    return NextResponse.json({ item: mapStudentCvRow(existing), unchanged: true }, { status: 200 });
  }

  const uploaded = await uploadStudentDocumentBuffer({
    userId,
    fileName: validated.fileName,
    contentType: validated.contentType,
    body: buffer,
  });

  // Checked before the transaction so a missing table (migration 120 / 121 not applied) can never abort it.
  const [hasReviews, hasDrafts] = await Promise.all([hasStoredReviewTable(), tableExists('student_application_drafts')]);

  let item;
  try {
    item = await transaction(async (client) => {
      const lock = await client.query(
        `SELECT id, label, is_default, archived_at FROM student_cvs
         WHERE id = $1::uuid AND student_id = $2::uuid FOR UPDATE`,
        [cvId, studentId],
      );
      const old = lock.rows[0];
      if (!old || old.archived_at) throw new ReplaceConflict();

      const ins = await client.query(
        `INSERT INTO student_cvs
          (student_id, label, file_url, file_size, original_file_name, file_extension, is_default)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, $7)
         RETURNING ${CV_COLUMNS}`,
        [studentId, old.label, uploaded.fileUrl, validated.size, validated.fileName, extension, old.is_default === true],
      );
      const created = ins.rows[0];

      await client.query(
        `UPDATE student_cvs SET archived_at = NOW(), is_default = false, updated_at = NOW() WHERE id = $1::uuid`,
        [cvId],
      );
      if (hasReviews) {
        await client.query(`DELETE FROM student_cv_reviews WHERE student_cv_id = $1::uuid`, [cvId]);
      }
      if (hasDrafts) {
        await client.query(
          `UPDATE student_application_drafts SET student_cv_id = $1::uuid, updated_at = NOW()
           WHERE student_cv_id = $2::uuid AND student_id = $3::uuid`,
          [created.id, cvId, studentId],
        );
      }
      if (old.is_default === true) {
        await syncDefaultCvOnProfile(client, studentId, uploaded.fileUrl);
      }
      // New content: the college Verified badge is cleared until staff re-confirm (same as every upload).
      await clearStudentCollegeProfileVerification(studentId, client);
      return created;
    });
  } catch (e) {
    if (e instanceof ReplaceConflict) {
      return NextResponse.json({ error: 'This CV changed while you were uploading. Reload and try again.' }, { status: 409 });
    }
    throw e;
  }

  return NextResponse.json({ item: mapStudentCvRow(item), replacedId: String(cvId) }, { status: 201 });
}
