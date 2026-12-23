/**
 * Realistic, DETERMINISTIC fixtures for search relevance work (Phase 3). Shapes match what the
 * browse APIs return after their mappers (`mapProgramOpportunityRow`, `mapStudentDriveListRow`).
 *
 * Each kind mixes:
 *  - hand-written ANCHOR postings that golden queries refer to by id (rich, thin with an empty
 *    description and `General` skills, near duplicates, description-only mentions, passed
 *    deadlines, null pay, already applied);
 *  - generated filler built from a fixed role table (no randomness), including thin variants.
 *
 * `_tags` is the human relevance label used only by tests. The scorer never reads it.
 */

export const FIXTURE_NOW = new Date(2026, 11, 16, 12, 0, 0, 0); // Wed 16 Dec 2026, noon

/** A local-time date `offset` days from FIXTURE_NOW. */
export const day = (offset, hour = 12) => new Date(2026, 11, 16 + offset, hour, 0, 0, 0);
const ymd = (offset) => {
  const d = day(offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const COMPANIES = [
  'Acme Labs', 'Beta Systems', 'Gamma Analytics', 'Delta Cloud', 'Epsilon Finance', 'Zeta Mobility',
  'Eta Retail', 'Theta Health', 'Iota Media', 'Kappa Logistics', 'Lambda AI', 'Mu Foods', 'Nu Telecom',
  'Xi Edutech', 'Omicron Energy', 'Pi Robotics', 'Rho Travel', 'Sigma Security', 'Tau Games', 'Upsilon Fashion',
];

/** Fixed role table used to build filler. `desc` is a realistic one-line responsibility. */
const ROLES = [
  { title: 'Java Developer', skills: ['Java', 'Spring Boot', 'SQL'], desc: 'Build and maintain REST services used by internal teams.', tags: ['backend', 'java'] },
  { title: 'Node.js Developer', skills: ['Node.js', 'MongoDB', 'REST'], desc: 'Develop APIs and background jobs for the order platform.', tags: ['backend', 'node'] },
  { title: 'Python Developer', skills: ['Python', 'Django', 'SQL'], desc: 'Write data pipelines and Django services.', tags: ['backend', 'python'] },
  { title: 'Data Analyst', skills: ['SQL', 'Excel', 'Tableau'], desc: 'Prepare weekly dashboards and ad hoc analysis for business teams.', tags: ['data', 'analytics'] },
  { title: 'Data Scientist', skills: ['Python', 'Pandas', 'Scikit-learn'], desc: 'Train and evaluate models on customer data.', tags: ['data', 'ml'] },
  { title: 'Business Analyst', skills: ['SQL', 'Excel', 'Power BI'], desc: 'Gather requirements and report on key metrics.', tags: ['business', 'analytics'] },
  { title: 'Android Developer', skills: ['Kotlin', 'Android', 'Firebase'], desc: 'Ship features in our Android app.', tags: ['mobile', 'android'] },
  { title: 'iOS Developer', skills: ['Swift', 'iOS', 'Xcode'], desc: 'Build native iOS screens.', tags: ['mobile', 'ios'] },
  { title: 'Flutter Developer', skills: ['Flutter', 'Dart'], desc: 'Cross-platform app development.', tags: ['mobile', 'flutter'] },
  { title: 'DevOps Engineer', skills: ['Docker', 'Kubernetes', 'Linux'], desc: 'Automate deployments and monitoring.', tags: ['devops', 'cloud'] },
  { title: 'Cloud Support Associate', skills: ['AWS', 'Linux'], desc: 'Help customers troubleshoot cloud workloads.', tags: ['cloud', 'support'] },
  { title: 'UI/UX Designer', skills: ['Figma', 'Prototyping'], desc: 'Design flows and prototypes for web products.', tags: ['design'] },
  { title: 'Graphic Designer', skills: ['Photoshop', 'Illustrator'], desc: 'Create marketing creatives and brand assets.', tags: ['design', 'graphic'] },
  { title: 'Digital Marketing Executive', skills: ['SEO', 'Google Ads'], desc: 'Run paid and organic campaigns.', tags: ['marketing'] },
  { title: 'Content Writer', skills: ['Copywriting', 'SEO'], desc: 'Write blogs and product pages.', tags: ['marketing', 'content'] },
  { title: 'Finance Analyst', skills: ['Excel', 'Accounting'], desc: 'Support month-end close and budgeting.', tags: ['finance'] },
  { title: 'HR Executive', skills: ['Recruitment', 'Communication'], desc: 'Coordinate hiring drives and onboarding.', tags: ['hr'] },
  { title: 'Sales Associate', skills: ['Communication', 'CRM'], desc: 'Qualify leads and support the sales team.', tags: ['sales'] },
  { title: 'QA Engineer', skills: ['Selenium', 'Test Automation'], desc: 'Write and run automated regression tests.', tags: ['qa', 'testing'] },
  { title: 'Embedded Systems Engineer', skills: ['C', 'Embedded C', 'RTOS'], desc: 'Firmware for IoT sensors.', tags: ['embedded', 'hardware'] },
  { title: 'Civil Site Engineer', skills: ['AutoCAD', 'Site Supervision'], desc: 'Assist with site planning and measurement.', tags: ['civil'] },
  { title: 'Mechanical Design Engineer', skills: ['SolidWorks', 'CAD'], desc: 'Create 3D models and drawings.', tags: ['mechanical'] },
  { title: 'Cyber Security Analyst', skills: ['Networking', 'SIEM'], desc: 'Monitor alerts and triage incidents.', tags: ['security'] },
  { title: 'Product Management Associate', skills: ['Roadmapping', 'Analytics'], desc: 'Support product discovery and delivery.', tags: ['product'] },
];

/** Description style by index: 60% rich, 20% short, 20% empty. Skills: ~30% `General`. */
function thinness(i) {
  const d = i % 5;
  return { descStyle: d < 3 ? 'rich' : d === 3 ? 'short' : 'empty', generalSkills: i % 10 >= 7 };
}

function buildDescription(role, style) {
  if (style === 'empty') return '';
  if (style === 'short') return `${role.title}.`;
  return `${role.desc} You will work with ${role.skills.slice(0, 2).join(' and ')} alongside a small team.`;
}

function fillerPrograms({ prefix, jobType, titleSuffix, count, stipendBase, deadlineOffsetBase, seniorities = null }) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const role = ROLES[i % ROLES.length];
    const { descStyle, generalSkills } = thinness(i);
    const item = {
      id: `${prefix}-f${String(i + 1).padStart(2, '0')}`,
      title: `${role.title}${titleSuffix ? ` ${titleSuffix}` : ''}`,
      description: buildDescription(role, descStyle),
      jobType,
      isAlumniJob: jobType === 'full_time' || jobType === 'contract',
      skillsRequired: generalSkills ? ['General'] : role.skills,
      companyName: COMPANIES[(i * 7 + 3) % COMPANIES.length],
      salaryMin: stipendBase ? stipendBase + (i % 5) * 2500 : null,
      salaryMax: stipendBase ? stipendBase + (i % 5) * 2500 + 2500 : null,
      applicationDeadline: deadlineOffsetBase != null ? day(deadlineOffsetBase + (i % 40)) : null,
      startDate: null,
      endDate: null,
      minCgpa: null,
      hasApplied: false,
      applicationStatus: null,
      status: 'published',
      _tags: role.tags,
    };
    if (seniorities) {
      item.seniorityLevel = seniorities[i % seniorities.length];
      item.workMode = ['onsite', 'hybrid', 'remote'][i % 3];
      item.locations = [['Bangalore', 'Pune', 'Hyderabad', 'Chennai', 'Mumbai'][i % 5]];
      item.minExperienceYears = (i % 4) * 2;
      item.maxExperienceYears = (i % 4) * 2 + 3;
    }
    out.push(item);
  }
  return out;
}

