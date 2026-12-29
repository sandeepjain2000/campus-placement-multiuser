import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { getSkillDictionary } from '@/lib/skillDictionary/store';
import {
  buildCollegeAnalysis,
  collegeFilterOptions,
  toOpportunities,
  toStudent,
  windowFor,
} from '@/lib/skillInsights/analytics';
import { loadCollegeStudentRows, loadOpportunityRows } from '@/lib/skillInsights/data';
import { parseSkillInsightsFilters } from '@/lib/skillInsights/filters';
import { createSkillResolver } from '@/lib/skillInsights/skills';
import {
  collegeResponse,
  filterErrorResponse,
  insightsError,
  insightsFailure,
  insightsJson,
  showTestDataNotice,
} from '@/lib/skillInsights/response';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/** GET /api/college/reports/skills — aggregate skill demand and recorded coverage. Read-only. */
async function __platform_GET(request) {
  try {
    // Same access and tenant rules as /api/college/reports.
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'college_admin') return insightsError('Unauthorized', 401);
    const tenantId = session.user.tenantId || session.user.tenant_id;
    if (!tenantId) return insightsError('Tenant context missing', 400);

    const parsed = parseSkillInsightsFilters(new URL(request.url).searchParams, 'college');
    if (!parsed.ok) return await filterErrorResponse(parsed, 'college');
    const { filters } = parsed;
    const testDataNotice = showTestDataNotice();

    const studentRows = await loadCollegeStudentRows(tenantId);
    if (studentRows.tooLarge) {
      return insightsJson(collegeResponse({ filters, testDataNotice, tooLargeReason: 'students' }));
    }
    const students = studentRows.rows.map(toStudent);

    const range = windowFor(filters.days, Date.now());
    const [dictionary, loaded] = await Promise.all([
      getSkillDictionary(),
      loadOpportunityRows({ postingTenantIds: [tenantId], driveTenantId: tenantId, types: filters.types, range }),
    ]);
    if (loaded.tooLarge) {
      const { filterOptions } = collegeFilterOptions(students);
      return insightsJson(collegeResponse({ filters, testDataNotice, tooLargeReason: 'opportunities', filterOptions }));
    }

    const analysis = buildCollegeAnalysis({
      opportunities: toOpportunities(loaded, 'campus', filters.types),
      students,
      filters,
      range,
      resolve: createSkillResolver(dictionary),
    });
    return insightsJson(collegeResponse({ filters, analysis, testDataNotice }));
  } catch (error) {
    return insightsFailure('GET /api/college/reports/skills', error, 'Skill demand could not be loaded.');
  }
}

const __platformApiHandlers = withApiHandlers({ GET: __platform_GET }, { context: 'api_college_reports_skills' });
export const GET = __platformApiHandlers.GET;
