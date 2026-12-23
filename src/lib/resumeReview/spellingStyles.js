/**
 * British/Indian vs US spelling detection for CV words (requirements AC5.3).
 *
 * Both styles are correct. A "mixed spelling styles" finding may only be shown when the CV really
 * uses both. Measured 2026-12-11 on synthetic CVs: the model flagged "Organised" and "Recognised" as
 * mixed in CVs that used British spelling only. Used only to DROP such findings; it never creates one.
 *
 * Word stems common in Indian CVs, matched with the usual endings. Conservative on purpose: a CV that
 * only uses words outside this list simply gets no variant finding.
 */

const IZE_STEMS = [
  'organi', 'recogni', 'speciali', 'optimi', 'utili', 'priori', 'summari', 'customi', 'digiti', 'standardi',
  'visuali', 'minimi', 'maximi', 'automati', 'categori', 'finali', 'initiali', 'normali', 'personali',
  'capitali', 'moderni', 'realis', 'analys', 'synchroni', 'containeri', 'virtuali', 'tokeni', 'emphasi',
];
const ENDINGS = ['e', 'ed', 'es', 'ing', 'ation', 'ations', 'er', 'ers'];

const BRITISH_WORDS = [
  'behaviour', 'behaviours', 'colour', 'colours', 'favourite', 'honour', 'honours', 'labour', 'endeavour',
  'centre', 'centres', 'programme', 'programmes', 'modelling', 'modelled', 'travelled', 'travelling',
  'labelled', 'labelling', 'cancelled', 'catalogue', 'licence', 'defence', 'enrolment', 'fulfil',
];
const US_WORDS = [
  'behavior', 'behaviors', 'color', 'colors', 'favorite', 'honor', 'honors', 'labor', 'endeavor',
  'center', 'centers', 'modeling', 'modeled', 'traveled', 'traveling', 'labeled', 'labeling', 'canceled',
  'catalog', 'defense', 'enrollment', 'fulfill',
];

function stemWords(letter) {
  const out = [];
  for (const stem of IZE_STEMS) {
    // "analys"/"realis" stems already carry their letter; the rest take s (British) or z (US).
    if (stem === 'analys') out.push(...(letter === 's' ? ['analyse', 'analysed', 'analyses', 'analysing'] : ['analyze', 'analyzed', 'analyzes', 'analyzing']));
    else if (stem === 'realis') out.push(...(letter === 's' ? ['realise', 'realised', 'realising'] : ['realize', 'realized', 'realizing']));
    else for (const end of ENDINGS) out.push(`${stem}${letter}${end}`);
  }
  return out;
}

const BRITISH = new Set([...stemWords('s'), ...BRITISH_WORDS]);
const US = new Set([...stemWords('z'), ...US_WORDS]);

/** Which spelling styles appear in `text`: { british: boolean, us: boolean }. */
export function spellingStylesIn(text) {
  let british = false;
  let us = false;
  for (const w of String(text ?? '').toLowerCase().match(/[a-z]+/g) || []) {
    if (!british && BRITISH.has(w)) british = true;
    if (!us && US.has(w)) us = true;
    if (british && us) break;
  }
  return { british, us };
}

/** True only when the CV uses both British/Indian and US forms of the listed words. */
export function hasMixedSpellingStyles(text) {
  const s = spellingStylesIn(text);
  return s.british && s.us;
}
