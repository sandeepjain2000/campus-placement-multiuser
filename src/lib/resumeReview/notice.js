/**
 * Student-facing notice for AI Resume Strength Review — version 4 (approved 2026-12-16): the owner's short
 * texts are shown up front and the full v3 disclosures (design §15.12) sit in expandable details, so nothing
 * was removed. v3: stored latest review kept while the CV is active.
 *
 * Approval of the wording does NOT release AI processing of real CVs: new AI requests need this exact version
 * listed in `RESUME_REVIEW_AI_APPROVED_NOTICE` or approved by SuperAdmin on Platform Settings → CV review
 * (privacy gate G6). Changing any text here means bumping the version, which closes the gate again until the
 * new version is approved (AC13.3). SuperAdmin can approve it on that screen without a redeploy.
 *
 * The consent panel is shown EVERY time before anything is sent. v5 states DeepSeek's published training
 * terms and that DeepSeek does not publish a fixed retention period for API data.
 */

export const CV_REVIEW_NOTICE_VERSION = 'cvreview-v5-2026-12-23';
// Earlier versions: AI findings stored under v3 or v4 stay visible while RESUME_REVIEW_AI_APPROVED_NOTICE lists them
// (G7, isStoredAiVisible). New AI requests need v5 listed. Recommended value:
// "cvreview-v5-2026-12-23,cvreview-v4-2026-12-16,cvreview-v3-2026-12-16".

export function cvReviewDialogTitle(label) {
  const clean = String(label ?? '').trim() || 'this CV';
  return `Review "${clean}"`;
}

/**
 * v4 (approved 2026-12-16): short texts shown up front, the full v3 disclosures kept in expandable details.
 * Under every result (local and AI).
 */
export const CV_REVIEW_NOTICE_LOCAL =
  "Your CV is checked for missing details and text structure, not visual layout or design. This review is performed on PlacementHub's servers.";
export const CV_REVIEW_NOTICE_STORAGE = 'Your latest review is saved while your CV remains active.';

/** Expandable "More details" under every result: what is checked and how the review is saved (v3 content). */
export const CV_REVIEW_STANDARD_DETAILS_TITLE = 'More details';
export const CV_REVIEW_STANDARD_DETAILS = Object.freeze([
  "PlacementHub's checks look at the text of this CV for missing details and its text-based structure: headings, order, length and dates. We can't check visual layout, fonts or design.",
  "We keep this CV's latest review so you can open it again: the findings shown here, including short quotations from your CV, and when each part was produced.",
  "PlacementHub's own checks and AI-assisted checks may have been run at different times. Running PlacementHub's checks again updates that part and keeps the latest AI-assisted findings; a new AI-assisted review replaces the earlier AI findings.",
  'If you archive the CV, its review is deleted straight away. It is also deleted with your account if your account is permanently removed.',
  'If your college archives your account, your reviews are kept with your CVs and return if your account is restored.',
]);

/** "Enhance review with AI" card (only when new AI requests are allowed). Not labelled spelling-only (RA2). */
export const CV_REVIEW_ENHANCE_TITLE = 'Enhance review with AI';
export const CV_REVIEW_ENHANCE_TEXT = 'Get additional feedback on spelling, grammar and how your experience is presented.';

/** Consent panel, shown every time before anything is sent. The key facts are always visible. */
export const CV_REVIEW_CONSENT_TITLE = 'Enhance this review with AI';
export const CV_REVIEW_CONSENT_PARAGRAPHS = Object.freeze([
  'Your CV text is shared with DeepSeek, our external AI provider. We attempt to remove personal identifiers, but some identifiable information may remain.',
  'DeepSeek may process and store data in China. DeepSeek’s published terms allow it to use inputs and outputs to develop and train its models unless a separate written agreement says otherwise. DeepSeek does not publish a fixed retention period for API data.',
  'AI findings are saved with your CV review. Suggestions may be inaccurate and should be reviewed before use.',
  'Only continue if you are comfortable sharing this CV text on those terms.',
]);

/** Expandable details inside the consent panel (the full v3 disclosure; nothing removed). */
export const CV_REVIEW_CONSENT_DETAILS_TITLE = 'What is removed and what is sent';
export const CV_REVIEW_CONSENT_DETAILS = Object.freeze([
  "The AI checks look at spelling, grammar, how your experience is described and entries without details.",
  "Before sending, we try to remove your name, email, phone number, links, address, date of birth, ID and roll numbers, personal details such as religion or marital status, and your college's name. We can't guarantee that every personal detail is removed.",
  'The rest, including your education, internships, projects, skills and employers, is sent as written, so it could still identify you to someone who knows your background.',
  "DeepSeek's own terms apply. Unless a separate written agreement says otherwise, DeepSeek may use inputs and outputs to develop, train, evaluate and improve its models after encryption and de-identification. DeepSeek does not publish a fixed period for how long it keeps API data.",
  'The AI-assisted findings are kept on the same terms as the rest of the review. Treat AI suggestions as suggestions, not rules.',
]);

export const CV_REVIEW_NEXT_STEP = 'Edit your CV file to address these points, then upload the new version.';

export const CV_REVIEW_ACTIONS = Object.freeze({
  review: 'Review this CV',
  enhance: 'Enhance review with AI',
  agree: 'Agree and enhance',
  cancel: 'Cancel',
  runAgain: 'Run review again',
  uploadRevised: 'Upload revised CV',
  close: 'Close',
});

/** Under the results, only when AI-assisted findings are shown (DeepSeek ToS 8.1). */
export const CV_REVIEW_AI_RESULT_LINE =
  'Generated with the help of AI. It may contain mistakes; treat these as suggestions.';

/** At the top of the results whenever no AI-assisted findings are shown (honest coverage, R10). */
export const CV_REVIEW_LOCAL_ONLY_LINE =
  "PlacementHub's checks only. Spelling, grammar and some best-practice checks have not been done.";

/** Post-upload invitation (AC14.6). */
export function cvReviewInvitationText(label) {
  const clean = String(label ?? '').trim() || 'Your CV';
  return `"${clean}" uploaded. You can review it now.`;
}
