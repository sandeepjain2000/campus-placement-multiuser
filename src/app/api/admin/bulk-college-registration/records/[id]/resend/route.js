import { withApiHandlers } from '@/lib/platformErrorRoute';
import { handlers } from '@/lib/bulkCollegeRegistration/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const __platformApiHandlers = withApiHandlers({ POST: handlers.resend }, { context: 'api_admin_bulk_college_records_resend' });
export const POST = __platformApiHandlers.POST;
