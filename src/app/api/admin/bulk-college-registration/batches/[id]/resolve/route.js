import { withApiHandlers } from '@/lib/platformErrorRoute';
import { handlers } from '@/lib/bulkCollegeRegistration/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const __platformApiHandlers = withApiHandlers({ POST: handlers.resolve }, { context: 'api_admin_bulk_college_batches_resolve' });
export const POST = __platformApiHandlers.POST;
