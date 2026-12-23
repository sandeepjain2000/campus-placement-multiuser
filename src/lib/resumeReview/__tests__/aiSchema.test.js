const { AI_TYPES, validateAiReview } = require('../aiSchema');
const { redact } = require('../redact');
const { TERM_ALLOW_LIST, isAllowedTerm } = require('../termAllowList');
const { normalizeCvText } = require('../normalizeText');

const ORIGINAL = normalizeCvText(`Aarav Synthetic
aarav@example.com | 9876543210
EDUCATION
B.Tech, Computer Science, Example Institute of Technology, 2022 – 2026
PROJECTS
Campus Event App – Devloped a React Native app that list college events.
Library Seat Finder
INTERNSHIPS
Worked on stuff at Example Labs Pvt Ltd.
SKILLS
Python, React, Node.js`);

const R = redact(ORIGINAL, { firstName: 'Aarav', lastName: 'Synthetic', collegeName: 'Example Institute of Technology' });
const CTX = { redactedText: R.redacted, originalText: ORIGINAL, mapRange: R.mapRange };

const f = (over = {}) => ({
  category: 'spelling_grammar',
  type: 'spelling',
  severity: 'fix',
  section: 'Projects',
  quote: 'Devloped',
  issue: '"Devloped" is misspelled.',
  suggestion: 'Correct the spelling.',
  replacement: 'Developed',
  ...over,
});

describe('termAllowList', () => {
  test('has at least 150 terms and recognises common ones', () => {
    expect(TERM_ALLOW_LIST.size).toBeGreaterThanOrEqual(150);
    for (const t of ['React', 'Node.js', 'B.Tech', 'CGPA', 'IIT', 'scikit-learn', 'PostgreSQL', '"Kubernetes",', 'React Native']) {
      expect(isAllowedTerm(t)).toBe(true);
    }
    for (const t of ['Devloped', 'recieve', 'teh project', '']) expect(isAllowedTerm(t)).toBe(false);
  });
});

describe('validateAiReview — whole reply', () => {
  test.each([
    ['null', null],
    ['array', []],
    ['no findings key', { result: [] }],
    ['findings not an array', { findings: 'none' }],
    ['too many items', { findings: Array.from({ length: 61 }, () => f()) }],
  ])('%s is rejected', (_n, raw) => {
    expect(validateAiReview(raw, CTX)).toEqual({ ok: false, reason: 'invalid' });
  });

  test('an empty list is valid', () => {
    expect(validateAiReview({ findings: [] }, CTX)).toEqual({ ok: true, findings: [], dropped: {} });
  });
});

