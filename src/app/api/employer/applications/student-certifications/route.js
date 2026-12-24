import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { canEmployerAccessStudent, getEmployerProfileId } from '@/lib/employerApplicationAccess';
import { isUuid } from '@/lib/studentCertifications';
import { listStudentCertifications } from '@/lib/studentCertificationsStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function __platform_GET(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'employer') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const userId = session.user.id || session.user.sub;
  const studentId = String(new URL(request.url).searchParams.get('studentId') || '').trim();
  if (!userId || !studentId || !isUuid(studentId)) {
    return NextResponse.json({ error: 'Missing student id' }, { status: 400 });
  }
  const employerId = await getEmployerProfileId(userId);
  if (!employerId) return NextResponse.json({ error: 'Employer profile not found' }, { status: 404 });
  const allowed = await canEmployerAccessStudent(employerId, studentId);
  if (!allowed) return NextResponse.json({ error: 'Profile not available for this employer' }, { status: 403 });

  const listed = await listStudentCertifications(studentId);
  return NextResponse.json(
    { available: listed.available, certifications: listed.certifications },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

const handlers = withApiHandlers({ GET: __platform_GET }, { context: 'api_employer_student_certifications' });
export const GET = handlers.GET;
