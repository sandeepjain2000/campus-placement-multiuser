jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/bulkCollegeRegistration/http', () => ({ handlers: new Proxy({}, { get: (_, k) => String(k) }) }));

const ROUTES = {
  template: { GET: 'template' }, preview: { POST: 'preview' }, batches: { GET: 'batches', POST: 'createBatch' },
  'batches/[id]/reconcile': { POST: 'reconcile' }, 'batches/[id]/resolve': { POST: 'resolve' }, 'batches/[id]/process': { POST: 'process' },
  records: { GET: 'records' }, 'records/[id]': { GET: 'record' }, 'records/[id]/retry': { POST: 'retry' },
  'records/[id]/resend': { POST: 'resend' }, 'records/[id]/reregister': { POST: 'reregister' }, export: { GET: 'export' },
};

test.each(Object.entries(ROUTES))('%s is wired to its handler', (route, expected) => {
  const { dynamic, maxDuration, ...methods } = require(`@/app/api/admin/bulk-college-registration/${route}/route`);
  expect(methods).toEqual(expected);
});
