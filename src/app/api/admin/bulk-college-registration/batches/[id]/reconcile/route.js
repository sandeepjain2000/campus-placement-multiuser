import { withApiHandlers } from '@/lib/platformErrorRoute';
import { handlers } from '@/lib/bulkCollegeRegistration/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const __platformApiHandlers = withApiHandlers({ POST: handlers.reconcile }, { context: 'api_admin_bulk_college_batches_reconcile' });
export const POST = __platformApiHandlers.POST;
