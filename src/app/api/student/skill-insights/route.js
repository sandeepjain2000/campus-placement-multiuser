import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { resolveStudentPlacementTenantIds } from '@/lib/sessionTenant';
import { getSkillDictionary } from '@/lib/skillDictionary/store';
import { isAlumniStudent } from '@/lib/studentAlumni';
import { getStudentBrowseGate } from '@/lib/studentBrowseGate';
import { buildStudentAnalysis, toOpportunities, toStudent, windowFor } from '@/lib/skillInsights/analytics';
import { loadOpportunityRows, loadStudentProfileRow } from '@/lib/skillInsights/data';
import { parseSkillInsightsFilters } from '@/lib/skillInsights/filters';
import { createSkillResolver } from '@/lib/skillInsights/skills';
import {
  filterErrorResponse,
  insightsError,
  insightsFailure,
  insightsJson,
  showTestDataNotice,
  studentResponse,
} from '@/lib/skillInsights/response';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/student/skill-insights
 * Aggregate skill demand for the caller's campus and audience. Writes nothing: unlike the browse
 * APIs it neither creates a profile nor reconciles applications.
 */
async function __platform_GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'student') return insightsError('Unauthorized', 401);
    const userId = session.user.id || session.user.sub;
    if (!userId) return insightsError('Unauthorized', 401);

    const sessionTenant = session.user.tenantId || session.user.tenant_id;
    const tenantIds = await resolveStudentPlacementTenantIds(userId, sessionTenant);
    if (!tenantIds.length) return insightsError('Missing student context', 400);

    const row = await loadStudentProfileRow(userId);
    const audience = isAlumniStudent(row || session.user) ? 'alumni' : 'campus';

    const parsed = parseSkillInsightsFilters(new URL(request.url).searchParams, audience);
    if (!parsed.ok) return await filterErrorResponse(parsed, audience);
    const { filters } = parsed;
    const testDataNotice = showTestDataNotice();

    const gate = await getStudentBrowseGate(row?.id || null, tenantIds[0]);
    if (!gate.canBrowseListings) return insightsJson(studentResponse({ audience, gate, filters, testDataNotice }));

    const range = windowFor(filters.days, Date.now());
    const [dictionary, loaded] = await Promise.all([
      getSkillDictionary(),
      loadOpportunityRows({
        postingTenantIds: tenantIds,
        // Drives follow the single session tenant, as /api/student/drives does.
        driveTenantId: audience === 'campus' ? session.user.tenantId : null,
        types: filters.types,
        range,
      }),
    ]);
    const student = toStudent(row);
    const analysis = loaded.tooLarge
      ? null
      : buildStudentAnalysis({
          opportunities: toOpportunities(loaded, audience, filters.types),
          student,
          audience,
          filters,
          range,
          resolve: createSkillResolver(dictionary),
        });

    return insightsJson(studentResponse({ audience, gate, filters, analysis, testDataNotice, hasGroup: student.hasGroup }));
  } catch (error) {
    return insightsFailure('GET /api/student/skill-insights', error, 'Skill insights could not be loaded.');
  }
}

const __platformApiHandlers = withApiHandlers({ GET: __platform_GET }, { context: 'api_student_skill_insights' });
export const GET = __platformApiHandlers.GET;
