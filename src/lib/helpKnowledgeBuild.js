/**
 * Build searchable help chunks from in-app documentation sources.
 * Used by sync script and as runtime fallback when DB is empty.
 */

import { HELP_SECTIONS } from '../content/helpDocumentation.js';

// Developer / QA notes (demo logins and password, demo mail, cleanup commands, runner alerts) are NOT part of
// the help corpus: Help Chat answers anyone, including on the login page (security finding 2026-11-11,
// Known Gaps PH-SEC-03). They stay on the Developer page only.

/** @param {string} sectionId */
function audienceForSection(sectionId) {
  switch (sectionId) {
    case 'students':
      return ['student'];
    case 'employers':
      return ['employer'];
    case 'college-admins':
      return ['college'];
    case 'super-admin':
      return ['super_admin'];
    default:
      return ['all'];
  }
}

/**
 * @returns {Array<{
 *   chunkKey: string,
 *   source: string,
 *   sectionId: string | null,
 *   itemId: string | null,
 *   sectionTitle: string | null,
 *   itemTitle: string,
 *   content: string,
 *   audience: string[],
 *   sortOrder: number,
 * }>}
 */
export function buildHelpKnowledgeChunks() {
  /** @type {ReturnType<typeof buildHelpKnowledgeChunks>} */
  const out = [];
  let order = 0;

  for (const section of HELP_SECTIONS) {
    const audience = audienceForSection(section.id);
    for (const item of section.items || []) {
      const content = String(item.content || '').trim();
      if (!content) continue;
      out.push({
        chunkKey: `help:${section.id}:${item.id}`,
        source: 'help',
        sectionId: section.id,
        itemId: item.id,
        sectionTitle: section.title,
        itemTitle: item.title,
        content,
        audience,
        sortOrder: order++,
      });
    }
  }

  return out;
}

/**
 * @param {Array<{ chunkKey: string, itemTitle: string, sectionTitle: string | null, content: string, itemId: string | null }>} chunks
 * @param {string} question
 */
export function scoreChunksByKeywords(chunks, question) {
  const terms = String(question || '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  if (!terms.length) return [];

  return chunks
    .map((chunk) => {
      const hay = `${chunk.itemTitle} ${chunk.sectionTitle || ''} ${chunk.content}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (hay.includes(term)) score += term.length >= 5 ? 3 : 2;
      }
      return { chunk, score };
    })
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);
}
