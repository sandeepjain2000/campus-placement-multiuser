/**
 * Fixed student-facing text for AI Resume Strength Review (design §8.2). Never generated, never
 * containing provider text or CV content. Safe for both server and client.
 */

/** Refusals of the whole request (`ok: false`). */
export const CV_REVIEW_REFUSAL_MESSAGES = Object.freeze({
  unauthorized: 'Sign in again to review your CV.',
  archived: 'Your student account has been archived. Contact your placement office if this is a mistake.',
  forbidden: "You can't review CVs from this session.",
  not_found: "This CV isn't available. It may have been archived.",
  disabled: "CV review isn't available right now.",
  invalid_input: 'Something went wrong. Reload the page and try again.',
  rate_limited: "You've reached the review limit. Try again later.",
  in_progress: 'This CV is already being reviewed. Wait for that review to finish.',
  unavailable: "The review couldn't be completed. Try again later.",
  // AI enhancement (Stage C): refused before the CV is read, so nothing is sent and no allowance is used.
  ai_unavailable: "AI-enhanced review isn't available right now. Your PlacementHub review is unchanged.",
  notice_outdated: 'The privacy notice has changed. Close this review and open it again to read it before using AI.',
  ai_rate_limited: "You've reached the AI-enhanced review limit. Try again later.",
  ai_already_reviewed: 'This CV already has an AI-assisted review. Upload a revised CV to get a new one.',
  ai_budget: 'AI-enhanced reviews have reached their limit for today. Try again tomorrow.',
});

/** Reasons the CV file could not be read; shown inside the dialog. */
export const CV_REVIEW_UNREADABLE_MESSAGES = Object.freeze({
  unsupported_format:
    'We can only review PDF and Word (.docx) files. Save this CV as PDF or .docx and upload it again.',
  no_text:
    "We couldn't read any text in this file. Scanned or image-only PDFs can't be reviewed. Upload a text-based PDF or .docx.",
  password_protected: 'This PDF is password-protected. Upload a copy without a password.',
  file_too_large: 'This file is larger than 5 MB.',
  file_missing: 'This file is no longer available. Upload the CV again.',
  storage_unavailable: "We couldn't read this file right now. Try again, or re-save it as PDF or .docx.",
  extract_failed: "We couldn't read this file right now. Try again, or re-save it as PDF or .docx.",
  extract_timeout: "We couldn't read this file right now. Try again, or re-save it as PDF or .docx.",
  busy: 'Reviews are busy right now. Try again in a minute.',
});

/** Why the AI-assisted checks did not run or did not finish. */
export const CV_REVIEW_AI_STATUS_MESSAGES = Object.freeze({
  done: null,
  partial: 'The AI checks covered only the first part of this CV.',
  not_requested: 'AI-assisted checks have not been run for this review.',
  notice_outdated: 'The privacy notice changed. Open the review again to see it before using AI.',
  disabled: 'AI checks are not available right now.',
  budget: 'AI checks have reached their limit for today.',
  busy: 'AI checks are busy right now. Try again in a minute.',
  rate_limited: 'AI checks have reached their limit. Try again later.',
  timeout: 'The AI checks took too long and were stopped.',
  unavailable: 'AI checks are unavailable right now.',
});

/** Coverage notes when only part of the text was read. */
export function partialReadMessage({ partialReason, pagesRead, pagesTotal }) {
  if (partialReason === 'pages' && Number(pagesTotal) > Number(pagesRead)) {
    return `We read the first ${pagesRead} of ${pagesTotal} pages.`;
  }
  if (partialReason === 'length') return 'This CV is very long, so only the first part was reviewed.';
  if (partialReason === 'low_text') return 'Some text in this file could not be read.';
  return null;
}

/** Status line for a category (design §8.1). Counts are the number of findings shown, not a score. */
export function categoryStatusLine({ status, count }) {
  const n = Number(count) || 0;
  if (status === 'issues') return `${n} ${n === 1 ? 'issue' : 'issues'} found`;
  if (status === 'none') return 'No issues found';
  if (status === 'none_partial') return 'No issues found in the part we could read';
  if (status === 'none_limited') return 'No issues found by the checks that ran';
  return 'Could not check';
}

/** Student-facing names of individual checks, used in "Not checked: …" notes. */
export const CHECK_LABELS = Object.freeze({
  spelling: 'spelling',
  grammar: 'grammar',
  punctuation: 'punctuation',
  tense: 'verb tense',
  spelling_variant_mix: 'mixed spelling styles',
  vague_description: 'vague descriptions',
  long_paragraph: 'long paragraphs',
  section_order: 'section order',
  entry_without_description: 'entries without descriptions',
  missing_email: 'email address',
  missing_phone: 'phone number',
  missing_education: 'education details',
  missing_degree: 'degree or branch',
  missing_education_years: 'education years',
  missing_experience_any: 'projects or other experience',
  missing_skills: 'skills section',
  length_pages: 'length',
  mixed_date_formats: 'date formats',
  repeated_line: 'repeated lines',
  no_headings: 'section headings',
});

export function notCheckedNote(types) {
  const labels = [...new Set((types || []).map((t) => CHECK_LABELS[t]).filter(Boolean))];
  return labels.length ? `Not checked: ${labels.join(', ')}.` : null;
}

/** "Try again in N minutes" text for a rate-limited refusal. */
export function retryAfterText(retryAfterSec) {
  const n = Number(retryAfterSec);
  if (!Number.isFinite(n) || n <= 0) return 'Try again later.';
  if (n < 90) return `Try again in ${Math.max(1, Math.ceil(n))} seconds.`;
  const minutes = Math.ceil(n / 60);
  if (minutes < 90) return `Try again in ${minutes} minutes.`;
  return `Try again in ${Math.ceil(minutes / 60)} hours.`;
}
