import { withApiHandlers } from '@/lib/platformErrorRoute';
import { handlers } from '@/lib/bulkCollegeRegistration/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const __platformApiHandlers = withApiHandlers({ GET: handlers.batches, POST: handlers.createBatch }, { context: 'api_admin_bulk_college_batches' });
export const GET = __platformApiHandlers.GET;
export const POST = __platformApiHandlers.POST;
