import { query } from '@/lib/db';

/**
 * Database reads for one CV review (design §3, §8.3 step 7). Read only. Nothing is logged.
 *
 * - `loadOwnedActiveCv`: the CV must belong to this student profile AND not be archived. A CV owned by
 *   someone else and a CV that does not exist give the same `null` (the route answers 404 for both).
 * - `loadRedactionIdentifiers`: the student's own identifiers, used only to remove them before any
 *   external AI step. Never sent anywhere, never stored.
 */

// Any hex UUID (PostgreSQL accepts non-RFC versions, which seeded demo rows may use).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === 'string' && UUID.test(value);
}

export async function loadOwnedActiveCv(studentId, cvId, q = query) {
  if (!isUuid(String(studentId || '')) || !isUuid(cvId)) return null;
  const res = await q(
    `SELECT id, label, file_url, file_size, file_extension, created_at
       FROM student_cvs
      WHERE id = $1::uuid AND student_id = $2::uuid AND archived_at IS NULL`,
    [cvId, studentId],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    label: String(row.label || ''),
    file_url: row.file_url,
    file_size: row.file_size,
    file_extension: row.file_extension,
    uploadedAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}

const IDENTIFIER_SQL = (withOptional) => `
  SELECT u.first_name, u.last_name, u.email, ${withOptional ? 'u.communication_email,' : ''} u.phone,
         sp.roll_number, sp.enrollment_number, ${withOptional ? 'sp.date_of_birth, sp.is_alumni,' : ''}
         t.name AS college_name, mt.name AS member_college_name
    FROM student_profiles sp
    JOIN users u ON u.id = sp.user_id
    LEFT JOIN tenants t ON t.id = sp.tenant_id
    LEFT JOIN tenants mt ON mt.id = sp.member_tenant_id
   WHERE sp.id = $1::uuid`;

export async function loadRedactionIdentifiers(studentId, q = query) {
  let res;
  try {
    res = await q(IDENTIFIER_SQL(true), [studentId]);
  } catch (e) {
    if (e?.code !== '42703') throw e; // a column missing on an older schema: fall back to the basics
    res = await q(IDENTIFIER_SQL(false), [studentId]);
  }
  const r = res.rows[0] || {};
  return {
    isAlumni: r.is_alumni === true,
    identifiers: {
      firstName: r.first_name || '',
      lastName: r.last_name || '',
      emails: [r.email, r.communication_email].filter(Boolean),
      phone: r.phone || '',
      rollNumber: r.roll_number || '',
      enrollmentNumber: r.enrollment_number || '',
      dateOfBirth: r.date_of_birth || null,
      collegeNames: [r.college_name, r.member_college_name].filter(Boolean),
    },
  };
}
