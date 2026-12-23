/** @jest-environment node */
/** Rule-based matching and skill-name normalisation (PH-SEC-02), on synthetic CVs. */
const {
  CURATED_SKILL_NAMES,
  canonicalSkillName,
  knownSkillName,
  normaliseSkillName,
  skillAliases,
  skillKey,
  suggestSkillsFromResumeText,
} = require('@/lib/suggestSkillsFromResume');
const { CVS, EXPECTED_KEYWORDS, MUST_NOT } = require('./syntheticCvs');

const all = (text, existing = []) => suggestSkillsFromResumeText(text, existing, 100);

describe('accuracy on synthetic CVs', () => {
  test.each(Object.keys(CVS))('%s CV: finds every written skill and nothing false', (kind) => {
    const found = all(CVS[kind]);
    for (const skill of EXPECTED_KEYWORDS[kind]) expect(found).toContain(skill);
    for (const bad of MUST_NOT) expect(found).not.toContain(bad);
    expect(found.filter((s) => !EXPECTED_KEYWORDS[kind].includes(s))).toEqual([]);
  });

  test('default cap is 12 and order follows the text', () => {
    const found = suggestSkillsFromResumeText(CVS.tech, []);
    expect(found).toHaveLength(12);
    expect(found.slice(0, 3)).toEqual(['React Native', 'Node.js', 'MongoDB']);
  });
});

describe('no substring or ordinary-word matches', () => {
  test.each([
    ['Java inside JavaScript', 'Wrote JavaScript.', ['JavaScript']],
    ['Go inside algorithm/good', 'A good algorithm for go-to-market.', []],
    ['Git inside digital', 'Digital literacy.', []],
    ['Rust inside trust', 'Built trust with clients.', []],
    ['Swift inside swiftly', 'Responded swiftly.', []],
    ['Express inside expressed', 'Expressed ideas clearly.', []],
    ['react the verb', 'Able to react quickly to change.', []],
    ['excel the verb', 'I excel at maths.', []],
    ['tally the verb', 'We tallied the votes.', []],
    ['SQL inside MySQL counts once as MySQL', 'Stored data in MySQL.', ['MySQL']],
    ['ordinary words that were posting terms', 'General category. I express interest. Innovation week.', []],
  ])('%s', (_label, text, expected) => {
    expect(all(text)).toEqual(expected);
  });

  test('capitalised product names still match', () => {
    expect(all('Built apps in React and Swift; wrote Rust services; used Tally and Excel.')).toEqual(['React', 'Swift', 'Rust', 'Tally', 'Microsoft Excel']);
  });

  test('one- and two-letter languages need an unambiguous form', () => {
    expect(all('Grade C in maths. R&D team. Go ahead.')).toEqual([]);
    expect(all('Programs in Embedded C, C programming, R programming and Golang.')).toEqual(['Embedded C', 'C', 'R', 'Go']);
  });

  test('a longer skill claims its words', () => {
    expect(all('Digital Marketing intern.')).toEqual(['Digital Marketing']);
    expect(all('Digital Marketing intern; later led Marketing for the fest.')).toEqual(['Digital Marketing', 'Marketing']);
  });

  test('hyphen or space variants match', () => {
    expect(all('Problem-solving and Time Management.')).toEqual(['Problem Solving', 'Time Management']);
  });

  test('blank text gives nothing; posting-term option no longer exists', () => {
    expect(all('   ')).toEqual([]);
    expect(suggestSkillsFromResumeText('Configured Zoho CRM.', [], 12, { extraTerms: ['Zoho CRM'] })).toEqual(['Customer Relationship Management']);
  });
});

