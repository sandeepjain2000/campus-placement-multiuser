/**
 * Student-facing text for Suggest Skills (PH-SEC-02). Safe for server and client. Never generated.
 *
 * The consent text was approved by the owner on 2026-12-16 (wording below, unchanged). Approval of the wording does
 * NOT by itself release AI processing: new AI requests need this exact version listed in
 * `SKILL_SUGGEST_AI_APPROVED_NOTICE` or approved by SuperAdmin on Platform Settings → CV review
 * (same release gate as CV review). Changing any consent text means bumping the
 * version, which closes the gate again until the new version is approved. SuperAdmin can approve it on that
 * screen without a redeploy.
 *
 * The AI consent dialog is shown every time before anything is sent to the AI provider. Extraction runs without it
 * (nothing leaves PlacementHub).
 */

export const SKILL_SUGGEST_NOTICE_VERSION = 'skills-v2-2026-12-23';

/** Title of the AI consent dialog (the dialog is shown only before AI is used). */
export const SKILL_SUGGEST_DIALOG_TITLE = 'Get AI skill suggestions';

/** Owner-approved notice (2026-12-16), shown before AI is used. */
export const SKILL_SUGGEST_NOTICE_TEXT =
  'Your CV or profile text is shared with DeepSeek, our external AI provider, to identify relevant skills. We attempt to remove personal identifiers, but some identifiable information may remain. DeepSeek may process and store data in China. DeepSeek’s published terms allow it to use inputs and outputs to develop and train its models unless a separate written agreement says otherwise. DeepSeek does not publish a fixed retention period for API data. Review the suggested skills before saving. Only continue if you are comfortable sharing this text on those terms.';

/**
 * What "Extract skills from CV" does (no data leaves PlacementHub). Not part of the versioned AI
 * consent text, so changing it does not need a new notice version.
 */
export const SKILL_SUGGEST_KEYWORDS_TEXT =
  'Extract skills from CV finds skills already written in your CV, using a list of common skills on PlacementHub’s servers. Nothing is shared.';

/** Intro shown in the AI consent dialog, above the approved notice. */
export const SKILL_SUGGEST_AI_INTRO =
  'AI finds the skills written in your CV and also recommends other relevant skills based on your education, projects and experience.';

export const SKILL_SUGGEST_AI_UNAVAILABLE_TEXT =
  "AI suggestions aren't available right now. You can still use Extract skills from CV.";

export const SKILL_SUGGEST_ACTIONS = Object.freeze({
  extract: 'Extract skills from CV',
  extracting: 'Extracting skills…',
  ai: 'Get AI skill suggestions',
  aiRunning: 'Getting AI suggestions…',
  useAi: 'Get AI suggestions',
  extractInstead: 'Extract skills from CV',
  cancel: 'Cancel',
  add: 'Add',
  addAll: 'Add all',
});

export const SKILL_SUGGEST_HINT = 'Press Enter or comma to add a skill.';

/** Short explanation of the two actions, shown under the buttons. */
export const SKILL_SUGGEST_ACTIONS_HELP = Object.freeze({
  extract: 'Finds skills already written in your default CV (or your profile if the CV can’t be read). Nothing leaves PlacementHub.',
  ai: 'Also recommends other relevant skills based on your education, projects and experience. Uses DeepSeek; you’ll see what is shared first.',
});

/** Loading states: what is happening right now (shown in place of the suggestions while a request runs). */
export const SKILL_SUGGEST_PROGRESS = Object.freeze({
  keywords: {
    title: 'Extracting skills from your CV…',
    detail: 'Reading your default CV and matching it against PlacementHub’s skill list.',
  },
  ai: {
    title: 'Getting AI skill suggestions…',
    detail: 'Reading your CV, then asking the AI for found and recommended skills. This can take a few seconds.',
  },
  checking: 'Checking whether AI suggestions are available…',
});

/** Shown with every result (owner wording, 2026-12-17). */
export const SKILL_SUGGEST_SELECT_NOTE =
  'Only add skills you possess. Use other suggestions as ideas for learning. Consider adding relevant skills you possess to your CV as well.';

/** Inline result groups and labels. */
export const SKILL_SUGGEST_GROUPS = Object.freeze({
  found: 'Found in your CV',
  foundProfile: 'Found in your profile',
  foundHint: 'Written in your CV. Add the ones that are correct.',
  foundProfileHint: 'Written in your profile. Add the ones that are correct.',
  foundAllAdded: 'All found skills are in your list.',
  recommended: 'AI-recommended skills',
  recommendedHint: 'Not in your CV. These are ideas, not confirmed skills: add one only if you have it.',
  recommendedAllAdded: 'All recommended skills are in your list.',
  mayHave: 'You may already have this',
  toLearn: 'Worth learning',
  none: 'No new skills were found here.',
  dismiss: 'Hide suggestions',
});

/** Fixed messages returned by the API and shown as-is. No provider text, no CV content. */
export const SKILL_SUGGEST_MESSAGES = Object.freeze({
  // Refusals (ok: false).
  unauthorized: 'Sign in again to get skill suggestions.',
  not_found: "Your student profile couldn't be found. Reload the page and try again.",
  invalid_input: 'Something went wrong. Reload the page and try again.',
  notice_outdated: 'The privacy notice has changed. Click "Get AI skill suggestions" again to read it.',
  rate_limited: "You've reached the limit for skill suggestions. Try again later.",
  in_progress: 'Skill suggestions are already running. Wait for them to finish.',
  no_text: 'No readable text was found in your CV or profile. Add projects or a bio to your profile, or upload a text-based PDF or Word (.docx) CV.',
  no_matches: 'No new skills were found in your CV or profile. You can add skills by typing them.',
  server_error: 'Skill suggestions failed. Try again later.',
  // Notes shown with a result.
  used_profile_no_cv: 'No CV is set as your default, so your profile text (bio, projects, internships) was used.',
  used_profile_cv_unreadable: "Your CV couldn't be read, so your profile text (bio, projects, internships) was used instead.",
  cv_partial: 'Only the first part of your CV was read.',
  ai_unavailable: "AI suggestions aren't available right now, so only skills extracted from your CV are shown.",
  ai_rate_limited: "You've reached the limit for AI suggestions, so only skills extracted from your CV are shown. Try AI again later.",
  ai_failed: "AI suggestions couldn't be completed, so only skills extracted from your CV are shown.",
  keywords_less_comprehensive:
    'Extraction finds common skills written in your CV. Get AI skill suggestions to find more and see recommended skills.',
  review_before_saving:
    'Only add skills you possess. Use other suggestions as ideas for learning. Consider adding relevant skills you possess to your CV as well.',
});

/** Why the CV file could not be read (shown with the profile-text note). Mirrors CV review wording. */
export const SKILL_SUGGEST_UNREADABLE_MESSAGES = Object.freeze({
  unsupported_format: 'Only PDF, Word (.docx) and plain-text CVs can be read. Old Word (.doc) files need to be saved as .docx or PDF.',
  no_text: "No text could be read from your CV. Scanned or image-only PDFs can't be read.",
  password_protected: 'Your CV is password-protected.',
  file_too_large: 'Your CV is larger than 5 MB.',
  file_missing: 'Your CV file is no longer available. Upload it again.',
  storage_unavailable: "Your CV couldn't be read right now.",
  extract_failed: "Your CV couldn't be read right now.",
  extract_timeout: "Your CV couldn't be read right now.",
  busy: "Your CV couldn't be read right now. Try again in a minute.",
});