const prog = (over) => ({
  id: 'x', title: '', description: '', jobType: 'internship', isAlumniJob: false, skillsRequired: ['General'],
  companyName: 'Co', salaryMin: null, salaryMax: null, applicationDeadline: null, startDate: null, endDate: null,
  minCgpa: null, hasApplied: false, applicationStatus: null, status: 'published', _tags: [], ...over,
});

/* ------------------------------- Internships ------------------------------- */
export const INTERNSHIPS = [
  // Thin posting: empty description, General skills. Must be found by "react developer".
  prog({ id: 'int-react-thin', title: 'React Developer Intern', companyName: 'Nimbus Apps', description: '', skillsRequired: ['General'], salaryMin: 15000, salaryMax: 15000, applicationDeadline: day(20), _tags: ['web', 'react', 'frontend'] }),
  prog({ id: 'int-react-rich', title: 'Frontend Engineer Intern', companyName: 'Orbit Web', description: 'Work with React and TypeScript on our design system and customer dashboards.', skillsRequired: ['React', 'TypeScript', 'CSS'], salaryMin: 18000, salaryMax: 22000, applicationDeadline: day(9), _tags: ['web', 'react', 'frontend'] }),
  // Mentions react only in the description.
  prog({ id: 'int-react-desc', title: 'Software Intern', companyName: 'Quill Systems', description: 'You will build a few screens in React under mentor guidance.', skillsRequired: ['General'], salaryMin: 10000, salaryMax: 10000, _tags: ['web', 'react'] }),
  // Near duplicate: matches "react" but is a mobile role.
  prog({ id: 'int-react-native', title: 'React Native Developer Intern', companyName: 'Zeta Mobility', description: 'Cross-platform mobile app work.', skillsRequired: ['React Native', 'Kotlin'], salaryMin: 15000, salaryMax: 18000, _tags: ['mobile', 'react'] }),
  prog({ id: 'int-java', title: 'Backend Developer Intern', companyName: 'Beta Systems', description: 'Build internal APIs with Java and Spring Boot.', skillsRequired: ['Java', 'Spring Boot', 'SQL'], salaryMin: 20000, salaryMax: 25000, applicationDeadline: day(12), _tags: ['backend', 'java'] }),
  prog({ id: 'int-data', title: 'Data Analyst Intern', companyName: 'Gamma Analytics', description: 'Weekly dashboards and ad hoc analysis.', skillsRequired: ['SQL', 'Tableau'], salaryMin: 10000, salaryMax: 12000, applicationDeadline: day(-15), _tags: ['data', 'analytics'] }),
  prog({ id: 'int-ml', title: 'Machine Learning Intern', companyName: 'Lambda AI', description: 'Train and evaluate ML models on customer data.', skillsRequired: ['Python', 'TensorFlow'], salaryMin: 25000, salaryMax: 30000, applicationDeadline: day(25), startDate: ymd(30), endDate: ymd(120), _tags: ['data', 'ml'] }),
  prog({ id: 'int-design', title: 'UI/UX Design Intern', companyName: 'Delta Cloud', description: 'Prototype flows in Figma.', skillsRequired: ['Figma'], _tags: ['design'] }),
  prog({ id: 'int-marketing', title: 'Digital Marketing Intern', companyName: 'Iota Media', description: '', skillsRequired: ['SEO'], salaryMin: 8000, salaryMax: 8000, _tags: ['marketing'] }),
  prog({ id: 'int-cloud', title: 'Cloud Engineer Intern', companyName: 'Delta Cloud', description: 'Work on AWS infrastructure and containers.', skillsRequired: ['AWS', 'Docker'], salaryMin: 30000, salaryMax: 40000, applicationDeadline: day(10), startDate: ymd(45), endDate: ymd(135), _tags: ['cloud', 'devops'] }),
  prog({ id: 'int-qa', title: 'QA Automation Intern', companyName: 'Sigma Security', description: 'Write Selenium tests.', skillsRequired: ['Selenium'], salaryMin: 12000, salaryMax: 12000, _tags: ['qa'] }),
  prog({ id: 'int-applied', title: 'Content Writing Intern', companyName: 'Iota Media', description: 'Blog and product copy.', skillsRequired: ['Copywriting'], hasApplied: true, applicationStatus: 'shortlisted', _tags: ['marketing', 'content'] }),
  prog({ id: 'int-remote-support', title: 'Remote Customer Support Intern', companyName: 'Nu Telecom', description: 'Answer customer chats.', skillsRequired: ['Communication'], salaryMin: 9000, salaryMax: 9000, _tags: ['support'] }),
  prog({ id: 'int-high-cgpa', title: 'Quantitative Research Intern', companyName: 'Epsilon Finance', description: 'Back-test trading ideas in Python.', skillsRequired: ['Python', 'Statistics'], salaryMin: 35000, salaryMax: 35000, minCgpa: 9.5, _tags: ['finance', 'data'] }),
  ...fillerPrograms({ prefix: 'int', jobType: 'internship', titleSuffix: 'Intern', count: 26, stipendBase: 8000, deadlineOffsetBase: -5 }),
];

