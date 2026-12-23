/**
 * GET /api/help/faq is keyword-only. The AI ranking fallback is gone.
 */
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (handlers) => handlers }));
const mockQuery = jest.fn(async () => ({ rows: [] }));
jest.mock('@/lib/db', () => ({ query: (...a) => mockQuery(...a) }));
const mockLlm = jest.fn();
jest.mock('@/lib/llmChatConfig', () => ({
  fetchLlmChatCompletion: (...a) => mockLlm(...a),
  isLlmChatConfigured: () => true,
}));

const { GET } = require('../route');

beforeEach(() => {
  mockQuery.mockClear();
  mockLlm.mockClear();
});

describe('GET /api/help/faq', () => {
  it('returns no matches without calling an AI when keyword search finds nothing', async () => {
    const res = await GET({ url: 'http://localhost/api/help/faq?screen=S-1&q=zzz-no-match' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.matches).toEqual([]);
    expect(body.scope).toBe('none');
    expect(mockLlm).not.toHaveBeenCalled();
    expect(mockQuery).toHaveBeenCalledTimes(3);
  });
});
