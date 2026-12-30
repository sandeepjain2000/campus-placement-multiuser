import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import { employerStatusFromRow } from '@/lib/collegePlatformStatus';
import { likeContains, parseAdminListQuery } from '@/lib/adminListPaging';

export const dynamic = 'force-dynamic';
import { withApiHandlers } from '@/lib/platformErrorRoute';
export const revalidate = 0;
/** Whitelisted sorts (values match COMMON_SORT_OPTIONS). `ep.id` keeps page order stable. */
const ORDER_BY = {
  name_asc: `LOWER(ep.company_name) ASC, ep.id ASC`,
  name_desc: `LOWER(ep.company_name) DESC, ep.id DESC`,
  date_desc: `ep.created_at DESC NULLS LAST, ep.id DESC`,
  date_asc: `ep.created_at ASC NULLS LAST, ep.id ASC`,
};

/** Same rules as `employerVerifiedFilterFn` in tableQueryPresets. */
const STATUS_SQL = {
  blocked: `COALESCE(ep.is_blacklisted, false)`,
  verified: `COALESCE(ep.is_verified, false) AND NOT COALESCE(ep.is_blacklisted, false)`,
  pending: `NOT COALESCE(ep.is_verified, false) AND NOT COALESCE(ep.is_blacklisted, false)`,
};

const FROM_SQL = `FROM employer_profiles ep INNER JOIN users u ON u.id = ep.user_id`;

function buildWhere({ status, q }) {
  const params = [];
  let sql = 'WHERE true';
  if (status) sql += ` AND ${STATUS_SQL[status]}`;
  if (q) {
    params.push(likeContains(q));
    sql += ` AND regexp_replace(CONCAT_WS(' ',
        ep.company_name, ep.industry, u.first_name, u.last_name, u.email,
        u.communication_email, ep.contact_person, ep.contact_email
      ), '\\s+', ' ', 'g') ILIKE $1 ESCAPE '\\'`;
  }
  return { sql, params };
}

async function __platform_GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'super_admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const parsed = parseAdminListQuery(searchParams, Object.keys(STATUS_SQL));
    if (parsed.error) return NextResponse.json({ error: parsed.error }, { status: 400 });
    const { page, limit, offset, sort } = parsed;

    // Filters shared by the COUNT and the page query, so both cover every employer.
    const where = buildWhere(parsed);
    const pageParams = [...where.params, limit, offset];

    const [countRes, allRes, result] = await Promise.all([
      query(`SELECT COUNT(*)::int AS n ${FROM_SQL} ${where.sql}`, where.params),
      query(`SELECT COUNT(*)::int AS n ${FROM_SQL}`),
      query(
        `SELECT
        ep.id,
        ep.user_id,
        ep.company_name,
        ep.website,
        ep.industry,
        ep.total_hires,
        ep.is_verified,
        ep.is_blacklisted,
        ep.created_at,
        u.email AS account_email,
        u.is_active AS account_active,
        u.email_verified_at,
        u.registration_rejected_at,
        u.registration_approved_at
      ${FROM_SQL}
      ${where.sql}
      ORDER BY ${ORDER_BY[sort]}
      LIMIT $${pageParams.length - 1} OFFSET $${pageParams.length}`,
        pageParams
      ),
    ]);

    const rows = result?.rows || [];
    return NextResponse.json({
      employers: rows.map((r) => {
        const accountActive = Boolean(r.account_active);
        const status = employerStatusFromRow(r);
        return {
          id: r.id,
          userId: r.user_id || null,
          name: r.company_name,
          website: r.website || null,
          industry: r.industry || '—',
          hires: Number(r.total_hires || 0),
          verified: Boolean(r.is_verified),
          blacklisted: Boolean(r.is_blacklisted),
          active: accountActive,
          platformStatus: status.platformStatus,
          pendingApproval: status.pendingAdminApproval,
          activateAction: status.activateAction,
          createdAt: r.created_at || null,
          accountEmail: r.account_email || '',
        };
      }),
      total: countRes?.rows?.[0]?.n ?? 0,
      totalAll: allRes?.rows?.[0]?.n ?? 0,
      page,
      limit,
      sort,
    });
  } catch (error) {
    console.error('Failed to load admin employers:', error.message);
    return NextResponse.json({ error: 'Failed to load employers' }, { status: 500 });
  }
}


const __platformApiHandlers = withApiHandlers({
  GET: __platform_GET,
}, { context: 'api_admin_employers' });
export const GET = __platformApiHandlers.GET;