/* ------------------------------ Alumni jobs ------------------------------- */
const ALUMNI = (over) => prog({ jobType: 'full_time', isAlumniJob: true, minCgpa: null, ...over });
export const JOBS = [
  ALUMNI({ id: 'job-react-remote', title: 'Senior React Engineer', companyName: 'Orbit Web', description: 'Own our web client architecture.', skillsRequired: ['React', 'TypeScript'], salaryMin: 2400000, salaryMax: 3200000, workMode: 'remote', locations: ['Bangalore'], seniorityLevel: 'senior', minExperienceYears: 5, maxExperienceYears: 8, applicationDeadline: day(10), _tags: ['web', 'react', 'senior'] }),
  ALUMNI({ id: 'job-react-hybrid', title: 'React Developer', companyName: 'Acme Labs', description: 'Build product features with React.', skillsRequired: ['React', 'JavaScript'], salaryMin: 1200000, salaryMax: 1800000, workMode: 'hybrid', locations: ['Pune'], seniorityLevel: 'mid', minExperienceYears: 2, maxExperienceYears: 5, applicationDeadline: day(40), _tags: ['web', 'react'] }),
  // Thin alumni posting: no description, General skills, no mode/location data.
  ALUMNI({ id: 'job-react-thin', title: 'React Developer', companyName: 'Nimbus Apps', description: '', skillsRequired: ['General'], salaryMin: 1000000, salaryMax: 1400000, _tags: ['web', 'react'] }),
  ALUMNI({ id: 'job-java-hybrid', title: 'Java Backend Engineer', companyName: 'Beta Systems', description: 'Design services in Java and Spring.', skillsRequired: ['Java', 'Spring Boot'], salaryMin: 1500000, salaryMax: 2200000, workMode: 'hybrid', locations: ['Hyderabad'], seniorityLevel: 'mid', minExperienceYears: 3, maxExperienceYears: 6, applicationDeadline: day(8), _tags: ['backend', 'java'] }),
  ALUMNI({ id: 'job-python-remote', title: 'Python Developer', companyName: 'Lambda AI', description: 'APIs and data tooling.', skillsRequired: ['Python', 'FastAPI'], salaryMin: 1400000, salaryMax: 2000000, workMode: 'remote', locations: ['Chennai'], seniorityLevel: 'mid', minExperienceYears: 3, maxExperienceYears: 5, applicationDeadline: day(-3), _tags: ['backend', 'python'] }),
  ALUMNI({ id: 'job-data-contract', title: 'Data Engineer (Contract)', jobType: 'contract', companyName: 'Gamma Analytics', description: '6-month contract building ETL jobs.', skillsRequired: ['Python', 'Airflow', 'SQL'], salaryMin: 1800000, salaryMax: 2400000, workMode: 'onsite', locations: ['Mumbai'], seniorityLevel: 'senior', minExperienceYears: 5, maxExperienceYears: 9, applicationDeadline: day(14), _tags: ['data', 'engineering'] }),
  ALUMNI({ id: 'job-devops', title: 'DevOps Lead', companyName: 'Delta Cloud', description: 'Lead the platform team.', skillsRequired: ['Kubernetes', 'AWS', 'Terraform'], salaryMin: 3000000, salaryMax: 4200000, workMode: 'hybrid', locations: ['Bangalore'], seniorityLevel: 'lead', minExperienceYears: 8, maxExperienceYears: 12, _tags: ['devops', 'cloud', 'lead'] }),
  ALUMNI({ id: 'job-hr', title: 'HR Business Partner', companyName: 'Mu Foods', description: 'Partner with business heads on people plans.', skillsRequired: ['Recruitment', 'Employee Relations'], salaryMin: 1100000, salaryMax: 1600000, workMode: 'onsite', locations: ['Pune'], seniorityLevel: 'mid', minExperienceYears: 4, maxExperienceYears: 7, _tags: ['hr'] }),
  ALUMNI({ id: 'job-analyst-fresh', title: 'Business Analyst', companyName: 'Epsilon Finance', description: 'Entry-level analyst role.', skillsRequired: ['SQL', 'Excel'], salaryMin: 700000, salaryMax: 900000, workMode: 'onsite', locations: ['Mumbai'], seniorityLevel: 'associate', minExperienceYears: 0, maxExperienceYears: 2, applicationDeadline: day(5), _tags: ['business', 'analytics'] }),
  ALUMNI({ id: 'job-applied', title: 'Product Manager', companyName: 'Xi Edutech', description: 'Own the learner app roadmap.', skillsRequired: ['Roadmapping'], hasApplied: true, applicationStatus: 'applied', workMode: 'hybrid', locations: ['Bangalore'], seniorityLevel: 'senior', minExperienceYears: 6, maxExperienceYears: 9, _tags: ['product'] }),
  ...fillerPrograms({ prefix: 'job', jobType: 'full_time', titleSuffix: '', count: 24, stipendBase: 600000, deadlineOffsetBase: -2, seniorities: ['associate', 'mid', 'senior', 'lead', 'manager'] }).map((it, i) => (i % 6 === 5 ? { ...it, jobType: 'contract' } : it)),
];

