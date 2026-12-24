import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { getStudentCertificationCatalogue } from '@/lib/certificationCatalogue/store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function __platform_GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || session.user.role !== 'student') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const catalogue = await getStudentCertificationCatalogue();
  return NextResponse.json(catalogue, { headers: { 'Cache-Control': 'no-store' } });
}

const handlers = withApiHandlers({ GET: __platform_GET }, { context: 'api_student_certification_catalogue' });
export const GET = handlers.GET;
