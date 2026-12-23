import { SECTION_LABELS, splitSections } from '@/lib/resumeReview/normalizeText';

/**
 * Deterministic checks that run on PlacementHub's server, on the full UNREDACTED reviewed text
 * (requirements R4, R6, AC4.1; design §5.3). Pure: no I/O, no logging. Messages are fixed text.
 *
 * Fair to freshers and alumni: projects, internships, training, volunteering and hackathons all
 * count as experience; CGPA, LinkedIn, GitHub, portfolio and certifications are never required.
 *
 * When the text is partial (pages cut, length cut or low text), "Fix" findings about missing details
 * are softened to "Recommended / we could not find", and checks that need the whole text are skipped.
 */

import { hasPhoneNumber } from '@/lib/resumeReview/phonePatterns';

export { hasPhoneNumber };

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

const EDUCATION_KEYWORDS =
  /\b(universit(?:y|ies)|college|institute|school|vidyalaya|polytechnic|iit|nit|iiit|bits|b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|bca|mca|m\.?\s?tech|m\.?\s?sc|mba|bba|b\.?\s?com|m\.?\s?com|b\.?\s?a\.?|diploma|bachelor|master|ph\.?\s?d|class\s*(?:x|xii|10|12)(?:th)?|10th|12th|cbse|icse|hsc|ssc|higher secondary|matriculation|intermediate)\b/i;

const DEGREE_OR_BRANCH =
  /\b(b\.?\s?tech|b\.?\s?e\b|b\.?\s?sc|bca|mca|m\.?\s?tech|m\.?\s?sc|mba|bba|b\.?\s?com|m\.?\s?com|b\.?\s?a\b|m\.?\s?a\b|diploma|bachelor|master|ph\.?\s?d|computer science|information technology|electronics|electrical|mechanical|civil|chemical|biotechnology|commerce|economics|mathematics|physics|chemistry|arts|management|engineering|data science|artificial intelligence)\b/i;

const YEAR_OR_STATUS = /\b(19[9]\d|20[0-3]\d)\b|\b(expected|pursuing|present|current(?:ly)?|ongoing)\b/i;

const EXPERIENCE_KEYWORDS = /\b(projects?|intern(?:ship)?s?|hackathons?|volunteer(?:ing|ed)?|training|workshops?|freelanc\w*|worked|developed|built|designed)\b/i;

const MONTHS_SHORT = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)';
const MONTHS_LONG = '(january|february|march|april|june|july|august|september|october|november|december)';
const DATE_STYLES = [
  ['Month YYYY', new RegExp(`\\b${MONTHS_LONG}\\s+(19|20)\\d{2}\\b`, 'i')],
  ['Mon YYYY', new RegExp(`\\b${MONTHS_SHORT}\\.?\\s+(19|20)\\d{2}\\b`, 'i')],
  ["Mon 'YY", new RegExp(`\\b${MONTHS_SHORT}\\.?\\s*['’]\\d{2}\\b`, 'i')],
  ['DD/MM/YYYY', /\b\d{1,2}[/.-]\d{1,2}[/.-](19|20)\d{2}\b/],
  ['MM/YYYY', /(?<![\d/.-])(0?[1-9]|1[0-2])[/-](19|20)\d{2}\b/],
  ['YYYY-MM', /\b(19|20)\d{2}-(0[1-9]|1[0-2])\b(?!-\d)/],
];

function finding(category, type, severity, section, issue, suggestion, quote = null) {
  return {
    id: `local:${type}`,
    category,
    type,
    severity,
    section: SECTION_LABELS[section] || SECTION_LABELS.whole,
    quote,
    issue,
    suggestion,
    source: 'local',
  };
}

/** Every local check, with its category (used to say which checks ran). */
export const LOCAL_CHECKS = Object.freeze({
  missing_email: 'missing_details',
  missing_phone: 'missing_details',
  missing_education: 'missing_details',
  missing_degree: 'missing_details',
  missing_education_years: 'missing_details',
  missing_experience_any: 'missing_details',
  missing_skills: 'missing_details',
  length_pages: 'best_practices',
  mixed_date_formats: 'best_practices',
  repeated_line: 'best_practices',
  no_headings: 'best_practices',
});

/** Checks skipped when the text is partial (they need the whole CV). */
const NEEDS_COMPLETE_TEXT = new Set(['missing_degree', 'missing_education_years', 'missing_experience_any', 'missing_skills', 'no_headings']);

/**
 * @param {{ text: string, extraction: { kind?: string, pagesTotal?: number | null, truncated?: boolean, lowDensity?: boolean },
 *           isAlumni?: boolean }} input
 * @returns {{ findings: object[], ran: string[], skipped: string[], partial: boolean, sections: ReturnType<typeof splitSections> }}
 */