/* --------------------------------- Projects --------------------------------- */
const PROJECT = (over) => prog({ jobType: 'short_project', ...over });
export const PROJECTS = [
  PROJECT({ id: 'prj-chatbot', title: 'Customer Support Chatbot', companyName: 'Lambda AI', description: 'Prototype a retrieval chatbot over help articles.', skillsRequired: ['Python', 'NLP'], applicationDeadline: day(11), _tags: ['ai', 'nlp'] }),
  PROJECT({ id: 'prj-dashboard-thin', title: 'Sales Dashboard Project', companyName: 'Eta Retail', description: '', skillsRequired: ['General'], _tags: ['data', 'dashboard'] }),
  PROJECT({ id: 'prj-dashboard-rich', title: 'Inventory Analytics Dashboard', companyName: 'Kappa Logistics', description: 'Build a Power BI dashboard on stock movement data.', skillsRequired: ['Power BI', 'SQL'], _tags: ['data', 'dashboard'] }),
  PROJECT({ id: 'prj-react-site', title: 'Event Website Redesign', companyName: 'Rho Travel', description: 'Rebuild an event microsite in React.', skillsRequired: ['React', 'CSS'], applicationDeadline: day(18), _tags: ['web', 'react'] }),
  PROJECT({ id: 'prj-iot', title: 'Smart Meter Prototype', companyName: 'Omicron Energy', description: 'Prototype a sensor and cloud pipeline.', skillsRequired: ['Embedded C', 'MQTT'], _tags: ['embedded', 'iot'] }),
  PROJECT({ id: 'prj-seo', title: 'SEO Audit Project', companyName: 'Iota Media', description: 'Audit a retail site and propose fixes.', skillsRequired: ['SEO'], salaryMin: 5000, salaryMax: 5000, _tags: ['marketing'] }),
  PROJECT({ id: 'prj-applied', title: 'Mobile App UX Review', companyName: 'Zeta Mobility', description: 'Heuristic review of a ride app.', skillsRequired: ['Figma'], hasApplied: true, applicationStatus: 'applied', _tags: ['design'] }),
  ...fillerPrograms({ prefix: 'prj', jobType: 'short_project', titleSuffix: 'Project', count: 20, stipendBase: null, deadlineOffsetBase: 1 }),
];

