import { withApiHandlers } from '@/lib/platformErrorRoute';
import { handlers } from '@/lib/bulkCollegeRegistration/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const __platformApiHandlers = withApiHandlers({ POST: handlers.reregister }, { context: 'api_admin_bulk_college_records_reregister' });
export const POST = __platformApiHandlers.POST;
