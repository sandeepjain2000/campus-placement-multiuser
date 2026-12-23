/**
 * Text clean-up and section detection for AI Resume Strength Review (design §5.1–5.2).
 *
 * The output of `normalizeCvText` is the "reviewed text": every quote, position and finding refers to
 * it. Pure functions, no I/O, no logging.
 */

const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;
const LIGATURES = [
  [/\uFB00/g, 'ff'],
  [/\uFB01/g, 'fi'],
  [/\uFB02/g, 'fl'],
  [/\uFB03/g, 'ffi'],
  [/\uFB04/g, 'ffl'],
];

/** Clean extracted text without changing its words. */
export function normalizeCvText(raw) {
  let t = String(raw ?? '');
  t = t.replace(/\r\n?/g, '\n').replace(/\f/g, '\n');
  t = t.replace(ZERO_WIDTH, '');
  for (const [re, to] of LIGATURES) t = t.replace(re, to);
  t = t.replace(/[\u00A0\u2007\u202F\t]/g, ' ');
  t = t
    .split('\n')
    .map((line) => line.replace(/ {2,}/g, ' ').trim())
    .join('\n');
  t = t.replace(/\n{3,}/g, '\n\n');
  return t.trim();
}

/** Student-facing names for section keys. */
export const SECTION_LABELS = Object.freeze({
  header: 'Top of CV',
  education: 'Education',
  experience: 'Experience',
  internships: 'Internships',
  projects: 'Projects',
  skills: 'Skills',
  certifications: 'Certifications and courses',
  achievements: 'Achievements',
  activities: 'Activities',
  summary: 'Summary',
  personal: 'Personal details',
  other: 'Other',
  whole: 'Whole CV',
});

/** Words that may appear in a heading. A heading must consist only of these. */
const HEADING_VOCAB = new Set(
  (
    'education educational academic academics qualification qualifications details detail ' +
    'experience experiences work professional employment history career ' +
    'internship internships industrial summer training trainings ' +
    'project projects personal major minor mini academic key ' +
    'skills skill technical core competencies competency technologies technology tools tech stack ' +
    'proficiency proficiencies expertise areas ' +
    'certifications certification certificates certificate courses course workshops workshop online ' +
    'achievements achievement awards award honours honors recognition accomplishments ' +
    'extracurricular extra curricular co activities activity positions position of responsibility responsibilities ' +
    'volunteering volunteer leadership hackathons hackathon competitions ' +
    'summary objective profile about me overview ' +
    'information info declaration contact ' +
    'hobbies interests languages language known references publications research coursework relevant other and'
  ).split(/\s+/),
);

/** Ordered rules: the first whose test matches the heading's words gives its key. */
const HEADING_RULES = [
  ['internships', /\bintern|\bindustrial\b|\bsummer training\b/],
  ['projects', /\bproject/],
  ['experience', /\bexperience|\bemployment\b|\bwork\b/],
  ['education', /\beducation|\bacademic|\bqualification|\bcoursework\b/],
  ['skills', /\bskill|\bcompetenc|\btechnolog|\btools\b|\btech stack\b|\bproficienc|\bexpertise\b/],
  ['certifications', /\bcertif|\bcourses?\b|\bworkshops?\b|\btrainings?\b/],
  ['achievements', /\bachievement|\bawards?\b|\bhonou?rs\b|\brecognition\b|\baccomplishment/],
  ['activities', /\bextra ?curricular|\bco curricular|\bactivit|\bresponsibilit|\bvolunteer|\bleadership\b|\bhackathon|\bcompetitions\b|\bpositions?\b/],
  ['summary', /\bsummary\b|\bobjective\b|\bprofile\b|\babout me\b|\boverview\b/],
  ['personal', /\bpersonal\b|\bdeclaration\b|\bcontact\b|\binformation\b/],
  ['other', /\bhobbies\b|\binterests\b|\blanguages?\b|\breferences\b|\bpublications\b|\bresearch\b/],
];

const NON_KEY_WORDS = new Set(['and', 'of', 'details', 'detail', 'key', 'other', 'relevant', 'online', 'info', 'known', 'me', 'co', 'extra']);

function headingWords(text) {
  return String(text)
    .toLowerCase()
    .replace(/[&/,|+\-–—:]/g, ' ')
    .replace(/[^a-z ]/g, '')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * If `text` is a section heading, return its key, else null.
 * A heading is short (≤ 40 chars), has no sentence punctuation apart from a trailing colon, and every
 * word is heading vocabulary, with at least one meaningful word.
 */
export function headingKey(text) {
  const s = String(text || '').trim();
  if (!s || s.length > 40) return null;
  if (/[.;!?]$/.test(s) || /\d/.test(s) || /@|https?:/i.test(s)) return null;
  const words = headingWords(s.replace(/:$/, ''));
  if (!words.length || words.length > 6) return null;
  if (!words.every((w) => HEADING_VOCAB.has(w))) return null;
  if (words.every((w) => NON_KEY_WORDS.has(w))) return null;
  const joined = words.join(' ');
  for (const [key, re] of HEADING_RULES) if (re.test(joined)) return key;
  return null;
}

/**
 * Split reviewed text into lines with positions and section keys.
 * Inline headings such as "Technical Skills: Java, C++" start a section on the same line.
 * @returns {{ lines: { text: string, start: number, end: number, section: string, isHeading: boolean }[],
 *            headings: { key: string, text: string, lineIndex: number }[],
 *            present: Set<string> }}
 */
export function splitSections(text) {
  const lines = [];
  const headings = [];
  const present = new Set();
  let section = 'header';
  let pos = 0;
  const raw = String(text || '').split('\n');
  raw.forEach((lineText, index) => {
    const start = pos;
    const end = pos + lineText.length;
    pos = end + 1;
    let isHeading = false;
    const whole = headingKey(lineText);
    if (whole) {
      section = whole;
      isHeading = true;
      headings.push({ key: whole, text: lineText, lineIndex: index });
    } else {
      const inline = /^([A-Za-z][A-Za-z &/,'-]{2,38}):\s*(\S.*)$/.exec(lineText);
      const key = inline ? headingKey(inline[1]) : null;
      if (key) {
        section = key;
        headings.push({ key, text: inline[1], lineIndex: index });
      }
    }
    if (section !== 'header' && lineText.trim()) present.add(section);
    lines.push({ text: lineText, start, end, section, isHeading });
  });
  return { lines, headings, present };
}
