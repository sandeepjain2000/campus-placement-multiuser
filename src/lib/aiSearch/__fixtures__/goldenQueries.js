/**
 * Golden queries for search measurement (Phase 3).
 *
 * Fields
 *  - cls: keyword | status | synonym | intent | constraint | irrelevant | none
 *  - route: what SHOULD happen on explicit submit. 'local' = the local interpreter fully accounts for
 *           the query, so DeepSeek is not needed. 'ai' = DeepSeek is needed (synonyms, phrasing).
 *  - expectLocal: what the LOCAL interpreter should extract (no model). Keys:
 *      noConstraints:true | workModes | driveModes | stipendMonthlyMin | stipendMonthlyMax |
 *      annualPayMin | annualPayMax | deadline | start | drive (preset strings) | eligibleOnly | notApplied (reasons)
 *  - intent: what a good model returns (raw JSON, validated before use). Offline stand-in for DeepSeek.
 *  - expected: ids that SHOULD be found. For keyword/intent/synonym classes the metric is "any expected
 *    id in the top 3". For constraint classes every expected id must be present.
 *  - excluded: ids that must NOT be returned (constraint classes).
 *
 * These are initial hand-written judgements, not production data.
 */

export const GOLDEN = [
  /* ------------------------------ internship ------------------------------ */
  { id: 'i01', page: 'internship', q: 'react developer', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['int-react-thin'] },
  { id: 'i02', page: 'internship', q: 'react', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['int-react-thin', 'int-react-rich'] },
  { id: 'i03', page: 'internship', q: 'web developer who knows react', cls: 'intent', route: 'ai', intent: { mustGroups: [['react', 'reactjs'], ['developer', 'engineer', 'frontend']] }, expected: ['int-react-thin', 'int-react-rich'] },
  { id: 'i04', page: 'internship', q: 'ml internships', cls: 'synonym', route: 'ai', intent: { mustGroups: [['ml', 'machine learning']] }, expected: ['int-ml'] },
  { id: 'i05', page: 'internship', q: 'backend java internship', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['int-java'] },
  { id: 'i06', page: 'internship', q: 'internships paying over 25k', cls: 'constraint', route: 'local', expectLocal: { stipendMonthlyMin: 25000 }, expected: ['int-ml', 'int-cloud'], excluded: ['int-data', 'int-react-thin', 'int-react-rich', 'int-java'] }, // "over" is strict: int-java tops out at exactly 25,000 (2026-12-15)
  { id: 'i07', page: 'internship', q: 'internships under 15k', cls: 'constraint', route: 'local', expectLocal: { stipendMonthlyMax: 15000 }, expected: ['int-data', 'int-qa', 'int-marketing'], excluded: ['int-cloud', 'int-ml'] },
  { id: 'i08', page: 'internship', q: 'internships closing this month', cls: 'constraint', route: 'local', expectLocal: { deadline: 'this_month' }, expected: ['int-java', 'int-cloud', 'int-react-rich'], excluded: ['int-data', 'int-ml', 'int-react-thin'] },
  { id: 'i09', page: 'internship', q: 'internships starting next month', cls: 'constraint', route: 'local', expectLocal: { start: 'next_month' }, expected: ['int-ml', 'int-cloud'], excluded: ['int-java'] },
  { id: 'i10', page: 'internship', q: 'remote internships', cls: 'constraint', route: 'local', expectLocal: { notApplied: ['not_supported_here'] }, expected: ['int-remote-support'], excluded: [] },
  { id: 'i11', page: 'internship', q: 'eligible opportunities', cls: 'constraint', route: 'local', expectLocal: { eligibleOnly: true }, expected: ['int-react-thin', 'int-java'], excluded: ['int-high-cgpa', 'int-applied'] },
  { id: 'i12', page: 'internship', q: 'machine learning internship', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['int-ml'] },
  { id: 'i13', page: 'internship', q: 'shortlisted', cls: 'status', route: 'local', expectLocal: { noConstraints: true }, expected: ['int-applied'] },
  { id: 'i14', page: 'internship', q: 'nimbus apps react', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['int-react-thin'] },
  { id: 'i15', page: 'internship', q: 'something creative with figma', cls: 'intent', route: 'ai', intent: { mustGroups: [['figma', 'design']] }, expected: ['int-design'] },
  { id: 'i16', page: 'internship', q: 'someone who can write blogs', cls: 'synonym', route: 'ai', intent: { mustGroups: [['content', 'writing', 'copywriting', 'blog']] }, expected: ['int-applied'] },
  { id: 'i17', page: 'internship', q: 'blockchain solidity developer', cls: 'irrelevant', route: 'local', expectLocal: { noConstraints: true }, intent: { mustGroups: [['blockchain', 'solidity'], ['developer']] }, expected: [] },
  { id: 'i18', page: 'internship', q: 'veterinary doctor', cls: 'none', route: 'local', expectLocal: { noConstraints: true }, expected: [] },

  /* --------------------------------- job ---------------------------------- */
  { id: 'j01', page: 'job', q: 'react developer', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['job-react-hybrid', 'job-react-thin'] },
  { id: 'j02', page: 'job', q: 'hybrid jobs', cls: 'constraint', route: 'local', expectLocal: { workModes: ['hybrid'] }, expected: ['job-react-hybrid', 'job-java-hybrid', 'job-devops'], excluded: ['job-react-remote', 'job-python-remote'] },
  { id: 'j03', page: 'job', q: 'remote react developer in bangalore', cls: 'intent', route: 'ai', intent: { mustGroups: [['react'], ['developer', 'engineer']], workModes: ['remote'], locations: ['bangalore'] }, expected: ['job-react-remote'] },
  { id: 'j04', page: 'job', q: 'jobs closing this month', cls: 'constraint', route: 'local', expectLocal: { deadline: 'this_month' }, expected: ['job-react-remote', 'job-java-hybrid', 'job-analyst-fresh', 'job-data-contract'], excluded: ['job-python-remote', 'job-react-hybrid'] },
  // Annual pay on alumni jobs: overlap rule, "over" is strict.
  { id: 'j05', page: 'job', q: 'jobs paying over 12 lpa', cls: 'constraint', route: 'local', expectLocal: { annualPayMin: 1200000 }, expected: ['job-react-remote', 'job-react-hybrid', 'job-java-hybrid', 'job-devops', 'job-hr'], excluded: ['job-analyst-fresh'] },
  { id: 'j06', page: 'job', q: 'senior java engineer', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['job-java-hybrid'] },
  { id: 'j07', page: 'job', q: 'python developer with 3 years experience', cls: 'intent', route: 'ai', intent: { mustGroups: [['python'], ['developer', 'engineer']], experienceYears: { min: 3, max: 3 } }, expected: ['job-python-remote'] },
  { id: 'j08', page: 'job', q: 'devops lead', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['job-devops'] },
  { id: 'j09', page: 'job', q: 'data engineer contract', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['job-data-contract'] },
  { id: 'j10', page: 'job', q: 'people operations role', cls: 'synonym', route: 'ai', intent: { mustGroups: [['hr', 'human resources', 'people']] }, expected: ['job-hr'] },
  { id: 'j11', page: 'job', q: 'eligible jobs', cls: 'constraint', route: 'local', expectLocal: { eligibleOnly: true }, expected: ['job-react-thin', 'job-java-hybrid'], excluded: ['job-applied', 'job-python-remote'] },
  { id: 'j12', page: 'job', q: 'quantum chemistry researcher', cls: 'none', route: 'local', expectLocal: { noConstraints: true }, expected: [] },

  /* -------------------------------- project -------------------------------- */
  { id: 'p01', page: 'project', q: 'chatbot', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['prj-chatbot'] },
  { id: 'p02', page: 'project', q: 'dashboard project', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['prj-dashboard-thin', 'prj-dashboard-rich'] },
  { id: 'p03', page: 'project', q: 'natural language project in python', cls: 'intent', route: 'ai', intent: { mustGroups: [['nlp', 'natural language', 'chatbot'], ['python']] }, expected: ['prj-chatbot'] },
  { id: 'p04', page: 'project', q: 'website redesign react', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['prj-react-site'] },
  { id: 'p05', page: 'project', q: 'projects i can apply to', cls: 'constraint', route: 'local', expectLocal: { eligibleOnly: true }, expected: ['prj-chatbot'], excluded: ['prj-applied'] },
  { id: 'p06', page: 'project', q: 'projects paying over 5k', cls: 'constraint', route: 'local', expectLocal: { notApplied: ['pay_unit_ambiguous'] }, expected: [], excluded: [] },
  { id: 'p07', page: 'project', q: 'visual analytics tool', cls: 'synonym', route: 'ai', intent: { mustGroups: [['dashboard', 'analytics', 'visualization']] }, expected: ['prj-dashboard-thin', 'prj-dashboard-rich'] },
  { id: 'p08', page: 'project', q: 'underwater basket weaving', cls: 'none', route: 'local', expectLocal: { noConstraints: true }, expected: [] },

  /* ------------------------------- hackathon ------------------------------- */
  { id: 'h01', page: 'hackathon', q: 'ai hackathon', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['hack-ai'] },
  { id: 'h02', page: 'hackathon', q: 'game jam', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['hack-game'] },
  { id: 'h03', page: 'hackathon', q: 'hackathons i am eligible for', cls: 'constraint', route: 'local', expectLocal: { eligibleOnly: true }, expected: ['hack-ai'], excluded: ['hack-applied', 'hack-security'] },
  { id: 'h04', page: 'hackathon', q: 'hackathon with prize over 20k', cls: 'constraint', route: 'local', expectLocal: { notApplied: ['pay_unit_ambiguous'] }, expected: [], excluded: [] },
  { id: 'h05', page: 'hackathon', q: 'iot challenge', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['hack-iot'] },
  { id: 'h06', page: 'hackathon', q: 'building tools for non-profits using machine learning', cls: 'intent', route: 'ai', intent: { mustGroups: [['ai', 'machine learning', 'ml'], ['non-profit', 'nonprofit']] }, expected: ['hack-ai'] },
  { id: 'h07', page: 'hackathon', q: 'cyber security contest', cls: 'synonym', route: 'ai', intent: { mustGroups: [['security', 'ctf', 'capture the flag']] }, expected: ['hack-security'] },
  { id: 'h08', page: 'hackathon', q: 'quantum computing', cls: 'none', route: 'local', expectLocal: { noConstraints: true }, expected: [] },

  /* -------------------------------- drives --------------------------------- */
  { id: 'd01', page: 'drives', q: 'acme', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['drv-acme-swe'] },
  { id: 'd02', page: 'drives', q: 'software engineer', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['drv-acme-swe'] },
  { id: 'd03', page: 'drives', q: 'virtual drives', cls: 'constraint', route: 'local', expectLocal: { driveModes: ['virtual'] }, expected: ['drv-beta-virtual', 'drv-gamma-analyst', 'drv-theta-contract'], excluded: ['drv-acme-swe', 'drv-delta-hybrid'] },
  { id: 'd04', page: 'drives', q: 'drives this week', cls: 'constraint', route: 'local', expectLocal: { drive: 'this_week' }, expected: ['drv-acme-swe'], excluded: ['drv-past', 'drv-beta-virtual'] },
  { id: 'd05', page: 'drives', q: 'drives paying over 8 lpa', cls: 'constraint', route: 'local', expectLocal: { annualPayMin: 800000 }, expected: ['drv-acme-swe', 'drv-delta-hybrid', 'drv-gamma-analyst'], excluded: ['drv-eps-offcampus', 'drv-zeta-intern', 'drv-nimbus-nopay'] },
  { id: 'd06', page: 'drives', q: 'on campus drives closing this month', cls: 'constraint', route: 'local', expectLocal: { driveModes: ['on_campus'], deadline: 'this_month' }, expected: ['drv-acme-swe'], excluded: ['drv-beta-virtual'] },
  { id: 'd07', page: 'drives', q: 'data analyst', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['drv-gamma-analyst'] },
  { id: 'd08', page: 'drives', q: 'react developer', cls: 'keyword', route: 'local', expectLocal: { noConstraints: true }, expected: ['drv-nimbus-nopay'] },
  { id: 'd09', page: 'drives', q: 'hybrid drives', cls: 'constraint', route: 'local', expectLocal: { driveModes: ['hybrid'] }, expected: ['drv-delta-hybrid'], excluded: ['drv-acme-swe', 'drv-beta-virtual'] },
  { id: 'd10', page: 'drives', q: 'eligible drives', cls: 'constraint', route: 'local', expectLocal: { eligibleOnly: true }, expected: ['drv-acme-swe'], excluded: ['drv-applied', 'drv-past'] },
  { id: 'd11', page: 'drives', q: 'mobile app roles', cls: 'synonym', route: 'ai', intent: { mustGroups: [['android', 'ios', 'mobile', 'flutter']] }, expected: ['drv-zeta-intern'] },
  { id: 'd12', page: 'drives', q: 'cloud roles', cls: 'synonym', route: 'ai', intent: { mustGroups: [['cloud', 'aws']] }, expected: ['drv-delta-hybrid'] },
  { id: 'd13', page: 'drives', q: 'gardening supervisor', cls: 'none', route: 'local', expectLocal: { noConstraints: true }, expected: [] },
];

/** Classes where "expected posting in the top 3" is the metric (D7 relevance bar). */
export const TOP3_CLASSES = new Set(['intent', 'synonym']);
/** Classes where nothing should be returned (no padding). */
export const EMPTY_CLASSES = new Set(['irrelevant', 'none']);
