const {
  CV_REVIEW_AI_STATUS_MESSAGES,
  CV_REVIEW_REFUSAL_MESSAGES,
  CV_REVIEW_UNREADABLE_MESSAGES,
  categoryStatusLine,
  partialReadMessage,
  retryAfterText,
} = require('../messages');
const {
  CV_REVIEW_ACTIONS,
  CV_REVIEW_CONSENT_DETAILS,
  CV_REVIEW_CONSENT_DETAILS_TITLE,
  CV_REVIEW_CONSENT_PARAGRAPHS,
  CV_REVIEW_ENHANCE_TEXT,
  CV_REVIEW_NOTICE_LOCAL,
  CV_REVIEW_NOTICE_STORAGE,
  CV_REVIEW_NOTICE_VERSION,
  CV_REVIEW_STANDARD_DETAILS,
  CV_REVIEW_STANDARD_DETAILS_TITLE,
  cvReviewDialogTitle,
  CV_REVIEW_LOCAL_ONLY_LINE,
} = require('../notice');
const { PLATFORM_ERROR_CONTEXT, PLATFORM_ERROR_CONTEXT_LABELS } = require('../../platformErrorContext');

// Every reason code named in design §8.2 must have student text.
const REFUSALS = [
  'unauthorized', 'archived', 'forbidden', 'not_found', 'disabled', 'invalid_input', 'rate_limited', 'in_progress', 'unavailable',
  // Stage C AI enhancement refusals (before the CV is read)
  'ai_unavailable', 'notice_outdated', 'ai_rate_limited', 'ai_budget',
];
const UNREADABLE = ['unsupported_format', 'no_text', 'password_protected', 'file_too_large', 'file_missing', 'storage_unavailable', 'extract_failed', 'extract_timeout', 'busy'];
const AI_STATUSES = ['done', 'partial', 'not_requested', 'notice_outdated', 'disabled', 'budget', 'busy', 'rate_limited', 'timeout', 'unavailable'];

