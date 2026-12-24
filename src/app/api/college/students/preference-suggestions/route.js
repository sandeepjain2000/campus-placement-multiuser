import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { assertCollegeStaff } from '@/lib/collegeAccess';
import { resolveCollegeStaffTenantFromSession } from '@/lib/sessionTenant';
import { loadCollegePreferenceSuggestions } from '@/lib/studentPreferenceSuggestions';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function __platform_GET() {
  try {
    const session = await getServerSession(authOptions);
    const gate = assertCollegeStaff(session);
    if (!gate.ok) {
      return NextResponse.json({ error: gate.error }, { status: gate.status });
    }
    const tenantId = await resolveCollegeStaffTenantFromSession(session);
    if (!tenantId) {
      return NextResponse.json({ error: 'Tenant context missing' }, { status: 400 });
    }
    const suggestions = await loadCollegePreferenceSuggestions(tenantId);
    return NextResponse.json(suggestions);
  } catch (error) {
    console.error('GET /api/college/students/preference-suggestions', error);
    return NextResponse.json({ error: 'Failed to load preference suggestions' }, { status: 500 });
  }
}

const handlers = withApiHandlers({ GET: __platform_GET }, { context: 'api_college_students_preference_suggestions' });
export const GET = handlers.GET;
