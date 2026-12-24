import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { SP_ACTIVE_CLAUSE } from '@/lib/studentProfileActive';
import { resolveCollegeStaffTenantFromSession } from '@/lib/sessionTenant';
import { assertCollegeStaff } from '@/lib/collegeAccess';
import { isUuid } from '@/lib/studentCertifications';
import { listStudentCertifications } from '@/lib/studentCertificationsStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function __platform_GET(_request, { params }) {
  const session = await getServerSession(authOptions);
  const gate = assertCollegeStaff(session);
  if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: gate.status });

  const tenantId = await resolveCollegeStaffTenantFromSession(session);
  if (!tenantId) return NextResponse.json({ error: 'Tenant context missing' }, { status: 400 });

  const { id: studentId } = await params;
  if (!studentId || !isUuid(studentId)) return NextResponse.json({ error: 'Student id is required' }, { status: 400 });

  const profileRow = await query(
    `SELECT sp.id
     FROM student_profiles sp
     WHERE sp.id = $1::uuid AND sp.tenant_id = $2::uuid AND ${SP_ACTIVE_CLAUSE}`,
    [studentId, tenantId],
  );
  if (!profileRow.rows[0]) return NextResponse.json({ error: 'Student not found' }, { status: 404 });

  const listed = await listStudentCertifications(studentId);
  return NextResponse.json(
    { available: listed.available, certifications: listed.certifications },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

const handlers = withApiHandlers({ GET: __platform_GET }, { context: 'api_college_student_certifications' });
export const GET = handlers.GET;
