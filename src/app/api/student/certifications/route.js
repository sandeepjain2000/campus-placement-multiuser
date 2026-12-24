import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { transaction } from '@/lib/db';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { getOrCreateStudentProfileId, isStudentProfileArchived } from '@/lib/studentServer';
import { clearStudentCollegeProfileVerification } from '@/lib/studentCollegeProfileVerification';
import {
  CERTIFICATION_MESSAGES,
  CERTIFICATION_SELECT_SQL,
  certificationRevision,
  monthToDate,
  rowToApi,
  sameCertificationPayload,
  validateCertificationList,
} from '@/lib/studentCertifications';
import { isMissingCertificationsTable, listStudentCertifications } from '@/lib/studentCertificationsStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE = { 'Cache-Control': 'no-store' };

async function authoriseStudent() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || session.user.role !== 'student') {
    return { response: NextResponse.json({ error: CERTIFICATION_MESSAGES.unauthorized }, { status: 401, headers: NO_STORE }) };
  }
  if (await isStudentProfileArchived(session.user.id)) {
    return { response: NextResponse.json({ error: CERTIFICATION_MESSAGES.archived }, { status: 403, headers: NO_STORE }) };
  }
  const studentId = await getOrCreateStudentProfileId(session.user.id);
  if (!studentId) {
    return { response: NextResponse.json({ error: CERTIFICATION_MESSAGES.notFound }, { status: 404, headers: NO_STORE }) };
  }
  return { studentId };
}

async function __platform_GET() {
  const auth = await authoriseStudent();
  if (auth.response) return auth.response;
  const listed = await listStudentCertifications(auth.studentId);
  return NextResponse.json(
    { available: listed.available, revision: listed.revision, certifications: listed.certifications },
    { headers: NO_STORE },
  );
}

class ConflictError extends Error {
  constructor() {
    super('conflict');
    this.code = 'conflict';
  }
}

async function __platform_PUT(request) {
  const auth = await authoriseStudent();
  if (auth.response) return auth.response;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: CERTIFICATION_MESSAGES.invalid }, { status: 400, headers: NO_STORE });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.revision !== 'string') {
    return NextResponse.json({ error: CERTIFICATION_MESSAGES.invalid }, { status: 400, headers: NO_STORE });
  }
  const checked = validateCertificationList(body.certifications);
  if (!checked.ok) {
    return NextResponse.json({ error: checked.error, fields: checked.fields || undefined }, { status: 400, headers: NO_STORE });
  }

  try {
    const saved = await transaction(async (client) => {
      const run = client.query.bind(client);
      const lock = await run(`SELECT id FROM student_profiles WHERE id = $1::uuid FOR UPDATE`, [auth.studentId]);
      if (!lock.rows.length) {
        const err = new Error('not found');
        err.status = 404;
        throw err;
      }
      let current;
      try {
        current = await run(
          `SELECT id, name, issuer,
                  to_char(issue_month, 'YYYY-MM') AS issue_month,
                  to_char(expiry_month, 'YYYY-MM') AS expiry_month,
                  credential_id, credential_url, description, catalogue_entry_id,
                  sort_order, updated_at
           FROM student_certifications
           WHERE student_id = $1::uuid
           ORDER BY sort_order ASC, created_at ASC
           FOR UPDATE`,
          [auth.studentId],
        );
      } catch (err) {
        if (isMissingCertificationsTable(err)) {
          const missing = new Error('missing');
          missing.code = 'missing_table';
          throw missing;
        }
        throw err;
      }
      const revision = certificationRevision(current.rows);
      if (revision !== body.revision) throw new ConflictError();

      const existingIds = new Set(current.rows.map((r) => r.id));
      for (const row of checked.rows) {
        if (row.id && !existingIds.has(row.id)) {
          const bad = new Error('invalid id');
          bad.status = 400;
          throw bad;
        }
      }

      const currentApi = current.rows.map(rowToApi);
      if (sameCertificationPayload(currentApi, checked.rows)) {
        return { available: true, revision, certifications: currentApi, unchanged: true };
      }

      const keep = new Set(checked.rows.filter((r) => r.id).map((r) => r.id));
      const remove = current.rows.filter((r) => !keep.has(r.id)).map((r) => r.id);
      if (remove.length) {
        await run(`DELETE FROM student_certifications WHERE student_id = $1::uuid AND id = ANY($2::uuid[])`, [auth.studentId, remove]);
      }

      for (let i = 0; i < checked.rows.length; i += 1) {
        const row = checked.rows[i];
        const params = [
          row.name,
          row.issuer || null,
          monthToDate(row.issueMonth),
          monthToDate(row.expiryMonth),
          row.credentialId || null,
          row.credentialUrl || null,
          row.description || null,
          row.catalogueEntryId || null,
          i,
        ];
        if (row.id) {
          await run(
            `UPDATE student_certifications
             SET name = $3, issuer = $4, issue_month = $5::date, expiry_month = $6::date,
                 credential_id = $7, credential_url = $8, description = $9, catalogue_entry_id = $10,
                 sort_order = $11, updated_at = NOW()
             WHERE id = $1::uuid AND student_id = $2::uuid`,
            [row.id, auth.studentId, ...params],
          );
        } else {
          await run(
            `INSERT INTO student_certifications
              (student_id, name, issuer, issue_month, expiry_month, credential_id, credential_url, description, catalogue_entry_id, sort_order)
             VALUES ($1::uuid, $2, $3, $4::date, $5::date, $6, $7, $8, $9, $10)`,
            [auth.studentId, ...params],
          );
        }
      }

      await clearStudentCollegeProfileVerification(auth.studentId, client);
      const after = await run(CERTIFICATION_SELECT_SQL, [auth.studentId]);
      return { available: true, revision: certificationRevision(after.rows), certifications: after.rows.map(rowToApi), unchanged: false };
    });
    return NextResponse.json(saved, { headers: NO_STORE });
  } catch (err) {
    if (err?.code === 'conflict') {
      return NextResponse.json({ error: CERTIFICATION_MESSAGES.conflict }, { status: 409, headers: NO_STORE });
    }
    if (err?.code === 'missing_table' || isMissingCertificationsTable(err)) {
      return NextResponse.json({ error: CERTIFICATION_MESSAGES.unavailable }, { status: 503, headers: NO_STORE });
    }
    if (err?.status === 400) {
      return NextResponse.json({ error: CERTIFICATION_MESSAGES.invalid }, { status: 400, headers: NO_STORE });
    }
    if (err?.status === 404) {
      return NextResponse.json({ error: CERTIFICATION_MESSAGES.notFound }, { status: 404, headers: NO_STORE });
    }
    throw err;
  }
}

const handlers = withApiHandlers({ GET: __platform_GET, PUT: __platform_PUT }, { context: 'api_student_certifications' });
export const GET = handlers.GET;
export const PUT = handlers.PUT;
