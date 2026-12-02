import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import { SP_ACTIVE_CLAUSE } from '@/lib/studentProfileActive';
import { isUuid } from '@/lib/tenantContext';

export const dynamic = 'force-dynamic';
import { withApiHandlers } from '@/lib/platformErrorRoute';
export const revalidate = 0;

const DEFAULT_LIMIT = 50;
/** Same ceiling as admin Colleges / Employers. */
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 100;

/** Whitelisted sorts (values match COMMON_SORT_OPTIONS). `sp.id` keeps page order stable. */
const ORDER_BY = {
  name_asc: `LOWER(COALESCE(u.first_name, '')) ASC, LOWER(COALESCE(u.last_name, '')) ASC, sp.id ASC`,
  name_desc: `LOWER(COALESCE(u.first_name, '')) DESC, LOWER(COALESCE(u.last_name, '')) DESC, sp.id DESC`,
  date_desc: `sp.created_at DESC NULLS LAST, sp.id DESC`,
  date_asc: `sp.created_at ASC NULLS LAST, sp.id ASC`,
};
const DEFAULT_SORT = 'name_asc';

const FROM_ACTIVE = `
  FROM student_profiles sp
  JOIN users u ON u.id = sp.user_id
  JOIN tenants t ON t.id = sp.tenant_id
  WHERE ${SP_ACTIVE_CLAUSE}`;

function parsePositiveInt(raw, fallback) {
  const n = Number.parseInt(String(raw ?? ''), 10);
  return Number.isFinite(n) && n >= 1 ? n : fallback;
}

/** Escape LIKE wildcards so user input is matched literally. */
function escapeLike(value) {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

async function __platform_GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'super_admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const page = parsePositiveInt(searchParams.get('page'), 1);
    const limit = Math.min(MAX_LIMIT, parsePositiveInt(searchParams.get('limit'), DEFAULT_LIMIT));
    const offset = (page - 1) * limit;
    const sortKey = ORDER_BY[searchParams.get('sort')] ? searchParams.get('sort') : DEFAULT_SORT;
    const collegeId = String(searchParams.get('collegeId') || '').trim();
    const search = String(searchParams.get('q') || '').trim().slice(0, MAX_SEARCH_LENGTH);

    if (collegeId && !isUuid(collegeId)) {
      return NextResponse.json({ error: 'Invalid college filter' }, { status: 400 });
    }

    // Filters shared by the COUNT and the page query.
    const params = [];
    let filterSql = '';
    if (collegeId) {
      params.push(collegeId);
      filterSql += ` AND sp.tenant_id = $${params.length}::uuid`;
    }
    if (search) {
      params.push(`%${escapeLike(search)}%`);
      filterSql += ` AND CONCAT_WS(' ',
          u.first_name, u.last_name, u.email, t.name,
          t.short_code || '-' || sp.roll_number, sp.roll_number,
          sp.department, sp.branch, sp.placement_status
        ) ILIKE $${params.length} ESCAPE '\\'`;
    }

    const pageParams = [...params, limit, offset];
    const [countRes, allRes, pageRes, collegesRes] = await Promise.all([
      query(`SELECT COUNT(*)::int AS n ${FROM_ACTIVE}${filterSql}`, params),
      // Unfiltered active total, for the toolbar "X of Y".
      query(`SELECT COUNT(*)::int AS n ${FROM_ACTIVE}`),
      query(
        `SELECT
           sp.id,
           sp.roll_number,
           sp.department,
           sp.branch,
           sp.batch_year,
           sp.placement_status,
           sp.is_verified,
           sp.created_at,
           t.id AS tenant_id,
           t.name AS college_name,
           t.short_code,
           u.email,
           u.first_name,
           u.last_name,
           u.is_active AS account_active
         ${FROM_ACTIVE}${filterSql}
         ORDER BY ${ORDER_BY[sortKey]}
         LIMIT $${pageParams.length - 1} OFFSET $${pageParams.length}`,
        pageParams,
      ),
      // College filter options: only colleges that have active students.
      query(
        `SELECT t.id, t.name, COUNT(*)::int AS students
         ${FROM_ACTIVE}
         GROUP BY t.id, t.name
         ORDER BY LOWER(t.name) ASC`,
      ),
    ]);

    const students = pageRes.rows.map((row) => {
      const shortCode = row.short_code || '';
      const rollNo = row.roll_number || '';
      const systemId = shortCode && rollNo ? `${shortCode}-${rollNo}` : rollNo;

      return {
        id: row.id,
        name: `${row.first_name || ''} ${row.last_name || ''}`.trim() || '—',
        email: row.email || '',
        roll: rollNo,
        systemId,
        dept: row.department || '',
        branch: row.branch || '',
        batchYear: row.batch_year || null,
        placementStatus: row.placement_status || '',
        verified: Boolean(row.is_verified),
        accountActive: row.account_active !== false,
        collegeName: row.college_name || '',
        tenantId: row.tenant_id,
        createdAt: row.created_at || null,
      };
    });

    return NextResponse.json({
      students,
      total: countRes.rows[0]?.n ?? 0,
      totalAll: allRes.rows[0]?.n ?? 0,
      page,
      limit,
      sort: sortKey,
      colleges: collegesRes.rows.map((r) => ({ id: r.id, name: r.name, students: r.students })),
    });
  } catch (error) {
    console.error('GET /api/admin/students', error);
    return NextResponse.json({ error: 'Failed to load students' }, { status: 500 });
  }
}

const __platformApiHandlers = withApiHandlers(
  {
    GET: __platform_GET,
  },
  { context: 'api_admin_students' },
);
export const GET = __platformApiHandlers.GET;
