/**
 * Help Chat corpus must never carry developer / QA notes (demo logins and password, demo mail, cleanup commands).
 * `/api/help/ask` answers signed-out users on the login page (security finding 2026-11-11, Known Gaps PH-SEC-03).
 *
 * `helpKnowledgeExport.js` (AI_HELP_SOURCES, markdown loader) uses `import.meta` and cannot be loaded by this jest
 * setup; it was checked with a node ESM script on 2026-12-16. This test covers the builder, where the developer
 * chunks were created.
 */
import { buildHelpKnowledgeChunks } from '@/lib/helpKnowledgeBuild';
import { DEMO_LOGINS } from '@/lib/demoLogins';

// The demo password is not in source: read it from env / the gitignored .env.local (jest does not load .env.local).
const { demoLoginPassword } = require('../../../qa/demoLoginPassword.cjs');
function demoPasswordIfConfigured() {
  try {
    return demoLoginPassword();
  } catch {
    return '';
  }
}

const SECRETS = [demoPasswordIfConfigured(), process.env.SANDBOX_DEFAULT_PASSWORD].filter(Boolean);
const DEMO_EMAILS = DEMO_LOGINS.map((d) => String(d.email).toLowerCase());
const testWithSecrets = SECRETS.length ? test : test.skip;

describe('Help Chat corpus has no developer / QA notes', () => {
  const chunks = buildHelpKnowledgeChunks();

  test('the help builder produces help articles only', () => {
    expect(chunks.length).toBeGreaterThan(20);
    expect(chunks.every((c) => c.source === 'help' && c.chunkKey.startsWith('help:'))).toBe(true);
  });

  testWithSecrets('no chunk contains the demo password, the demo-login line or a demo account email', () => {
    for (const c of chunks) {
      const text = `${c.itemTitle}\n${c.sectionTitle || ''}\n${c.content}`;
      for (const s of SECRETS) expect(text.includes(s)).toBe(false);
      expect(/password for all demo accounts/i.test(text)).toBe(false);
      for (const e of DEMO_EMAILS) expect(text.toLowerCase().includes(e)).toBe(false);
    }
  });

  test('the CV review help text is in the corpus (2026-12-16 retention wording)', () => {
    const text = chunks.map((c) => c.content).join('\n');
    expect(text).toMatch(/keeps the latest review of each active CV/);
    expect(text).not.toMatch(/no permanent copy of the review/);
  });
});
