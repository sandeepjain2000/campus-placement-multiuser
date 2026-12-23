import { withApiHandlers } from '@/lib/platformErrorRoute';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { query } from '@/lib/db';
import {
  HELP_CHAT_MAX_QUESTION_CHARS,
  HELP_CHAT_MIN_QUESTION_CHARS,
  checkHelpChatRateLimit,
} from '@/lib/helpChatLimits';
import {
  generateHelpAnswer,
  helpSourcesFromChunks,
  loadFullHelpCorpus,
  retrieveHelpChunks,
} from '@/lib/helpRag';
import { isHelpChatAnyAiConfigured } from '@/lib/helpChatDeepseek';
import { jsonPublicErrorLogged } from '@/lib/publicApiError';

/**
 * POST { question, screenTag?, roleHint?, docBasePath? }
 * Full-corpus RAG — same accuracy model as pointing Cursor at docs/help.
 * Public on purpose (Help widget is on the login page). The session is read only to pick the rate-limit key.
 */
async function signedInUserId() {
  try {
    const session = await getServerSession(authOptions);
    const id = session?.user?.id || session?.user?.sub;
    return id ? String(id) : null;
  } catch {
    return null;
  }
}

async function __platform_POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const question = String(body.question || body.q || '').trim();
    const screenTag = String(body.screenTag || body.screen || '').trim() || null;
    const roleHint = String(body.roleHint || body.role || '').trim() || null;
    const docBasePath = String(body.docBasePath || '/dashboard/help').trim() || '/dashboard/help';

    if (!question || question.length < HELP_CHAT_MIN_QUESTION_CHARS) {
      return NextResponse.json({ error: 'Question is required (min 2 characters).' }, { status: 400 });
    }
    if (question.length > HELP_CHAT_MAX_QUESTION_CHARS) {
      return NextResponse.json(
        { error: `Question is too long (max ${HELP_CHAT_MAX_QUESTION_CHARS} characters).` },
        { status: 400 },
      );
    }

    const limit = checkHelpChatRateLimit({ userId: await signedInUserId(), headers: request.headers });
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many help questions. Wait a moment and try again.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
      );
    }

    const [fullCorpus, retrieval] = await Promise.all([
      loadFullHelpCorpus(),
      retrieveHelpChunks(question, { limit: 12, roleHint }),
    ]);

    const { answer, model } = await generateHelpAnswer(question, retrieval.chunks, fullCorpus);
    const sources = helpSourcesFromChunks(retrieval.chunks, docBasePath);

    let relatedFaqs = [];
    try {
      const pattern = `%${question.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
      const faqRes = await query(
        `SELECT id, screen_tag, question, answer, sort_order
         FROM documentation_faq
         WHERE is_active = true
           AND (question ILIKE $1 ESCAPE '\\' OR answer ILIKE $1 ESCAPE '\\')
         ORDER BY
           CASE WHEN $2::text IS NOT NULL AND screen_tag = $2 THEN 0 ELSE 1 END,
           sort_order ASC
         LIMIT 5`,
        [pattern, screenTag],
      );
      relatedFaqs = faqRes.rows.filter(
        (r) => !/^What is the primary purpose of the/i.test(String(r.question || '')),
      ).slice(0, 3);
    } catch {
      /* optional */
    }

    return NextResponse.json({
      question,
      answer,
      sources,
      retrievalMode: retrieval.mode,
      corpusSize: fullCorpus.length,
      model,
      screenTag,
      relatedFaqs,
      ai: isHelpChatAnyAiConfigured(),
      strategy: 'full_corpus_rag',
    });
  } catch (e) {
    return await jsonPublicErrorLogged(e, 'POST /api/help/ask', 'Failed to answer help question', 500, { request });
  }
}


const __platformApiHandlers = withApiHandlers({
  POST: __platform_POST,
}, { context: 'api_help_ask' });
export const POST = __platformApiHandlers.POST;