/* -------------------------------- Hackathons -------------------------------- */
const HACK = (over) => prog({ jobType: 'hackathon', ...over });
export const HACKATHONS = [
  HACK({ id: 'hack-ai', title: 'AI for Good Hackathon', companyName: 'Lambda AI', description: 'Build AI tools for non-profits in 24 hours.', skillsRequired: ['Python', 'Machine Learning'], salaryMin: 50000, salaryMax: 100000, applicationDeadline: day(7), _tags: ['ai', 'ml'] }),
  HACK({ id: 'hack-fintech', title: 'Fintech Innovation Sprint', companyName: 'Epsilon Finance', description: 'Design a payments product prototype.', skillsRequired: ['APIs', 'UX'], salaryMin: 25000, salaryMax: 25000, applicationDeadline: day(16), _tags: ['finance'] }),
  HACK({ id: 'hack-thin', title: 'Open Web Hackathon', companyName: 'Orbit Web', description: '', skillsRequired: ['General'], _tags: ['web'] }),
  HACK({ id: 'hack-security', title: 'Capture the Flag Weekend', companyName: 'Sigma Security', description: 'Solve security puzzles with your team.', skillsRequired: ['Networking', 'Cryptography'], applicationDeadline: day(-4), _tags: ['security'] }),
  HACK({ id: 'hack-iot', title: 'Smart City IoT Challenge', companyName: 'Omicron Energy', description: 'Sensors, dashboards and city data.', skillsRequired: ['IoT', 'MQTT'], salaryMin: 30000, salaryMax: 30000, _tags: ['iot', 'embedded'] }),
  HACK({ id: 'hack-game', title: 'Game Jam 48', companyName: 'Tau Games', description: 'Make a playable game in two days.', skillsRequired: ['Unity'], _tags: ['games'] }),
  HACK({ id: 'hack-applied', title: 'Healthcare Data Hack', companyName: 'Theta Health', description: 'Analyse anonymised hospital data.', skillsRequired: ['Python', 'SQL'], hasApplied: true, applicationStatus: 'applied', _tags: ['health', 'data'] }),
  ...fillerPrograms({ prefix: 'hack', jobType: 'hackathon', titleSuffix: 'Hackathon', count: 20, stipendBase: null, deadlineOffsetBase: 3 }),
];

