/**
 * Starter job-title and location suggestions for Preferences.
 * Live listing values are merged at request time. No external dataset.
 */

export const STARTER_JOB_TITLES = Object.freeze([
  'Software Development Engineer',
  'Software Engineer',
  'Full Stack Developer',
  'Frontend Developer',
  'Backend Developer',
  'Data Analyst',
  'Data Scientist',
  'Machine Learning Engineer',
  'Systems Engineer',
  'QA Engineer',
  'DevOps Engineer',
  'Cloud Engineer',
  'Cybersecurity Analyst',
  'Business Analyst',
  'Product Analyst',
  'Product Manager',
  'Finance Analyst',
  'Accounts Executive',
  'Human Resources Executive',
  'Talent Acquisition Executive',
  'Marketing Executive',
  'Digital Marketing Executive',
  'Sales Executive',
  'Operations Executive',
  'Supply Chain Analyst',
  'Mechanical Design Engineer',
  'Electrical Engineer',
  'Civil Engineer',
  'Chemical Engineer',
  'Content Writer',
  'UI/UX Designer',
  'Customer Success Executive',
]);

export const STARTER_CITIES = Object.freeze([
  'Bengaluru',
  'Bangalore',
  'Hyderabad',
  'Pune',
  'Chennai',
  'Mumbai',
  'Delhi',
  'New Delhi',
  'Noida',
  'Gurugram',
  'Kolkata',
  'Ahmedabad',
  'Jaipur',
  'Kochi',
  'Mysuru',
  'Coimbatore',
  'Trichy',
  'Visakhapatnam',
  'Chandigarh',
  'Indore',
]);

export const STARTER_COUNTRIES = Object.freeze([
  'India',
  'United States',
  'United Kingdom',
  'Singapore',
  'Germany',
  'Canada',
  'Australia',
  'United Arab Emirates',
  'Netherlands',
  'Ireland',
]);

/** Search-only aliases. Saving keeps the text the user picked. */
export const LOCATION_SEARCH_ALIASES = Object.freeze({
  bangalore: ['bengaluru'],
  bengaluru: ['bangalore'],
  bombay: ['mumbai'],
  mumbai: ['bombay'],
  madras: ['chennai'],
  chennai: ['madras'],
  calcutta: ['kolkata'],
  kolkata: ['calcutta'],
  gurgaon: ['gurugram'],
  gurugram: ['gurgaon'],
});

export const LOCATION_SUGGESTION_BLOCKLIST = Object.freeze(['remote', 'virtual', 'online', 'wfh']);

export function starterLocationSuggestions() {
  return [...STARTER_CITIES, ...STARTER_COUNTRIES];
}
