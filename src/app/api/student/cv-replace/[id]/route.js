import { NextResponse } from 'next/server';
import { withApiHandlers } from '@/lib/platformErrorRoute';
import { handleStudentCvReplacePost } from '@/lib/studentCvReplaceHandler';
import { describeStorageError } from '@/lib/s3';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const runtime = 'nodejs';

// Path deliberately avoids the `cvs/` segment (see studentCvApiPaths.js).
async function __platform_POST(req, { params }) {
  try {
    const { id } = await params;
    return await handleStudentCvReplacePost(req, id);
  } catch (e) {
    console.error('POST /api/student/cv-replace/[id]', e);
    return NextResponse.json({ error: describeStorageError(e) }, { status: 500 });
  }
}

const __platformApiHandlers = withApiHandlers({ POST: __platform_POST }, { context: 'api_student_cv_replace' });
export const POST = __platformApiHandlers.POST;
