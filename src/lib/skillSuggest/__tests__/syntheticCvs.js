/**
 * Synthetic CVs for Suggest Skills tests (technical, commerce, management). No real people or data.
 * Every CV carries planted identifiers so redaction can be checked. Not a test file itself.
 */

const IDS = {
  tech: {
    firstName: 'Aarav', lastName: 'Synthetic', emails: ['aarav.synthetic@example.com'], phone: '9876543210',
    rollNumber: '21CS1045', enrollmentNumber: '', dateOfBirth: null, collegeNames: ['Example Institute of Technology'],
  },
  commerce: {
    firstName: 'Priya', lastName: 'Fictional', emails: ['priya.fictional@example.com'], phone: '9123456780',
    rollNumber: 'BCOM22117', enrollmentNumber: '', dateOfBirth: null, collegeNames: ['Example College of Commerce'],
  },
  management: {
    firstName: 'Rohan', lastName: 'Placeholder', emails: ['rohan.placeholder@example.com'], phone: '9988776655',
    rollNumber: 'MBA23009', enrollmentNumber: '', dateOfBirth: null, collegeNames: ['Example School of Management'],
  },
};

const CVS = {
  tech: [
    'Aarav Synthetic',
    'aarav.synthetic@example.com | +91 98765 43210 | linkedin.com/in/aarav-synthetic',
    'Roll No: 21CS1045',
    'EDUCATION',
    'B.Tech, Computer Science, Example Institute of Technology, 2022 - 2026, CGPA 8.4',
    'PROJECTS',
    'Campus Events App - built a React Native app with Node.js and MongoDB backend.',
    'Price Predictor - trained a Machine Learning model in Python using Pandas and scikit-learn.',
    'INTERNSHIP',
    'Backend Intern - wrote REST APIs in Express.js and deployed them with Docker on AWS.',
    'SKILLS',
    'Java, JavaScript, SQL, Git, Data Structures',
    'I trust my team and reacted swiftly to digital algorithm changes.',
  ].join('\n'),
  commerce: [
    'Priya Fictional',
    'Email: priya.fictional@example.com  Phone: 91234 56780',
    'Address: 12 Example Lane, Kothrud, Pune 411038',
    'EDUCATION',
    'B.Com, Example College of Commerce, 2022 - 2025',
    'EXPERIENCE',
    'Accounts Intern at Example Traders - maintained ledgers in Tally Prime and filed GST returns every month.',
    'Prepared bank reconciliation statements and supported the statutory audit.',
    'Built pivot tables and VLOOKUP reports in Advanced Excel for monthly MIS reporting.',
    'SKILLS',
    'Tally, Bookkeeping, Income Tax, MS Office',
    'I tallied the results quickly and will excel in teamwork.',
  ].join('\n'),
  management: [
    'Rohan Placeholder',
    'rohan.placeholder@example.com | 99887 76655',
    'MBA (Marketing), Example School of Management, 2023 - 2025',
    'SUMMER INTERNSHIP',
    'Marketing Intern - ran Social Media Marketing and Google Ads campaigns for a retail brand.',
    'Conducted market research with 300 respondents and presented findings to the regional sales head.',
    'Coordinated a team of six volunteers to organise the annual college fest (event management).',
    'Used Salesforce CRM to track leads and supported business development.',
    'SKILLS',
    'Digital Marketing, Market Research, Leadership, Public Speaking, Microsoft PowerPoint',
  ].join('\n'),
};

/** Skills keyword matching must find (each is written in the CV). */
const EXPECTED_KEYWORDS = {
  tech: ['React Native', 'Node.js', 'MongoDB', 'Machine Learning', 'Python', 'Pandas', 'scikit-learn', 'REST API', 'Express.js', 'Docker', 'AWS', 'Java', 'JavaScript', 'SQL', 'Git', 'Data Structures'],
  // "Teamwork" is named in "will excel in teamwork" (the soft skill is written; "excel" the verb is not Excel).
  commerce: ['Tally', 'GST', 'Bank Reconciliation', 'Statutory Audit', 'Pivot Tables', 'VLOOKUP', 'Advanced Excel', 'MIS Reporting', 'Bookkeeping', 'Income Tax', 'Microsoft Office', 'Teamwork'],
  // "Marketing" is written as the MBA specialisation.
  management: ['Marketing', 'Social Media Marketing', 'Google Ads', 'Market Research', 'Event Management', 'Salesforce', 'Customer Relationship Management', 'Business Development', 'Digital Marketing', 'Leadership', 'Public Speaking', 'Microsoft PowerPoint'],
};

/** Words in the CVs that must NOT turn into skills (ordinary English words and substrings). */
const MUST_NOT = ['Rust', 'Swift', 'React', 'Go', 'Express', 'Agile'];

module.exports = { IDS, CVS, EXPECTED_KEYWORDS, MUST_NOT };
