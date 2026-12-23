/**
 * Synthetic texts for dictionary equivalence and change tests (Skill Dictionary Management). No real people.
 * The alias2 texts mirror the synthetic CVs on the QA student account (example.com addresses, made-up names).
 */
const { CVS } = require('@/lib/skillSuggest/__tests__/syntheticCvs');

const ALIAS2_CVS = {
  meera: `Meera Iyer
meera.iyer@example.com | 90000 00001 | Bengaluru (synthetic test CV, not a real person)
CAREER OBJECTIVE
Final-year Computer Science student looking for a software or data internship.
EDUCATION
B.Tech, Computer Science and Engineering, Westbridge Institute (Testing), 2022 - 2026, CGPA 8.4
Class XII, CBSE, 2022, 91%
PROJECTS
Campus Event App - built a React web app that lists college events with filters and reminders.
Library Seat Finder - a Flask and PostgreSQL app that shows free library seats in real time.
Sales Dashboard - cleaned a public sales dataset in Python (Pandas) and built a Power BI dashboard.
INTERNSHIPS
Web Development Intern, Example Labs Pvt Ltd, May 2025 - Jul 2025
Built two REST APIs in Node.js and Express and wrote unit tests for them.
SKILLS
Python, JavaScript, React, Node.js, SQL, PostgreSQL, Git, Figma, Excel, Power BI
ACHIEVEMENTS
Second place, college hackathon 2024. Volunteer, coding club workshops.`,
  s4: `Rahul Synthetic
rahul.synthetic@example.com | 90000 00002
SUMMARY
Data science student who enjoy working with large datasets and building models.
EDUCATION
M.Sc Data Science, Example University, Hyderabad, 2024 2026
B.Sc Statistics, Example Degree College, Hyderabad, 2021 2024
PROJECTS
Loan Default Prediction Trained an XGBoost model on a public dataset and acheived good recall on the test set.
Customer Segmentation Used k-means clustering in scikit-learn to group customers by purchase behaviour.
Sales Dashboard Created a Power BI dashboard that shows monthly sales by reigon.
SKILLS
Python, Pandas, NumPy, scikit-learn, SQL, Power BI
CERTIFICATIONS
Machine learning course, NPTEL, 2025, completed with an Elite certifcate.`,
  errors: `Ravi Kumar Synthetic
ravi.synthetic@example.com | Pune
OBJECTIVE
I am a hard working student who want to work in a good company.
EDUCATION
B.Tech, Computer Science, Westbridge Institute of Technology
PROJECTS
Campus Event App - Devloped a React web aplication that list college events.
Worked on various things for the project.
Library Seat Finder - Built a Flask app using PostgreSQL in Bengaluru, Jan 2024 - Mar 2024.
INTERNSHIPS
Web Intern, Example Labs Pvt Ltd, 06/2023 - 08/2023
I recieved good feedback and I improve the perfomance of two APIs last summer.
Worked on various things for the project.
ACHIEVEMENTS
Secured second place in a college hackathon and completed an NPTEL course in Data Structures.`,
};

/** Education entries and nearby skills across disciplines (from the degree-masking work). */
const EDUCATION_LINES = [
  'Bachelor of Commerce, Accounting and Taxation',
  'Bachelor of Commerce, Accounting and Taxation\nPrepared Taxation working papers.',
  'B.Com (Hons) | Accounting and Finance | Example University | 2023',
  'BBA in Finance and Marketing, Example Business School',
  'MBA - Marketing & Human Resource Management, 2023-2025, CGPA 7.9',
  'B.Tech, Electronics and Communication Engineering, Example Institute, 2022 - 2026',
  'B.E. Computer Science (Specialisation: Machine Learning), 2024',
  'M.Tech in Embedded Systems and IoT',
  'BCA, Cloud Computing',
  'LLM, Taxation Law',
  'Class XII, CBSE, Commerce with Accountancy and Economics, 2020, 92%',
  'B.Com, Example College, 2024. Skills: Tally, GST, Accounting',
  'MBA (Marketing), 2025 | Ran Google Ads campaigns and Market Research',
  'BBA in Finance; Relevant coursework: Financial Modelling, Excel',
  'Fine-tuned an open LLM with LoRA on Hugging Face and served it with FastAPI.',
  'Designed a BMS for EV batteries in Embedded C and MATLAB',
  'BE part of the team that shipped Docker and Kubernetes pipelines',
  'Excel (Intermediate), SQL, Tableau, Power BI',
  'I will be using Python and SQL. We reacted quickly; the swift team will excel in teamwork and trust.',
  'Problem-solving, Problem Solving, problem solving; C programming, Embedded C, R language, Golang, Go ahead.',
  'MS-Excel, ms excel, Microsoft Excel, EXCEL, excel; React.js, ReactJS, react; Node js, NodeJS',
];

/** Existing-skill lists used to check duplicate blocking (aliases, case and spacing variants, unknown skills). */
const EXISTING_SKILL_SETS = [
  [],
  ['Excel', 'ReactJS', 'SEO'],
  ['ms excel', 'node js', 'Data  Science', 'LangChain'],
  ['Python', 'python', 'PYTHON'],
  ['Tally ERP 9', 'GST Returns', 'Book Keeping'],
];

function corpusTexts() {
  const texts = [];
  for (const v of Object.values(CVS)) texts.push(Array.isArray(v) ? v.join('\n') : String(v));
  texts.push(...Object.values(ALIAS2_CVS), ...EDUCATION_LINES);
  return texts;
}

module.exports = { ALIAS2_CVS, EDUCATION_LINES, EXISTING_SKILL_SETS, corpusTexts };
