/**
 * Skill Insights constants. Client-safe: no server imports.
 * Type lists mirror studentAlumni.js (that module imports next/server); a unit test keeps them equal.
 */

export const DRIVE_TYPE = 'drive';

export const AUDIENCE_TYPES = {
  campus: {
    available: ['drive', 'internship', 'short_project', 'hackathon'],
    defaults: ['drive', 'internship', 'short_project'],
  },
  alumni: {
    available: ['full_time', 'contract'],
    defaults: ['full_time', 'contract'],
  },
};

export const TYPE_LABELS = {
  drive: 'Placement drives',
  internship: 'Internships',
  short_project: 'Projects',
  hackathon: 'Hackathons',
  full_time: 'Full-time jobs',
  contract: 'Contract jobs',
};

export const COUNTED_DRIVE_STATUSES = ['approved', 'scheduled', 'in_progress', 'completed'];

export const PERIOD_DAYS = [90, 180, 365];
export const DEFAULT_PERIOD_DAYS = 365;

export const THRESHOLDS = {
  minPostings: 10,
  minEmployers: 2,
  limitedBelow: 30,
  minStudentsWithSkills: 10,
  priorityMinPostings: 5,
  priorityMinEmployers: 2,
  /** Demand must be at least 1/5 and coverage below 1/5 (20%). */
  priorityShareDivisor: 5,
  topSkills: 20,
  topPriorities: 5,
};

export const LIMITS = {
  maxOpportunities: 5000,
  maxStudents: 10000,
  maxUnknownSkillLength: 60,
  maxDepartmentLength: 150,
};

export const PLACEHOLDER_SKILLS = new Set(['general', 'na', 'n/a', 'none', 'nil', 'any']);

export const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

export const TEST_DATA_NOTE = 'Test environment sample data; not real employer or industry demand';
