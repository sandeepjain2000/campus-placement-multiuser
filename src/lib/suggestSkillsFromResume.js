/**
 * Rule-based skill suggestions (PH-SEC-02). Pure, deterministic, runs on PlacementHub's servers; no AI, no I/O.
 *
 * Every suggestion is a skill whose name or alias appears in the text as a whole term:
 *  - term boundaries are letters/digits on either side (so "Java" does not match "JavaScript", "Git" does not
 *    match "digital", "Rust" does not match "trust");
 *  - terms that are also ordinary English words (React, Swift, Rust, Spring, Flask, Excel, Tally, Word, Access…)
 *    match only with their capitalised product spelling (`cs: true`);
 *  - one- and two-letter languages ("C", "R", "Go") are not matched on their own; their unambiguous forms are
 *    ("C programming", "Embedded C", "R programming", "Golang"). The AI step can still suggest them with evidence.
 * Coverage: common technical, core engineering, commerce/finance and management/business skills. This is the
 * precise, keyword-only fallback; broad coverage (new, specialised and industry-specific skills) comes from the AI
 * step (`skillSuggest/aiSuggest.js`). Extend this list only when a specific gap justifies it.
 *
 * The same list also gives one name per skill (`skillKey`, `canonicalSkillName`), used to recognise duplicates across
 * keyword suggestions, AI suggestions and the student's existing skills ("MS Excel", "Excel" and "Microsoft Excel"
 * are one skill). Stored skill names are never changed.
 *
 * The list below is the BUILT-IN dictionary. SuperAdmins can replace it with an edited copy (SuperAdmin → Settings →
 * Skill dictionary, `skillDictionary/`); that copy is compiled by `compileSkillDictionary` with exactly the same rules.
 * Every function here takes an optional compiled dictionary and defaults to the built-in one.
 */