describe('one name per skill (duplicates across existing, keyword and AI names)', () => {
  test.each([
    ['MS Excel', 'Microsoft Excel'],
    ['excel', 'Microsoft Excel'],
    ['ReactJS', 'React'],
    ['react.js', 'React'],
    ['NodeJS', 'Node.js'],
    ['Search Engine Optimisation', 'Search Engine Optimization'],
    ['seo', 'Search Engine Optimization'],
    ['Golang', 'Go'],
    ['Tally ERP 9', 'Tally'],
    ['Problem-Solving', 'Problem Solving'],
    ['Training & Development', 'Training and Development'],
  ])('%s → %s', (name, display) => {
    expect(knownSkillName(name)).toBe(display);
    expect(canonicalSkillName(name)).toBe(display);
    expect(skillKey(name)).toBe(skillKey(display));
  });

  test('unknown skills keep their own name; spacing/case variants share a key', () => {
    expect(knownSkillName('LangChain')).toBeNull();
    expect(canonicalSkillName('  LangChain ')).toBe('LangChain');
    expect(skillKey('langchain')).toBe(skillKey('LangChain'));
    expect(skillKey('Vector-Databases')).toBe(skillKey('vector databases'));
    expect(skillKey('LangChain')).not.toBe(skillKey('Python'));
  });

  test.each([
    ['React', 'React Native'], ['Java', 'JavaScript'], ['C', 'C++'], ['C', 'C#'], ['C', 'Embedded C'],
    ['SAP', 'SAP FICO'], ['Spring', 'Spring Boot'], ['Marketing', 'Digital Marketing'],
    ['Auditing', 'Internal Audit'], ['Auditing', 'Statutory Audit'], ['Internal Audit', 'Statutory Audit'],
    ['Income Tax', 'Indirect Tax'], ['Income Tax', 'Taxation'], ['Direct Tax', 'Indirect Tax'],
    ['Sales Management', 'Field Sales'], ['Inside Sales', 'Field Sales'], ['B2B Sales', 'Sales Management'],
    ['Oracle Database', 'PL/SQL'], ['Ind AS', 'IFRS'], ['UI Design', 'UX Design'], ['UI/UX Design', 'UX Design'],
    ['Microsoft Excel', 'Advanced Excel'], ['VLOOKUP', 'XLOOKUP'], ['Apache Spark', 'PySpark'], ['Six Sigma', 'Lean Six Sigma'],
    ['Accounting', 'Financial Accounting'], ['Linux', 'Ubuntu'], ['Data Analysis', 'Data Science'],
    ['Machine Learning', 'Deep Learning'], ['Financial Analysis', 'Financial Modelling'],
  ])('distinct skills or specialisations stay separate: %s / %s', (a, b) => {
    expect(skillKey(a)).not.toBe(skillKey(b));
    expect(canonicalSkillName(b)).toBe(b);
  });

  test('a specialisation is suggested under its own name, not a broader one', () => {
    expect(all('Assisted with the statutory audit and internal audit; filed indirect tax returns; Advanced Excel.')).toEqual([
      'Statutory Audit',
      'Internal Audit',
      'Indirect Tax',
      'Advanced Excel',
    ]);
    // A student who has "Excel" can still be offered the specialisation "Advanced Excel".
    expect(all('Advanced Excel dashboards', ['Excel'])).toEqual(['Advanced Excel']);
  });

  test('an existing skill under any alias blocks the keyword suggestion (stored name untouched)', () => {
    const existing = ['Excel', 'ReactJS', 'SEO'];
    expect(all('Used Microsoft Excel, React and search engine optimization.', existing)).toEqual([]);
    expect(existing).toEqual(['Excel', 'ReactJS', 'SEO']);
  });

  test('normaliseSkillName keeps meaningful symbols', () => {
    expect(normaliseSkillName(' C++ ')).toBe('c++');
    expect(normaliseSkillName('C#')).toBe('c#');
    expect(normaliseSkillName('.NET')).toBe('.net');
    expect(normaliseSkillName('CI/CD.')).toBe('ci/cd');
    expect(skillAliases('Microsoft Excel')).toEqual(expect.arrayContaining(['MS Excel', 'Excel']));
    expect(skillAliases('LangChain')).toEqual([]);
  });

  test('the list covers technical, engineering, commerce and management skills', () => {
    for (const s of ['Python', 'AutoCAD', 'STAAD Pro', 'Tally', 'GST', 'Financial Modelling', 'Market Research', 'Supply Chain Management', 'Recruitment']) {
      expect(CURATED_SKILL_NAMES).toContain(s);
    }
  });
});

