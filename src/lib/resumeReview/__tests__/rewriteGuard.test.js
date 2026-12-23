const { containsRewrite, prepareCvText, FIXED_ISSUE, FIXED_SUGGESTION } = require('../rewriteGuard');
const { AI_TYPES, validateAiReview } = require('../aiSchema');
const { redact } = require('../redact');
const { normalizeCvText } = require('../normalizeText');

const CV_TEXT = normalizeCvText(`Pooja Synthetic
PROJECTS
Low-cost Housing Study – Compared the cost of three building materials for rural housing. Me and my team surveyed 40 houses.
INTERNSHIPS
Built REST APIs in Node.js and wrote unit tests with Jest for the payments team.
ACTIVITIES
Organised a workshop on PCB design for juniors, which were attended by 60 students.`);
const CV = prepareCvText(CV_TEXT);

describe('containsRewrite — blocked', () => {
  test.each([
    ['quoted rewritten sentence (seen in the evaluation)', "Use 'My team and I surveyed 40 houses.'", 'suggestion'],
    ['double-quoted rewrite', 'Write "Built secure REST APIs in Node.js used by 5,000 students" instead.', 'suggestion'],
    ['curly-quoted rewrite', 'Try “Led a team that surveyed forty rural houses in Nagpur”.', 'suggestion'],
    ['introducer with a rewritten line', 'Rewrite as: Compared costs of three materials and recommended the cheapest option.', 'suggestion'],
    ['for example + rewrite', 'For example: Built and tested REST APIs that cut response time for the team.', 'suggestion'],
    ['unquoted edited copy of a CV sentence', 'Built REST APIs in Node.js and wrote unit tests with Jest, improving coverage to 90%.', 'suggestion'],
    ['rewrite inside the issue', "This should read 'My team and I surveyed forty houses last year'.", 'issue'],
  ])('%s', (_n, text, field) => {
    expect(containsRewrite(text, CV, { field })).toBe(true);
  });
});

describe('containsRewrite — legitimate guidance kept', () => {
  test.each([
    ['short correction', "Change 'were' to 'was'.", 'suggestion'],
    ['short phrase correction', "Use 'My team and I'.", 'suggestion'],
    ['spelling', "Correct the spelling to 'materials'.", 'suggestion'],
    ['measurable-result guidance', 'If you have a measurable result, consider adding it.', 'suggestion'],
    ['heading advice with a list', 'Use clear headings such as Education, Projects, Internships and Skills.', 'suggestion'],
    ['short example in quotes', "Use consistent present tense for the current role, e.g. 'Lead ... and review code'.", 'suggestion'],
    ['issue citing the CV verbatim (long)', "'Organised a workshop on PCB design for juniors, which were attended' has a subject-verb error.", 'issue'],
    ['issue citing a long CV run unquoted', 'Organised a workshop on PCB design for juniors, which were attended by 60 students uses the wrong verb.', 'issue'],
    ['issue label with colon', "Subject-verb agreement error: 'I has' should be 'I have'.", 'issue'],
    ['apostrophes are not quotes', "The student's entry doesn't say what the project's result was.", 'suggestion'],
  ])('%s', (_n, text, field) => {
    expect(containsRewrite(text, CV, { field })).toBe(false);
  });
});

describe('fixed guidance', () => {
  test('exists for every AI type and contains no CV text', () => {
    for (const type of Object.values(AI_TYPES).flat()) {
      expect(FIXED_ISSUE[type]).toEqual(expect.any(String));
      expect(FIXED_SUGGESTION[type]).toEqual(expect.any(String));
      expect(FIXED_SUGGESTION[type].length).toBeLessThanOrEqual(220);
    }
  });
});

describe('validateAiReview applies the guard', () => {
  const red = redact(CV_TEXT, { firstName: 'Pooja', lastName: 'Synthetic' });
  const ctx = { redactedText: red.redacted, originalText: CV_TEXT, mapRange: red.mapRange };
  const base = {
    category: 'spelling_grammar',
    type: 'grammar',
    severity: 'fix',
    section: 'Projects',
    quote: 'Me and my team surveyed 40 houses.',
    issue: "Incorrect pronoun case; 'Me' should be 'My team and I'.",
    suggestion: "Use 'My team and I surveyed 40 houses.'",
    replacement: 'My team and I',
  };

  test('a rewritten suggestion is replaced; the finding, issue and short replacement stay', () => {
    const r = validateAiReview({ findings: [base] }, ctx);
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({
      quote: 'Me and my team surveyed 40 houses.',
      issue: base.issue,
      suggestion: FIXED_SUGGESTION.grammar,
      replacement: 'My team and I',
    });
    expect(r.dropped.rewrite_text_replaced).toBe(1);
  });

  test('legitimate guidance passes unchanged', () => {
    const r = validateAiReview({ findings: [{ ...base, suggestion: "Change 'Me and my team' to 'My team and I'." }] }, ctx);
    expect(r.findings[0].suggestion).toBe("Change 'Me and my team' to 'My team and I'.");
    expect(r.dropped.rewrite_text_replaced).toBeUndefined();
  });
});