describe('messages', () => {
  test.each(REFUSALS)('refusal %s has text', (r) => {
    expect(typeof CV_REVIEW_REFUSAL_MESSAGES[r]).toBe('string');
    expect(CV_REVIEW_REFUSAL_MESSAGES[r].length).toBeGreaterThan(10);
  });

  test.each(UNREADABLE)('unreadable reason %s has text', (r) => {
    expect(CV_REVIEW_UNREADABLE_MESSAGES[r].length).toBeGreaterThan(10);
  });

  test.each(AI_STATUSES)('AI status %s is defined', (s) => {
    expect(s in CV_REVIEW_AI_STATUS_MESSAGES).toBe(true);
  });

  test('no screen text names an email vendor or a score', () => {
    const all = JSON.stringify([CV_REVIEW_REFUSAL_MESSAGES, CV_REVIEW_UNREADABLE_MESSAGES, CV_REVIEW_AI_STATUS_MESSAGES]);
    expect(all).not.toMatch(/zepto/i);
    expect(all).not.toMatch(/score|percent|grade|rank/i);
  });

  test('no-text message says the text could not be read, not that details are missing', () => {
    expect(CV_REVIEW_UNREADABLE_MESSAGES.no_text).toMatch(/couldn't read/i);
    expect(CV_REVIEW_UNREADABLE_MESSAGES.no_text).not.toMatch(/missing/i);
  });

  test('category status lines', () => {
    expect(categoryStatusLine({ status: 'issues', count: 1 })).toBe('1 issue found');
    expect(categoryStatusLine({ status: 'issues', count: 3 })).toBe('3 issues found');
    expect(categoryStatusLine({ status: 'none', count: 0 })).toBe('No issues found');
    expect(categoryStatusLine({ status: 'none_partial', count: 0 })).toBe('No issues found in the part we could read');
    expect(categoryStatusLine({ status: 'not_checked', count: 0 })).toBe('Could not check');
  });

  test('partial read messages', () => {
    expect(partialReadMessage({ partialReason: 'pages', pagesRead: 6, pagesTotal: 9 })).toBe('We read the first 6 of 9 pages.');
    expect(partialReadMessage({ partialReason: 'low_text' })).toMatch(/could not be read/);
    expect(partialReadMessage({ partialReason: null })).toBeNull();
  });

  test('retry text', () => {
    expect(retryAfterText(30)).toBe('Try again in 30 seconds.');
    expect(retryAfterText(600)).toBe('Try again in 10 minutes.');
    expect(retryAfterText(7200)).toBe('Try again in 2 hours.');
    expect(retryAfterText(undefined)).toBe('Try again later.');
  });
});

describe('notice', () => {
  test('version is set and the title names the CV', () => {
    expect(CV_REVIEW_NOTICE_VERSION).toMatch(/^cvreview-v\d+-\d{4}-\d{2}-\d{2}$/);
    expect(cvReviewDialogTitle('Product CV')).toBe('Review "Product CV"');
    expect(cvReviewDialogTitle('')).toBe('Review "this CV"');
  });

  test('notice v5 is a new version (confirmed DeepSeek training terms)', () => {
    expect(CV_REVIEW_NOTICE_VERSION).toBe('cvreview-v5-2026-12-23');
  });

  test('short standard texts: the approved wording, no provider', () => {
    expect(CV_REVIEW_NOTICE_LOCAL).toBe(
      "Your CV is checked for missing details and text structure, not visual layout or design. This review is performed on PlacementHub's servers.",
    );
    expect(CV_REVIEW_NOTICE_STORAGE).toBe('Your latest review is saved while your CV remains active.');
    expect(`${CV_REVIEW_NOTICE_LOCAL} ${CV_REVIEW_NOTICE_STORAGE} ${CV_REVIEW_STANDARD_DETAILS.join(' ')}`).not.toMatch(/deepseek/i);
  });

  test('standard details keep every v3 storage and scope disclosure', () => {
    const d = CV_REVIEW_STANDARD_DETAILS.join(' ');
    expect(d).toMatch(/text-based structure: headings, order, length and dates/);
    expect(d).toMatch(/can't check visual layout, fonts or design/);
    expect(d).toMatch(/latest review/);
    expect(d).toMatch(/short quotations/);
    expect(d).toMatch(/keeps the latest AI-assisted findings/);
    expect(d).toMatch(/new AI-assisted review replaces the earlier AI findings/);
    expect(d).toMatch(/archive the CV, its review is deleted straight away/);
    expect(d).toMatch(/deleted with your account if your account is permanently removed/);
    expect(d).toMatch(/college archives your account, your reviews are kept with your CVs and return if your account is restored/);
    // The removed commitments must not come back.
    expect(`${CV_REVIEW_NOTICE_STORAGE} ${d}`).not.toMatch(/180|7 days|expires|clean-up/);
  });

  test('consent: key facts always visible (approved wording), full disclosure in the details', () => {
    expect(CV_REVIEW_CONSENT_PARAGRAPHS).toEqual([
      'Your CV text is shared with DeepSeek, our external AI provider. We attempt to remove personal identifiers, but some identifiable information may remain.',
      'DeepSeek may process and store data in China. DeepSeek’s published terms allow it to use inputs and outputs to develop and train its models unless a separate written agreement says otherwise. DeepSeek does not publish a fixed retention period for API data.',
      'AI findings are saved with your CV review. Suggestions may be inaccurate and should be reviewed before use.',
      'Only continue if you are comfortable sharing this CV text on those terms.',
    ]);
    const d = CV_REVIEW_CONSENT_DETAILS.join(' ');
    expect(d).toMatch(/try to remove your name, email, phone number, links, address, date of birth, ID and roll numbers/);
    expect(d).toMatch(/your college's name/);
    expect(d).toMatch(/can't guarantee that every personal detail is removed/);
    expect(d).toMatch(/education, internships, projects, skills and employers, is sent as written/);
    expect(d).toMatch(/DeepSeek's own terms apply/);
    expect(d).toMatch(/does not publish a fixed period for how long it keeps API data/);
    expect(d).toMatch(/develop, train, evaluate and improve its models/);
    expect(d).toMatch(/kept on the same terms as the rest of the review/);
    expect(d).toMatch(/suggestions, not rules/);
    expect(CV_REVIEW_CONSENT_DETAILS_TITLE).toBe('What is removed and what is sent');
    expect(CV_REVIEW_STANDARD_DETAILS_TITLE).toBe('More details');
  });

  test('layout is said not to be checked and is never claimed (C3)', () => {
    const all = [CV_REVIEW_NOTICE_LOCAL, CV_REVIEW_NOTICE_STORAGE, ...CV_REVIEW_STANDARD_DETAILS, ...CV_REVIEW_CONSENT_PARAGRAPHS, ...CV_REVIEW_CONSENT_DETAILS].join(' ');
    expect(CV_REVIEW_NOTICE_LOCAL).toMatch(/not visual layout or design/);
    expect(all).not.toMatch(/section layout/i);
    expect(all).not.toMatch(/zepto/i);
  });

  test('the AI action is not labelled spelling-only (RA2); local-only line says what was not done', () => {
    expect(CV_REVIEW_ACTIONS.enhance).toBe('Enhance review with AI');
    expect(CV_REVIEW_ENHANCE_TEXT).toBe('Get additional feedback on spelling, grammar and how your experience is presented.');
    expect(CV_REVIEW_LOCAL_ONLY_LINE).toMatch(/not been done/);
  });
});

describe('platform error context', () => {
  test('resume review usage context and label exist; AI search context unchanged', () => {
    expect(PLATFORM_ERROR_CONTEXT.RESUME_REVIEW_USAGE).toBe('api_resume_review_usage');
    expect(PLATFORM_ERROR_CONTEXT_LABELS[PLATFORM_ERROR_CONTEXT.RESUME_REVIEW_USAGE]).toMatch(/CV review/);
    expect(PLATFORM_ERROR_CONTEXT.AI_SEARCH_USAGE).toBe('api_ai_search_usage');
  });
});