/** [display name, ...aliases]; `{ cs: true }` as the last element = case-sensitive match. */
const VOCAB = [
  // Programming languages
  ['Python'], ['Java', { cs: true }], ['JavaScript', 'Java Script'], ['TypeScript'], ['C++', 'CPP'], ['C#', 'C Sharp'],
  ['C', 'C programming', 'C language'], ['Embedded C'], ['R', 'R programming', 'R language', 'RStudio'], ['Go', 'Golang'],
  ['Rust', { cs: true }], ['Kotlin'], ['Swift', { cs: true }], ['Dart'], ['PHP'], ['Ruby'], ['Scala'], ['MATLAB'], ['Perl'],
  ['Bash', 'Shell scripting'], ['PowerShell'], ['VBA', 'Excel VBA'],
  // Web, mobile and frameworks
  ['HTML', 'HTML5'], ['CSS', 'CSS3'], ['Sass', 'SCSS'], ['Tailwind CSS', 'Tailwind', 'TailwindCSS'], ['Bootstrap', { cs: true }],
  ['jQuery'], ['React', 'React.js', 'ReactJS', { cs: true }], ['React Native'], ['Next.js', 'NextJS'], ['Vue.js', 'Vue', 'VueJS'],
  ['Angular', 'AngularJS'], ['Svelte'], ['Redux'], ['Node.js', 'NodeJS', 'Node js'], ['Express.js', 'ExpressJS', 'Express js'],
  ['NestJS'], ['Django'], ['Flask', { cs: true }], ['FastAPI'], ['Spring Boot', 'SpringBoot'], ['Spring', { cs: true }],
  ['Hibernate'], ['Laravel'], ['Ruby on Rails'], ['.NET', 'ASP.NET', 'dotnet'], ['Flutter'], ['Android', 'Android Studio'],
  ['iOS'], ['REST API', 'REST APIs', 'RESTful', 'RESTful APIs'], ['GraphQL'], ['WordPress'], ['Shopify'],
  // Data, AI and analytics
  ['SQL'], ['MySQL'], ['PostgreSQL', 'Postgres'], ['SQLite'], ['MongoDB'], ['Redis'], ['Oracle Database', 'Oracle DB'], ['PL/SQL'],
  ['Firebase'], ['Machine Learning'], ['Deep Learning'], ['Natural Language Processing', 'NLP'], ['Computer Vision'],
  ['Generative AI', 'GenAI'], ['Large Language Models', 'LLMs', 'LLM'], ['Data Analysis', 'Data Analytics'], ['Data Science'],
  ['Data Visualization', 'Data Visualisation'], ['Statistics', 'Statistical Analysis'], ['Pandas'], ['NumPy'],
  ['scikit-learn', 'sklearn'], ['TensorFlow'], ['PyTorch'], ['Keras'], ['OpenCV'], ['Matplotlib'], ['Seaborn'],
  ['Power BI', 'PowerBI'], ['Tableau'], ['Looker Studio', 'Google Data Studio'], ['Apache Spark'], ['PySpark'], ['Hadoop'],
  ['ETL'], ['Big Data'], ['SPSS'], ['SAS', { cs: true }], ['Minitab'], ['Jupyter', 'Jupyter Notebook'],
  // Cloud, DevOps and tools
  ['AWS', 'Amazon Web Services'], ['Microsoft Azure', 'Azure'], ['Google Cloud', 'GCP', 'Google Cloud Platform'],
  ['Docker'], ['Kubernetes', 'K8s'], ['Terraform'], ['Ansible'], ['Jenkins'], ['CI/CD'], ['DevOps'], ['Linux'], ['Ubuntu'],
  ['Git'], ['GitHub'], ['GitLab'], ['Jira'], ['Confluence'], ['Postman'], ['Selenium'], ['Cypress'], ['Jest'],
  ['Manual Testing'], ['Automation Testing', 'Test Automation'], ['Unit Testing'], ['Microservices'],
  ['Data Structures', 'Data Structures and Algorithms', 'DSA'], ['Algorithms'], ['Object-Oriented Programming', 'OOP', 'OOPS'],
  ['DBMS'], ['Operating Systems'], ['Computer Networks', 'Networking'], ['Cyber Security', 'Cybersecurity', 'Information Security'],
  ['Ethical Hacking'], ['Blockchain'], ['Internet of Things', 'IoT'], ['Cloud Computing'],
  // Design
  ['Figma'], ['Adobe XD'], ['Adobe Photoshop', 'Photoshop'], ['Adobe Illustrator', 'Illustrator'], ['Canva'],
  ['UI/UX Design', 'UI/UX'], ['UX Design', 'User Experience Design'], ['UI Design', 'User Interface Design'], ['Wireframing'], ['Prototyping'], ['Video Editing'],
  ['Adobe Premiere Pro', 'Premiere Pro'], ['Graphic Design'],
  // Core engineering
  ['AutoCAD'], ['SolidWorks'], ['CATIA'], ['ANSYS'], ['Creo', 'PTC Creo'], ['Fusion 360'], ['Revit'], ['STAAD Pro', 'STAAD.Pro', 'STAAD'],
  ['ETABS'], ['Primavera', 'Primavera P6'], ['Quantity Surveying'], ['Surveying'], ['Estimation and Costing', 'Estimation & Costing'],
  ['Site Supervision', 'Site Execution'], ['Structural Analysis'], ['CNC Programming', 'CNC'], ['GD&T'],
  ['Finite Element Analysis', 'FEA'], ['CFD', 'Computational Fluid Dynamics'], ['3D Printing', 'Additive Manufacturing'],
  ['Six Sigma'], ['Lean Six Sigma'], ['Lean Manufacturing'], ['Quality Control'], ['PLC', 'PLC Programming'], ['SCADA'],
  ['Arduino'], ['Raspberry Pi'], ['Embedded Systems'], ['VLSI'], ['Verilog'], ['VHDL'], ['FPGA'], ['PCB Design'],
  ['Simulink'], ['LabVIEW'], ['Multisim'], ['Proteus'], ['Power Systems'], ['Control Systems'], ['Signal Processing', 'DSP'],
  ['Robotics'], ['HVAC'], ['Electrical Design'],
  // Commerce, finance and accounting
  ['Tally', 'Tally ERP', 'Tally ERP 9', 'Tally Prime', 'TallyPrime', { cs: true }], ['GST', 'GST Filing', 'GST Returns'],
  ['Income Tax'], ['Taxation'], ['Direct Tax'], ['Indirect Tax'], ['TDS'], ['Accounting'], ['Financial Accounting'],
  ['Cost Accounting'], ['Management Accounting'], ['Bookkeeping', 'Book Keeping'], ['Auditing', 'Audit'], ['Internal Audit'],
  ['Statutory Audit'],
  ['Accounts Payable'], ['Accounts Receivable'], ['Bank Reconciliation'], ['Payroll'], ['Financial Analysis'],
  ['Financial Modelling', 'Financial Modeling'], ['Financial Reporting'], ['Budgeting'], ['Forecasting'], ['Valuation'],
  ['Equity Research'], ['Investment Banking'], ['Portfolio Management'], ['Risk Management'], ['Credit Analysis'],
  ['Banking'], ['Insurance'], ['Ind AS'], ['IFRS'], ['MIS Reporting', 'MIS Reports'], ['SAP', { cs: true }], ['SAP FICO', 'SAP FI/CO'],
  ['SAP MM'], ['SAP SD'], ['Oracle Financials'], ['Zoho Books'], ['QuickBooks'], ['ERP'],
  // Office and productivity
  ['Microsoft Excel', 'MS Excel', 'Excel', { cs: true }], ['Advanced Excel'], ['Pivot Tables', 'Pivot Table'], ['VLOOKUP'], ['XLOOKUP'],
  ['Microsoft Word', 'MS Word', { cs: true }], ['Microsoft PowerPoint', 'MS PowerPoint', 'PowerPoint'], ['Microsoft Office', 'MS Office'],
  ['Google Sheets'], ['Google Workspace'], ['Microsoft Access', 'MS Access', { cs: true }],
  // Management, business, marketing and HR
  ['Marketing'], ['Digital Marketing'], ['Social Media Marketing', 'SMM'], ['Search Engine Optimization', 'SEO', 'Search Engine Optimisation'],
  ['Search Engine Marketing', 'SEM'], ['Google Ads', 'Google AdWords'], ['Google Analytics'], ['Meta Ads', 'Facebook Ads'],
  ['Content Writing'], ['Copywriting'], ['Email Marketing'], ['Brand Management', 'Branding'], ['Market Research'],
  ['Marketing Strategy'], ['Product Marketing'], ['Sales Management'], ['B2B Sales'], ['Field Sales'], ['Inside Sales'],
  ['Business Development'], ['Lead Generation'], ['Customer Relationship Management', 'CRM'], ['Salesforce'], ['HubSpot'],
  ['Retail Management'], ['Customer Service', 'Customer Support'], ['Business Analysis'], ['Business Strategy'],
  ['Strategic Planning'], ['Project Management'], ['Agile', { cs: true }], ['Scrum'], ['Kanban'], ['Product Management'],
  ['Operations Management'], ['Supply Chain Management', 'Supply Chain', 'SCM'], ['Logistics'], ['Inventory Management'],
  ['Procurement'], ['Vendor Management'], ['Human Resource Management', 'HR Management', 'HRM'], ['Recruitment', 'Talent Acquisition'],
  ['Employee Engagement'], ['Training and Development', 'Learning and Development', 'L&D'], ['Performance Management'],
  ['Event Management'], ['Public Relations'], ['Entrepreneurship'], ['Consulting'], ['Business Communication'],
  // Soft skills (only when named)
  ['Communication', 'Communication Skills'], ['Leadership'], ['Teamwork', 'Team Work'], ['Problem Solving', 'Problem-Solving'],
  ['Critical Thinking'], ['Time Management'], ['Public Speaking'], ['Negotiation'], ['Presentation Skills'],
  ['Decision Making'], ['Analytical Skills'], ['Attention to Detail'], ['Adaptability'], ['Conflict Resolution'],
];

