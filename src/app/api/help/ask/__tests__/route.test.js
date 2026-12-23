/**
 * POST /api/help/ask limits. No live AI call: retrieval and answering are mocked.
 */
const mockGetServerSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockGetServerSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (handlers) => handlers }));
jest.mock('@/lib/db', () => ({ query: jest.fn(async () => ({ rows: [] })) }));

const mockRetrieve = jest.fn(async () => ({ chunks: [], mode: 'fts' }));
const mockGenerate = jest.fn(async () => ({ answer: 'ok', model: 'deepseek-flash' }));
jest.mock('@/lib/helpRag', () => ({
  loadFullHelpCorpus: async () => [{ content: 'docs' }],
  retrieveHelpChunks: (...a) => mockRetrieve(...a),
  generateHelpAnswer: (...a) => mockGenerate(...a),
  helpSourcesFromChunks: () => [],
}));
jest.mock('@/lib/helpChatDeepseek', () => ({ isHelpChatAnyAiConfigured: () => true }));

const { POST } = require('../route');
const { __resetHelpChatLimitsForTests } = require('@/lib/helpChatLimits');

const req = (body, ip = '203.0.113.10') => ({
  json: async () => body,
  headers: new Headers({ 'x-real-ip': ip }),
});

beforeEach(() => {
  jest.clearAllMocks();
  __resetHelpChatLimitsForTests();
  mockGetServerSession.mockResolvedValue(null);
});

describe('POST /api/help/ask', () => {
  it('stays public for signed-out visitors', async () => {
    const res = await POST(req({ question: 'How do I sign in?' }));
    expect(res.status).toBe(200);
    expect(mockGenerate).toHaveBeenCalledTimes(1);
  });

  it('rejects a question longer than 500 characters before any AI call', async () => {
    const res = await POST(req({ question: 'a'.repeat(501) }));
    expect(res.status).toBe(400);
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it('accepts a question of exactly 500 characters', async () => {
    const res = await POST(req({ question: 'a'.repeat(500) }));
    expect(res.status).toBe(200);
  });

  it('limits a signed-in user to 10 questions per minute', async () => {
    mockGetServerSession.mockResolvedValue({ user: { id: 'u1' } });
    for (let i = 0; i < 10; i += 1) {
      expect((await POST(req({ question: 'How do I apply?' }))).status).toBe(200);
    }
    const blocked = await POST(req({ question: 'How do I apply?' }));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBeTruthy();
    expect(mockGenerate).toHaveBeenCalledTimes(10);

    mockGetServerSession.mockResolvedValue({ user: { id: 'u2' } });
    expect((await POST(req({ question: 'How do I apply?' }))).status).toBe(200);
  });

  it('limits signed-out visitors per IP, more generously than one user', async () => {
    for (let i = 0; i < 40; i += 1) {
      expect((await POST(req({ question: 'How do I apply?' }, '198.51.100.7'))).status).toBe(200);
    }
    expect((await POST(req({ question: 'How do I apply?' }, '198.51.100.7'))).status).toBe(429);
    expect((await POST(req({ question: 'How do I apply?' }, '198.51.100.8'))).status).toBe(200);
  });
});