describe('degree and qualification names are not skills', () => {
  test.each([
    ['B.Tech Electronics and Communication, NIT Trichy, 2024', []],
    ['MBA (Marketing), 2025', []],
    ['B.Sc Data Science | Pune University', []],
    ['B.Sc. Data Science, 2023', []],
    ['MBA, Marketing and Finance, 2025', []],
    ['B.Tech - Electronics and Communication, NIT, 2024', []],
    ['MBA: Marketing | 2025', []],
    ['Bachelor of Science in Data Science', []],
    ['Diploma in Digital Marketing', []],
  ])('"%s" gives %j', (text, expected) => {
    expect(all(text)).toEqual(expected);
  });

  // Each of these gives skills if the specialisation words appear outside an education entry (checked below).
  const ENTRIES = [
    // Commerce and management: the specialisation follows a comma, pipe, dash or bracket
    'Bachelor of Commerce, Accounting and Taxation',
    'Bachelor of Commerce, Accounting and Taxation, Example College, 2024',
    'B.Com (Hons) | Accounting and Finance | Example University | 2023',
    'BBA in Finance and Marketing, Example Business School',
    'MBA - Marketing & Human Resource Management, 2023-2025, CGPA 7.9',
    'Master of Business Administration (Digital Marketing), 2025',
    'PG Diploma in Supply Chain Management',
    'Post Graduate Diploma in Digital Marketing',
    // Engineering, computing, science
    'B.Tech, Electronics and Communication Engineering, Example Institute, 2022 - 2026',
    'B.E. Computer Science (Specialisation: Machine Learning), 2024',
    'M.Tech in Embedded Systems and IoT',
    'BCA, Cloud Computing',
    "Master's in Data Science and Machine Learning, Example University",
    'Ph.D. in Machine Learning, Example University, 2026',
    // Design and law
    'B.Des in Communication Design, Example Institute of Design',
    'LLM, Taxation Law',
  ];
  test.each(ENTRIES)('education entry "%s" gives no keyword skills', (entry) => {
    expect(all(entry)).toEqual([]);
  });
  test('control: the same specialisation words outside an education entry are matched', () => {
    expect(all('Accounting and Taxation')).toEqual(['Accounting', 'Taxation']);
    expect(all('Marketing & Human Resource Management')).toEqual(['Marketing', 'Human Resource Management']);
    expect(all('Embedded Systems and IoT')).toEqual(['Embedded Systems', 'Internet of Things']);
    expect(all('Communication Design')).toEqual(['Communication']);
  });

  test.each([
    'Class XII, CBSE, Commerce with Accountancy and Economics, 2020, 92%',
    'Higher Secondary (Science): Physics, Chemistry, Mathematics, Computer Science',
    '12th Standard, State Board, Accountancy, Business Studies',
  ])('school entry "%s" gives no keyword skills', (entry) => {
    expect(all(entry)).toEqual([]);
  });

  test('the entry ends at a year, grade, sentence, line, clause, section or label; later skills count', () => {
    expect(all('B.Com, Example College, 2024. Skills: Tally, GST, Accounting')).toEqual(['Tally', 'GST', 'Accounting']);
    expect(all('Bachelor of Commerce, 2024\nPrepared GST returns in Tally; handled Accounting for 30 clients.')).toEqual(['GST', 'Tally', 'Accounting']);
    expect(all('MBA (Marketing), 2025 | Ran Google Ads campaigns and Market Research')).toEqual(['Google Ads', 'Market Research']);
    expect(all('B.Tech CSE, CGPA 8.1, built a Python and SQL dashboard')).toEqual(['Python', 'SQL']);
    expect(all('B.Sc Physics. Built a Python simulation of pendulums.')).toEqual(['Python']);
    expect(all('BBA in Finance; Relevant coursework: Financial Modelling, Excel')).toEqual(['Financial Modelling', 'Microsoft Excel']);
    expect(all('EDUCATION B.Tech Mechanical Engineering SKILLS SolidWorks, AutoCAD, ANSYS')).toEqual(['SolidWorks', 'AutoCAD', 'ANSYS']);
  });

  test('a label on the next line does not end the education entry early', () => {
    expect(all('Bachelor of Commerce, Accounting and Taxation\nSkills: Tally, GST')).toEqual(['Tally', 'GST']);
    expect(all('MBA, Marketing and Finance\nTools: Google Ads')).toEqual(['Google Ads']);
  });

  test('skills after the course name, or elsewhere in the CV, still count', () => {
    expect(all('B.Tech Electronics and Communication, NIT Trichy\nSkills: Python, Communication')).toEqual(['Python', 'Communication']);
    expect(all('Completed MBA in Marketing. Ran Market Research for a retail brand.')).toEqual(['Market Research']);
    expect(all('Bachelor of Commerce, Accounting and Taxation\nPrepared Taxation working papers.')).toEqual(['Taxation']);
  });

  test('short bare forms count only where an education entry starts', () => {
    // Education entries
    for (const entry of ['BA LLB (Hons.), Corporate Law, Example Law School, 2025', 'LLM, Taxation Law', 'MA in Economics', '• MBA (Finance), 2025']) {
      expect(all(entry)).toEqual([]);
    }
    expect(all('BE Mechanical, 2023\nSkills: AutoCAD')).toEqual(['AutoCAD']);
    // The same letters in ordinary text: skills after them still count
    expect(all('Fine-tuned an open LLM with LoRA on Hugging Face and served it with FastAPI.')).toContain('FastAPI');
    expect(all('Designed a BMS for EV batteries in Embedded C and MATLAB')).toEqual(['Embedded C', 'MATLAB']);
    expect(all('Wrote MD docs for the React and Node.js repo')).toEqual(['React', 'Node.js']);
    expect(all('BE part of the team that shipped Docker and Kubernetes pipelines')).toEqual(['Docker', 'Kubernetes']);
  });

  test('ordinary words, proficiency levels and "MS Excel" are not degree names', () => {
    expect(all('I will be using Python and SQL.')).toEqual(['Python', 'SQL']);
    expect(all('Helped ma with the shop accounts in Tally.')).toEqual(['Tally']);
    expect(all('Excel (Intermediate), SQL, Tableau, Power BI')).toEqual(['Microsoft Excel', 'SQL', 'Tableau', 'Power BI']);
    expect(all('Ranked 10th in a hackathon using Python and React')).toEqual(['Python', 'React']);
    expect(all('MS Excel, Tally, GST')).toEqual(['Microsoft Excel', 'Tally', 'GST']);
  });
});