const BOUNDARY_BEFORE = '(?<![\\p{L}\\p{N}])';
const BOUNDARY_AFTER = '(?![\\p{L}\\p{N}])';

function escapeTerm(term) {
  return term
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '[\\s-]+');
}

/** One- and two-letter names are too ambiguous to match on their own. */
function matchableAlone(term) {
  return term.replace(/[^\p{L}\p{N}]/gu, '').length >= 3 || /[+#./&]/.test(term);
}

function compileEntry(entry) {
  const opts = typeof entry[entry.length - 1] === 'object' ? entry[entry.length - 1] : {};
  const names = entry.filter((x) => typeof x === 'string');
  const display = names[0];
  const terms = names.filter(matchableAlone);
  if (!terms.length) return null;
  const pattern = `${BOUNDARY_BEFORE}(?:${terms.map(escapeTerm).join('|')})${BOUNDARY_AFTER}`;
  return { display, re: new RegExp(pattern, opts.cs ? 'gu' : 'giu') };
}

/** True when a name is long or distinctive enough to be matched on its own (see `matchableAlone`). */
export function isMatchableSkillName(name) {
  return matchableAlone(String(name ?? ''));
}

// ---- One name per skill ----

/**
 * Comparable form of a skill name: lower case, Unicode-normalised, spaces/hyphens/underscores unified, "&" as "and",
 * trailing punctuation removed. Keeps "+", "#", "." and "/" inside names (C++, C#, .NET, Node.js, CI/CD).
 */
export function normaliseSkillName(name) {
  return String(name ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/[\s_-]+/g, ' ')
    .replace(/^[\s,;:]+|[\s,;:.]+$/g, '')
    .trim();
}

// ---- The dictionary as data (Skill Dictionary Management) ----
// The list above is the built-in dictionary. A SuperAdmin-edited copy (stored in platform settings) is compiled by
// the same function, so both use exactly the same matching rules; only the entries differ.

/** `[name, ...aliases, { cs }]` → `{ name, aliases, matchCase }` (the stored shape). */
function toEntry(raw) {
  const names = raw.filter((x) => typeof x === 'string');
  const opts = typeof raw[raw.length - 1] === 'object' ? raw[raw.length - 1] : {};
  return Object.freeze({ name: names[0], aliases: Object.freeze(names.slice(1)), matchCase: Boolean(opts.cs) });
}

/** `{ name, aliases, matchCase }` → `[name, ...aliases, { cs }]` (the shape `compileEntry` reads). */
function toVocabEntry(entry) {
  const list = [entry.name, ...(entry.aliases || [])];
  return entry.matchCase ? [...list, { cs: true }] : list;
}

/** The built-in dictionary in the stored shape: 305 entries, in their original order. */
export const BUILT_IN_SKILL_ENTRIES = Object.freeze(VOCAB.map(toEntry));

/**
 * Compile a dictionary. Entries must already be valid (unique names across entries); see `skillDictionary/rules.js`.
 * @param {ReadonlyArray<{ name: string, aliases?: string[], matchCase?: boolean }>} entries
 * @param {{ version?: number, source?: 'built-in' | 'stored' }} [meta]
 */
export function compileSkillDictionary(entries, { version = 0, source = 'built-in' } = {}) {
  const vocab = (entries || []).map(toVocabEntry);
  const compiled = vocab.map(compileEntry).filter(Boolean);
  /** Every name and alias → its display name. All entries, including "C", "R" and "Go". */
  const nameIndex = new Map();
  /** Display name → all its names (for evidence checks). */
  const aliasesByDisplay = new Map();
  for (const entry of vocab) {
    const names = entry.filter((x) => typeof x === 'string');
    const display = names[0];
    aliasesByDisplay.set(display, names);
    for (const n of names) {
      const key = normaliseSkillName(n);
      if (key && !nameIndex.has(key)) nameIndex.set(key, display);
    }
  }
  return Object.freeze({
    version,
    source,
    entryCount: vocab.length,
    nameCount: vocab.reduce((n, e) => n + e.filter((x) => typeof x === 'string').length, 0),
    compiled,
    nameIndex,
    aliasesByDisplay,
    names: Object.freeze(compiled.map((c) => c.display)),
  });
}

/** The built-in dictionary, compiled once. Default for every function below. */
export const BUILT_IN_SKILL_DICTIONARY = compileSkillDictionary(BUILT_IN_SKILL_ENTRIES);

/** True for a dictionary made by `compileSkillDictionary`. */
export function isCompiledSkillDictionary(d) {
  return Boolean(d) && d.nameIndex instanceof Map && d.aliasesByDisplay instanceof Map && Array.isArray(d.compiled);
}

/**
 * Anything that is not a compiled dictionary means the built-in one. Keeps existing call patterns working, e.g.
 * `names.map(skillKey)` (the array index arrives as the second argument) or an old options object.
 */
const asDict = (d) => (isCompiledSkillDictionary(d) ? d : BUILT_IN_SKILL_DICTIONARY);

/** Display names of the built-in keyword list (one per skill). */
export const CURATED_SKILL_NAMES = BUILT_IN_SKILL_DICTIONARY.names;

/** The dictionary's display name for any alias ("MS Excel" → "Microsoft Excel"), or null for an unknown skill. */
export function knownSkillName(name, dict = BUILT_IN_SKILL_DICTIONARY) {
  return asDict(dict).nameIndex.get(normaliseSkillName(name)) || null;
}

/** Display name for a new suggestion: the dictionary name when known, otherwise the name as given (trimmed). */
export function canonicalSkillName(name, dict = BUILT_IN_SKILL_DICTIONARY) {
  return knownSkillName(name, dict) || String(name ?? '').replace(/\s+/g, ' ').trim();
}

/** Duplicate-detection key: the same for every alias of one skill, and for spacing/case variants of unknown ones. */
export function skillKey(name, dict = BUILT_IN_SKILL_DICTIONARY) {
  const known = knownSkillName(name, dict);
  return known ? `skill:${normaliseSkillName(known)}` : `text:${normaliseSkillName(name)}`;
}

/** All names of a known skill (display name first), or an empty list. */
export function skillAliases(name, dict = BUILT_IN_SKILL_DICTIONARY) {
  const d = asDict(dict);
  const known = knownSkillName(name, d);
  return known ? d.aliasesByDisplay.get(known) || [known] : [];
}

// ---- Degree / qualification text ----
// An education entry names a course, not a skill: "B.Tech Electronics and Communication", "MBA (Marketing)",
// "Bachelor of Commerce, Accounting and Taxation", "Class XII, Commerce with Accountancy". Keyword matches inside
// an entry are ignored; the same words elsewhere in the CV still count. (The AI path judges these itself.)
//
// Abbreviated degrees and school qualifications, anywhere in the text. Case-sensitive, so ordinary words do not
// count. "MS" is left out on purpose: it is far more often "MS Excel".
const DEGREE_TOKEN_CS = new RegExp(
  `${BOUNDARY_BEFORE}(?:` +
    // Engineering, science, computing, commerce, management
    `B\\.?\\s?Tech|M\\.?\\s?Tech|B\\.?TECH|M\\.?TECH|B\\.E\\.?|M\\.E\\.|B\\.?\\s?Sc|M\\.?\\s?Sc|B\\.?SC|M\\.?SC|B\\.?\\s?Stat|M\\.?\\s?Stat|` +
    `B\\.?\\s?Com|M\\.?\\s?Com|B\\.?COM|M\\.?COM|BBA|MBA|BBM|BCA|MCA|PGDM|PGDBA|PGD|B\\.?\\s?Voc|` +
    // Arts, law, design, architecture, education, hospitality, fine arts
    `B\\.A\\.|M\\.A\\.|LL\\.?B|LL\\.M\\.?|B\\.?\\s?Des|M\\.?\\s?Des|B\\.?\\s?Arch|M\\.?\\s?Arch|B\\.?\\s?Ed|M\\.?\\s?Ed|BHM|BFA|MFA|` +
    // Health and pharmacy; doctorates
    `B\\.?\\s?Pharm|M\\.?\\s?Pharm|Pharm\\.?\\s?D|MBBS|BDS|MDS|BAMS|BHMS|BPT|MPT|B\\.?\\s?Sc\\.?\\s?Nursing|Ph\\.?\\s?D|PhD|` +
    // School qualifications
    // ("Intermediate" and a bare "10th" are left out: "Excel (Intermediate)", "ranked 10th" are not education.)
    `Class\\s+(?:X|XII|10|12)(?:th)?|(?:10|12)th\\s+(?:standard|std|class|grade|board)|SSC|HSC|SSLC|CBSE|ICSE|ISC|PUC)${BOUNDARY_AFTER}`,
  'gu',
);
// Short bare forms that are also ordinary words or common tech terms ("LLM" = language model, "BE", "MA", "MD",
// "BMS" = battery management system). They count only where an education entry starts: at the start of a line,
// after an optional bullet ("BA LLB, ...", "LLM, Taxation Law", "BE Mechanical, 2023").
const DEGREE_TOKEN_LINE_START = new RegExp(
  // ... followed by what a degree is followed by (a capitalised word, "in", a bracket, a number, punctuation or the
  // end of the line), not by an ordinary lower-case word ("BE part of the team").
  `^[\\t •·▪●*\\-]*(?:BA|MA|BE|MD|BMS|LLM)${BOUNDARY_AFTER}(?=[\\s,.:;|()\\-\\u2013]*(?:$|[A-Z(\\d]|in\\b))`,
  'gmu',
);
// Spelled-out degree phrases, any case ("Bachelor of", "Master's in", "Post Graduate Diploma in", "Higher Secondary").
const DEGREE_PHRASE_CI =
  /(?<![\p{L}\p{N}])(?:(?:bachelor|master)(?:['\u2019]?s)?\s+(?:of|in)|(?:integrated|dual)\s+degree|degree\s+in|(?:post[\s-]?graduate\s+|pg\s+)?diploma\s+in|doctor(?:ate)?\s+of|(?:higher|senior)\s+secondary)(?![\p{L}\p{N}])/giu;

// Where an education entry ends. Commas, pipes, dashes and brackets do NOT end it: inside an entry they separate
// the degree, specialisation, institution and year ("MBA, Marketing and Finance | XYZ School, 2025").
const DEGREE_ENTRY_END = new RegExp(
  [
    '[\\r\\n;•·▪●]', //                                       line break, clause break or bullet
    '\\.\\s', //                                              end of a sentence ("... Science. Built ...")
    '(?<!\\d)(?:19|20)\\d{2}(?!\\d)', //                      a year (period of study)
    '\\b(?:C?GPA|CPI|SGPA|CGPI|percentage|grade|marks|score)\\b|\\d(?:\\.\\d+)?\\s*%', // result of the course
    '\\b(?:skills|projects|experience|internships?|certifications?|achievements|tools|work\\s+history)\\b', // next section
    // Any other "Label:" (e.g. "Relevant coursework:") starts new content; specialisation labels stay in the entry.
    // The label stays on one line: "Taxation⏎Skills:" must not read as a label starting at "Taxation".
    '\\b(?!(?:speciali[sz]ation|major|minor|stream|branch|concentration|honou?rs|electives?|subjects?|discipline)\\b)[A-Za-z]+(?:[ \\t][A-Za-z]+)?[ \\t]*:',
  ].join('|'),
  'iu',
);
/** Cap so a CV extracted as one long line loses little. Entries rarely run longer before a year or line break. */
const DEGREE_ENTRY_MAX = 120;

/** Character ranges of education entries in the text; keyword matches inside them are ignored. */
function degreeSpans(hay) {
  const spans = [];
  for (const re of [DEGREE_TOKEN_CS, DEGREE_TOKEN_LINE_START, DEGREE_PHRASE_CI]) {
    for (const m of hay.matchAll(re)) {
      const start = m.index;
      // Punctuation straight after the token belongs to it: "B.Sc. Data Science", "MBA: HR", "B.Tech - ECE".
      const lead = /^[\s.,:\-\u2013\u2014|]*/u.exec(hay.slice(start + m[0].length))[0].length;
      const from = start + m[0].length + lead;
      const rest = hay.slice(from, from + DEGREE_ENTRY_MAX);
      const stop = rest.search(DEGREE_ENTRY_END);
      spans.push({ start, end: from + (stop === -1 ? rest.length : stop) });
    }
  }
  return spans;
}

/**
 * For the SuperAdmin "Test text" tool: which text each dictionary entry matched, and which entries matched only
 * inside education entries (ignored). Explanatory only; `suggestSkillsFromResumeText` gives the actual result.
 * @returns {Array<{ name: string, fragments: string[], ignoredInEducation: number }>}
 */
export function explainSkillMatches(text, dictionary = BUILT_IN_SKILL_DICTIONARY, { maxFragments = 3, fragmentLength = 60 } = {}) {
  const dict = asDict(dictionary);
  const hay = String(text || '');
  if (!hay.trim()) return [];
  const degrees = degreeSpans(hay);
  const inDegree = (start) => degrees.some((d) => start >= d.start && start < d.end);
  const out = [];
  for (const { display, re } of dict.compiled) {
    const fragments = [];
    let ignoredInEducation = 0;
    for (const m of hay.matchAll(re)) {
      if (inDegree(m.index)) ignoredInEducation += 1;
      else if (fragments.length < maxFragments && !fragments.includes(m[0])) fragments.push(m[0].slice(0, fragmentLength));
    }
    if (fragments.length || ignoredInEducation) out.push({ name: display, fragments, ignoredInEducation });
  }
  return out;
}

/**
 * Suggest skill tags from plain text.
 * @param {string} text
 * @param {string[]} [existing]   skills the student already has; any alias of them counts (never suggested again)
 * @param {number} [max]
 * @param {ReturnType<typeof compileSkillDictionary>} [dict]  defaults to the built-in dictionary
 * @returns {string[]} display names, in the order they first appear in the text
 */
export function suggestSkillsFromResumeText(text, existing = [], max = 12, dictionary = BUILT_IN_SKILL_DICTIONARY) {
  const dict = asDict(dictionary);
  const hay = String(text || '');
  if (!hay.trim()) return [];
  const have = new Set((existing || []).map((s) => skillKey(s, dict)));
  const degrees = degreeSpans(hay);
  const inDegree = (start) => degrees.some((d) => start >= d.start && start < d.end);

  // Every occurrence of every term, longest first, so "Digital Marketing" claims its text before "Marketing".
  const candidates = [];
  for (const { display, re } of dict.compiled) {
    if (have.has(skillKey(display, dict))) continue;
    for (const m of hay.matchAll(re)) {
      if (inDegree(m.index)) continue;
      candidates.push({ display, start: m.index, end: m.index + m[0].length });
    }
  }
  candidates.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);

  const taken = [];
  const firstAt = new Map();
  for (const c of candidates) {
    if (taken.some((t) => c.start < t.end && c.end > t.start)) continue;
    taken.push(c);
    const key = c.display.toLowerCase();
    if (!firstAt.has(key) || c.start < firstAt.get(key).at) firstAt.set(key, { display: c.display, at: c.start });
  }
  return [...firstAt.values()]
    .sort((a, b) => a.at - b.at)
    .slice(0, Math.max(0, max))
    .map((h) => h.display);
}