/* ---------------------------------- Drives ---------------------------------- */
const DRIVE = (over) => ({
  id: 'x', company: 'Co', role: '', description: null, skillsRequired: ['General'], additionalInfo: null,
  type: 'on_campus', date: ymd(20), deadline: null, applied: false, applicationStatus: null, status: 'approved',
  jobType: 'full_time', salaryMin: null, salaryMax: null, minCgpa: null, _tags: [], ...over,
});
export const DRIVES = [
  DRIVE({ id: 'drv-acme-swe', company: 'Acme Labs', role: 'Software Engineer', description: 'Campus hiring for the platform team.', skillsRequired: ['Java', 'SQL'], type: 'on_campus', date: ymd(3), deadline: day(2), salaryMin: 1000000, salaryMax: 1400000, _tags: ['software', 'java'] }),
  DRIVE({ id: 'drv-beta-virtual', company: 'Beta Systems', role: 'Associate Engineer', description: 'Virtual assessment and interviews.', type: 'virtual', date: ymd(6), deadline: day(5), salaryMin: 600000, salaryMax: 900000, _tags: ['software'] }),
  DRIVE({ id: 'drv-gamma-analyst', company: 'Gamma Analytics', role: 'Data Analyst', description: '', skillsRequired: ['General'], type: 'virtual', date: ymd(25), salaryMin: 700000, salaryMax: 1000000, _tags: ['data', 'analytics'] }),
  DRIVE({ id: 'drv-delta-hybrid', company: 'Delta Cloud', role: 'Cloud Engineer', description: 'Hybrid format: online test then on-site round.', skillsRequired: ['AWS'], type: 'hybrid', date: ymd(12), deadline: day(10), salaryMin: 1200000, salaryMax: 1800000, _tags: ['cloud'] }),
  DRIVE({ id: 'drv-eps-offcampus', company: 'Epsilon Finance', role: 'Finance Trainee', type: 'off_campus', date: ymd(30), salaryMin: 500000, salaryMax: 700000, _tags: ['finance'] }),
  DRIVE({ id: 'drv-zeta-intern', company: 'Zeta Mobility', role: 'Android Developer Intern', jobType: 'internship', type: 'on_campus', date: ymd(9), salaryMin: 20000, salaryMax: 30000, _tags: ['mobile', 'android'] }),
  DRIVE({ id: 'drv-theta-contract', company: 'Theta Health', role: 'QA Analyst (Contract)', jobType: 'contract', type: 'virtual', date: ymd(18), deadline: day(15), salaryMin: 400000, salaryMax: 600000, _tags: ['qa'] }),
  DRIVE({ id: 'drv-iota-ppo', company: 'Iota Media', role: 'Marketing Associate (PPO)', jobType: 'ppo', type: 'on_campus', date: ymd(21), salaryMin: 450000, salaryMax: 600000, _tags: ['marketing'] }),
  DRIVE({ id: 'drv-nimbus-nopay', company: 'Nimbus Apps', role: 'React Developer', description: '', skillsRequired: ['General'], type: 'on_campus', date: ymd(15), _tags: ['web', 'react'] }),
  DRIVE({ id: 'drv-past', company: 'Kappa Logistics', role: 'Operations Trainee', type: 'on_campus', date: ymd(-10), deadline: day(-12), _tags: ['operations'] }),
  DRIVE({ id: 'drv-applied', company: 'Mu Foods', role: 'Supply Chain Analyst', type: 'on_campus', date: ymd(14), applied: true, applicationStatus: 'applied', salaryMin: 600000, salaryMax: 800000, _tags: ['operations'] }),
  ...Array.from({ length: 22 }, (_, i) => {
    const role = ROLES[(i * 3) % ROLES.length];
    const { descStyle, generalSkills } = thinness(i);
    return DRIVE({
      id: `drv-f${String(i + 1).padStart(2, '0')}`,
      company: COMPANIES[(i * 5 + 1) % COMPANIES.length],
      role: role.title,
      description: buildDescription(role, descStyle) || null,
      skillsRequired: generalSkills ? ['General'] : role.skills,
      type: ['on_campus', 'virtual', 'hybrid', 'off_campus'][i % 4],
      date: ymd(4 + (i % 50)),
      deadline: i % 3 === 0 ? day(3 + (i % 30)) : null,
      jobType: ['full_time', 'full_time', 'contract', 'ppo', 'internship'][i % 5],
      salaryMin: i % 4 === 3 ? null : 400000 + (i % 7) * 100000,
      salaryMax: i % 4 === 3 ? null : 500000 + (i % 7) * 150000,
      _tags: role.tags,
    });
  }),
];

export const PAGE_ITEMS = {
  internship: INTERNSHIPS,
  job: JOBS,
  project: PROJECTS,
  hackathon: HACKATHONS,
  drives: DRIVES,
};

/** A student who is eligible for some fixture rows and not others (see int-high-cgpa). */
export const FIXTURE_STUDENT = {
  cgpa: 8, backlogsActive: 0, branch: 'CSE', department: 'B.Tech', batchYear: 2027,
  hasResume: true, isPlacementLocked: false, hasVerifiedCv: true,
};