export function runLocalChecks({ text, extraction = {}, isAlumni = false }) {
  const body = String(text || '');
  const sections = splitSections(body);
  const partial = Boolean(extraction.truncated || extraction.lowDensity);
  const findings = [];
  const ran = [];
  const skipped = [];
  const run = (type, fn) => {
    if (partial && NEEDS_COMPLETE_TEXT.has(type)) {
      skipped.push(type);
      return;
    }
    ran.push(type);
    const f = fn();
    if (f) findings.push(f);
  };
  const missing = (type, fixIssue, partialIssue, suggestion, section = 'header') =>
    partial
      ? finding('missing_details', type, 'recommended', section, partialIssue, suggestion)
      : finding('missing_details', type, 'fix', section, fixIssue, suggestion);

  const linesIn = (key) => sections.lines.filter((l) => l.section === key && !l.isHeading).map((l) => l.text);
  const has = (key) => sections.present.has(key);

  run('missing_email', () =>
    EMAIL.test(body)
      ? null
      : missing(
          'missing_email',
          'No email address was found.',
          'We could not find an email address in the text we could read.',
          'Add an email address you check regularly near the top of your CV.',
        ),
  );

  run('missing_phone', () =>
    hasPhoneNumber(body)
      ? null
      : missing(
          'missing_phone',
          'No phone number was found.',
          'We could not find a phone number in the text we could read.',
          'Add a mobile number (with +91 if you apply outside India) near the top of your CV.',
        ),
  );

  const educationFound = has('education') || EDUCATION_KEYWORDS.test(body);
  run('missing_education', () =>
    educationFound
      ? null
      : missing(
          'missing_education',
          'No education details were found.',
          'We could not find education details in the text we could read.',
          'Add an Education section with your college, degree and years.',
          'whole',
        ),
  );

  run('missing_degree', () => {
    if (!educationFound) return null;
    const scope = has('education') ? linesIn('education').join('\n') : body;
    return DEGREE_OR_BRANCH.test(scope)
      ? null
      : finding('missing_details', 'missing_degree', 'recommended', 'education', 'Your degree or branch was not found in your education details.', 'Name your degree and branch, for example "B.Tech, Computer Science".');
  });

  run('missing_education_years', () => {
    if (!has('education')) return null;
    const scope = linesIn('education').join('\n');
    return YEAR_OR_STATUS.test(scope)
      ? null
      : finding('missing_details', 'missing_education_years', 'recommended', 'education', 'Your education details have no years.', 'Add start and end years, or "Expected 2026" if you are still studying.');
  });

  run('missing_experience_any', () => {
    const anySection = ['experience', 'internships', 'projects', 'activities', 'certifications'].some(has);
    return anySection || EXPERIENCE_KEYWORDS.test(body)
      ? null
      : finding('missing_details', 'missing_experience_any', 'recommended', 'whole', 'No projects, internships, training or other experience were found.', 'Add academic projects, internships, training, hackathons or volunteering. Work experience is not required.');
  });

  run('missing_skills', () =>
    has('skills') || /\bskills?\b/i.test(body)
      ? null
      : finding('missing_details', 'missing_skills', 'recommended', 'whole', 'No skills section was found.', 'Add a short Skills section with the tools and subjects you know.'),
  );

  run('length_pages', () => {
    const limit = isAlumni ? 3 : 2;
    const pages = Number(extraction.pagesTotal);
    if (extraction.kind !== 'pdf' || !Number.isFinite(pages) || pages <= limit) return null;
    return finding(
      'best_practices',
      'length_pages',
      'recommended',
      'whole',
      `Your CV is ${pages} pages long.`,
      isAlumni ? 'Most employers expect up to 3 pages. Keep the most relevant work.' : 'For students and fresh graduates, 1 to 2 pages is usual. Keep the most relevant items.',
    );
  });

  run('mixed_date_formats', () => {
    const seen = [];
    for (const [label, re] of DATE_STYLES) {
      const m = re.exec(body);
      if (m) seen.push({ label, example: m[0] });
    }
    // "Mon YYYY" and "Month YYYY" count as one written style.
    const written = seen.filter((s) => s.label === 'Month YYYY' || s.label === 'Mon YYYY');
    const styles = seen.length - (written.length > 1 ? 1 : 0);
    if (styles < 3) return null;
    const examples = seen.slice(0, 4).map((s) => `"${s.example}"`).join(', ');
    return finding('best_practices', 'mixed_date_formats', 'optional', 'whole', `Dates are written in several styles, for example ${examples}.`, 'Use one style for all dates, for example "Jan 2024 – May 2024".');
  });

  run('repeated_line', () => {
    const counts = new Map();
    for (const l of sections.lines) {
      if (l.isHeading) continue;
      const key = l.text.trim().toLowerCase();
      if (key.length < 25) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const repeated = [...counts.entries()].find(([, n]) => n >= 2);
    if (!repeated) return null;
    const original = sections.lines.find((l) => l.text.trim().toLowerCase() === repeated[0]);
    return finding('best_practices', 'repeated_line', 'optional', original?.section || 'whole', 'The same line appears more than once.', 'Remove the repeated line unless it is needed in both places.', original.text.trim().slice(0, 160));
  });

  run('no_headings', () =>
    sections.headings.length
      ? null
      : finding('best_practices', 'no_headings', 'recommended', 'whole', 'We could not identify section headings in the text we could read.', 'Use clear headings such as Education, Projects, Internships and Skills.'),
  );

  return { findings, ran, skipped, partial, sections };
}
