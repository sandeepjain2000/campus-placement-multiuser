/**
 * The notice shown before a student's FIRST external AI search request (requirements R14, O3).
 *
 * The wording names DeepSeek as the external provider and states DeepSeek's published training terms.
 * It is subject to the owner's approval, and privacy and compliance
 * approval is a mandatory release condition. If the wording changes, bump the version so everyone
 * is asked again.
 */

export const AI_SEARCH_NOTICE_VERSION = 'v2-2026-12-23';

export const AI_SEARCH_NOTICE_TITLE = 'Before your first AI search';

export const AI_SEARCH_NOTICE_TEXT =
  "For longer searches, PlacementHub sends only the text you type to DeepSeek, an external AI provider, to work out what you are looking for. DeepSeek may process it outside India. DeepSeek’s published terms allow it to use inputs and outputs to develop and train its models unless a separate written agreement says otherwise, and DeepSeek does not publish a fixed retention period for API data. We don't send your profile or résumé. Please don't type personal or sensitive details. Short keyword searches are not sent.";

export const AI_SEARCH_NOTICE_STORAGE_KEY = 'placementhub.aiSearchNoticeAck';

/** True when this browser already acknowledged the CURRENT notice version. Never throws. */
export function readNoticeAck(storage) {
  try {
    return storage?.getItem(AI_SEARCH_NOTICE_STORAGE_KEY) === AI_SEARCH_NOTICE_VERSION;
  } catch {
    return false;
  }
}

/** Remember the acknowledgement for this browser. Returns false if storage is unavailable. */
export function writeNoticeAck(storage) {
  try {
    storage.setItem(AI_SEARCH_NOTICE_STORAGE_KEY, AI_SEARCH_NOTICE_VERSION);
    return true;
  } catch {
    return false;
  }
}

/** Client-side copy for each way an AI request can end without an interpretation. */
export const AI_SEARCH_STATUS_MESSAGES = {
  unavailable: 'AI search is unavailable right now. Showing keyword results.',
  budget: 'AI search has reached its limit for today. Showing keyword results.',
  invalid: 'Use 3 to 300 characters to try AI search. Showing keyword results.',
  loading: 'Interpreting your search…',
};

export function rateLimitedMessage(retryAfterSec) {
  const n = Number(retryAfterSec);
  const wait = Number.isFinite(n) && n > 0 ? ` Try again in ${Math.ceil(n)} seconds.` : ' Try again shortly.';
  return `You have reached the AI search limit.${wait} Showing keyword results.`;
}
