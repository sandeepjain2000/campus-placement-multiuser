import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import { deleteReplacedLinkedLogo } from '@/lib/logoRehost';

export const dynamic = 'force-dynamic';
import { withApiHandlers } from '@/lib/platformErrorRoute';
export const revalidate = 0;




function getTenantId(session) {
  return session?.user?.tenant_id ?? session?.user?.tenantId ?? null;
}

async function __platform_POST(req) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || session.user.role !== 'college_admin') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const tenantId = getTenantId(session);
    if (!tenantId) {
      return NextResponse.json({ error: 'Tenant context missing' }, { status: 400 });
    }

    const body = await req.json();
    const fileUrl = String(body.file_url || '').trim();
    if (!fileUrl) {
      return NextResponse.json({ error: 'file_url is required' }, { status: 400 });
    }

    const before = await query(`SELECT logo_url FROM tenants WHERE id = $1::uuid`, [tenantId]);
    await query(`UPDATE tenants SET logo_url = $1, updated_at = NOW() WHERE id = $2::uuid`, [fileUrl, tenantId]);
    // Only removes an old copy made from a pasted link; uploaded files are left alone.
    await deleteReplacedLinkedLogo(before.rows[0]?.logo_url, fileUrl, `tenants/${tenantId}/logo`);
    return NextResponse.json({ success: true, logo_url: fileUrl });
  } catch (e) {
    console.error('POST /api/college/settings/logo/complete', e);
    return NextResponse.json({ error: 'Failed to save logo' }, { status: 500 });
  }
}


const __platformApiHandlers = withApiHandlers({
  POST: __platform_POST,
}, { context: 'api_college_settings_logo_complete' });
export const POST = __platformApiHandlers.POST;
