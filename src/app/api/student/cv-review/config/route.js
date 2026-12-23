import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { getResumeReviewEffectiveConfig } from '@/lib/resumeReview/effectiveConfig';
import { CV_REVIEW_NOTICE_VERSION } from '@/lib/resumeReview/notice';

/**
 * GET /api/student/cv-review/config
 * What My CVs needs to show the review button and the right notice: the EFFECTIVE switches (SuperAdmin
 * settings under the env gates, design §15.3). No key, no limits, no reasons beyond fixed codes, no user data.
 * `approvedNoticeVersions` are public version ids, used to drop AI findings from page memory when withdrawn.
 */

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user || session.user.role !== 'student') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const config = await getResumeReviewEffectiveConfig({ request });
  return NextResponse.json(
    {
      enabled: config.enabled,
      aiAvailable: config.aiEnabled,
      noticeVersion: CV_REVIEW_NOTICE_VERSION,
      approvedNoticeVersions: config.enabled ? config.approvedNoticeVersions : [],
      ...(config.testOverrideActive ? { testOverride: true } : {}),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
