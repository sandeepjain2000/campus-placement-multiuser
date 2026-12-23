/**
 * Stops the AI's free-text fields (`issue`, `suggestion`) from carrying a rewritten sentence of the CV
 * (requirements D5, AC5.4: no automatic rewriting; replacements are a word or short phrase only).
 *
 * Measured 2026-12-11 on synthetic CVs: a grammar finding's suggestion read
 * "Use 'My team and I surveyed 40 houses.'" — a whole rewritten sentence passed through a field
 * that had no word limit. Short corrections ("Change 'were' to 'was'") and general guidance
 * ("If you have a measurable result, consider adding it") are legitimate and are kept.
 *
 * A field counts as a rewrite when it has:
 *  1. a quoted passage of more than MAX_QUOTED_WORDS words that is NOT verbatim CV text (citing the
 *     CV is fine; an altered version of it is a rewrite), or
 *  2. an introducer such as "rewrite as:", "use:", "for example:", "change it to:" followed by more
 *     than MAX_QUOTED_WORDS words, or
 *  3. (suggestion only) a run of COPY_RUN or more consecutive words copied from the CV: guidance has
 *     no reason to restate a CV sentence, and an edited sentence usually keeps most of its words.
 * The field is then replaced with fixed guidance for the finding type; the finding is kept.
 */

export const MAX_QUOTED_WORDS = 6;
export const COPY_RUN = 7;

const words = (s) => (String(s).toLowerCase().match(/[a-z0-9]+(?:['’][a-z]+)?/g) || []);

/** Quoted passages: “…”, "…", and '…' where the single quotes are not apostrophes inside words. */
function quotedPassages(text) {
  const out = [];
  const s = String(text);
  for (const re of [/“([^”]*)”/g, /"([^"]*)"/g, /(?:^|[\s(:,])'([^']+?)'(?=$|[\s).,;:!?])/g, /‘([^’]*)’/g]) {
    for (const m of s.matchAll(re)) out.push(m[1]);
  }
  return out;
}

const INTRO =
  /\b(?:rewrite|re-write|rephrase|reword|write|use|try|say|for example|e\.g\.|such as|replace (?:it|this|the line|the sentence) with|change (?:it|this|the line|the sentence) to)\b[^:]{0,20}:\s*(.+)$/i;

/**
 * Prepare the CV text once per review.
 * @param {string} cvText
 */
export function prepareCvText(cvText) {
  const w = words(cvText);
  const runs = new Set();
  for (let i = 0; i + COPY_RUN <= w.length; i += 1) runs.add(w.slice(i, i + COPY_RUN).join(' '));
  return { joined: ` ${w.join(' ')} `, runs };
}

function copiesCvRun(text, runs) {
  const w = words(text);
  for (let i = 0; i + COPY_RUN <= w.length; i += 1) {
    if (runs.has(w.slice(i, i + COPY_RUN).join(' '))) return true;
  }
  return false;
}

/**
 * @param {string} text  an AI `issue` or `suggestion`
 * @param {{ joined: string, runs: Set<string> }} cv  from `prepareCvText`
 * @param {{ field: 'issue' | 'suggestion' }} opts
 */
export function containsRewrite(text, cv, { field }) {
  for (const q of quotedPassages(text)) {
    const w = words(q);
    if (w.length > MAX_QUOTED_WORDS && !cv.joined.includes(` ${w.join(' ')} `)) return true;
  }
  const intro = INTRO.exec(String(text));
  if (intro) {
    const w = words(intro[1]);
    if (w.length > MAX_QUOTED_WORDS && !cv.joined.includes(` ${w.join(' ')} `)) return true;
  }
  return field === 'suggestion' && copiesCvRun(text, cv.runs);
}

/** Fixed text used when the AI's own wording is withheld. Never contains CV text. */
export const FIXED_ISSUE = Object.freeze({
  spelling: 'This text may contain a spelling mistake.',
  grammar: 'This text may contain a grammar mistake.',
  punctuation: 'The punctuation here may need checking.',
  tense: 'Verb tenses in this entry may not match.',
  spelling_variant_mix: 'British/Indian and US spellings are mixed in this CV.',
  vague_description: 'This description could be more specific.',
  long_paragraph: 'This paragraph is long and may be hard to scan.',
  section_order: 'The order of sections may make key details harder to find.',
  entry_without_description: 'This entry has a title but no description.',
});

export const FIXED_SUGGESTION = Object.freeze({
  spelling: 'Correct the spelling of the quoted word.',
  grammar: 'Correct the grammar in the quoted text.',
  punctuation: 'Check the punctuation in the quoted text.',
  tense: 'Use one verb tense consistently in this entry.',
  spelling_variant_mix: 'Keep one spelling style throughout the CV.',
  vague_description: 'Say what you did and, if you have a measurable result, consider adding it.',
  long_paragraph: 'Consider splitting this into short points.',
  section_order: 'Consider placing your most relevant sections first.',
  entry_without_description: 'Add a short line describing what you did.',
});