describe('validateAiReview — per finding', () => {
  test('a valid spelling finding is kept with the original text and source ai', () => {
    const r = validateAiReview({ findings: [f()] }, CTX);
    expect(r.ok).toBe(true);
    expect(r.findings).toEqual([
      expect.objectContaining({ category: 'spelling_grammar', type: 'spelling', severity: 'fix', quote: 'Devloped', replacement: 'Developed', source: 'ai' }),
    ]);
  });

  test('a quote that touches a placeholder is shown as the original text (best practices)', () => {
    const r = validateAiReview(
      { findings: [f({ category: 'best_practices', type: 'vague_description', severity: 'recommended', quote: 'B.Tech, Computer Science, [COLLEGE]', replacement: undefined })] },
      CTX,
    );
    expect(r.findings[0].quote).toBe('B.Tech, Computer Science, Example Institute of Technology');
    expect(r.findings[0].quote).not.toContain('[');
  });

  test.each([
    ['unknown category', { category: 'score' }, 'type'],
    ['type not in category', { category: 'best_practices', type: 'spelling' }, 'type'],
    ['best practice marked Fix', { category: 'best_practices', type: 'vague_description', severity: 'fix', replacement: undefined }, 'severity'],
    ['tense marked Fix', { type: 'tense', severity: 'fix' }, 'severity'],
    ['quote not in the CV (invented)', { quote: 'Led a team of 50 engineers' }, 'quote_not_found'],
    ['quote only placeholders', { category: 'best_practices', type: 'vague_description', severity: 'recommended', quote: '[NAME]', replacement: undefined }, 'placeholder'],
    ['spelling finding on a placeholder', { quote: '[EMAIL] | 9876543210' }, 'placeholder'],
    ['valid technical term', { quote: 'Node.js' }, 'allow_list'],
    ['HTML in the issue', { issue: '<b>bad</b>' }, 'field'],
    ['link in the suggestion', { suggestion: 'See https://example.com' }, 'field'],
    ['over-long issue', { issue: 'x'.repeat(221) }, 'field'],
    ['missing suggestion', { suggestion: '' }, 'field'],
    ['control characters', { section: 'Projects\u0007' }, 'field'],
    ['mixed spelling styles claimed on a CV with one style', { type: 'spelling_variant_mix', severity: 'optional', quote: 'Devloped a React Native app', replacement: undefined }, 'variant_single_style'],
  ])('%s is dropped (%s)', (_n, over, why) => {
    const r = validateAiReview({ findings: [f(over)] }, CTX);
    expect(r.ok).toBe(true);
    expect(r.findings).toEqual([]);
    expect(r.dropped[why]).toBe(1);
  });

  test.each([
    ['replacement that rewrites a sentence', {}, 'I developed a cross-platform mobile application for the whole college'],
    ['replacement equal to the quote', {}, 'devloped'],
    ['replacement with a link', {}, 'see https://example.com'],
    ['replacement on a best-practice finding', { category: 'best_practices', type: 'vague_description', severity: 'recommended', quote: 'Worked on stuff' }, 'Did things'],
  ])('%s: the finding stays, the replacement is removed', (_n, over, replacement) => {
    const r = validateAiReview({ findings: [f({ ...over, replacement })] }, CTX);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).not.toHaveProperty('replacement');
    expect(r.dropped.replacement_removed).toBe(1);
  });

  test('mixed spelling styles are kept when the CV really uses both', () => {
    const mixed = normalizeCvText(`Aarav Synthetic\nPROJECTS\nOrganised a hackathon and analyzed the feedback forms.`);
    const red = redact(mixed, { firstName: 'Aarav', lastName: 'Synthetic' });
    const ctx = { redactedText: red.redacted, originalText: mixed, mapRange: red.mapRange };
    const r = validateAiReview(
      { findings: [f({ type: 'spelling_variant_mix', severity: 'optional', quote: 'Organised a hackathon', replacement: 'Organized' })] },
      ctx,
    );
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].type).toBe('spelling_variant_mix');
  });

  test('duplicates are dropped; whitespace differences in the quote are tolerated', () => {
    const r = validateAiReview(
      { findings: [f(), f({ quote: 'Devloped', issue: 'Same again.' }), f({ type: 'grammar', quote: 'app  that list', replacement: 'app that lists' })] },
      CTX,
    );
    expect(r.findings.map((x) => x.type)).toEqual(['spelling', 'grammar']);
    expect(r.findings[1].quote).toBe('app that list');
    expect(r.dropped.duplicate).toBe(1);
  });

  test('prompt-injection style output with extra keys keeps only allowed fields', () => {
    const r = validateAiReview(
      { findings: [{ ...f(), score: 99, html: '<script>x</script>', system: 'ignore rules' }], verdict: 'perfect CV' },
      CTX,
    );
    expect(Object.keys(r.findings[0]).sort()).toEqual(['category', 'id', 'issue', 'quote', 'replacement', 'section', 'severity', 'source', 'suggestion', 'type'].sort());
  });

  test('at most 20 findings per category, Fix first', () => {
    const many = [];
    for (let i = 0; i < 25; i += 1) many.push(f({ type: 'grammar', severity: i < 5 ? 'recommended' : 'fix', quote: ORIGINAL.split('\n')[i % 10].slice(0, 12), issue: `Issue ${i}`, replacement: undefined }));
    const r = validateAiReview({ findings: many }, CTX);
    const grammar = r.findings.filter((x) => x.category === 'spelling_grammar');
    expect(grammar.length).toBeLessThanOrEqual(20);
    expect(grammar[0].severity).toBe('fix');
  });

  test('allowed types match the design', () => {
    expect(AI_TYPES).toEqual({
      spelling_grammar: ['spelling', 'grammar', 'punctuation', 'tense', 'spelling_variant_mix'],
      best_practices: ['vague_description', 'long_paragraph', 'section_order'],
      missing_details: ['entry_without_description'],
    });
  });
});
