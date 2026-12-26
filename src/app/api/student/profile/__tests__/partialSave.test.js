/** @jest-environment node */
/**
 * PUT /api/student/profile: partial (per-section) saves. Each section sends only its fields; everything else keeps
 * its stored value, and only the sent fields are checked. Fixes the circular block where a never-set expected
 * salary (shown as 0) stopped the mobile number from saving. In-memory student; no real database.
 */
const mockSession = jest.fn();
jest.mock('next-auth/next', () => ({ getServerSession: (...a) => mockSession(...a) }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/platformErrorRoute', () => ({ withApiHandlers: (h) => h }));
jest.mock('@/lib/studentAlumniServer', () => ({ resolveAlumniStudentFlag: async () => false }));
jest.mock('@/lib/studentCollegeProfileVerification', () => ({ clearStudentCollegeProfileVerification: async () => ({ cleared: false }) }));
let mockTravelColumnReady = true;
let mockJobTypesColumnReady = true;
jest.mock('@/lib/migrationReady', () => ({
  hasColumn: async (_table, column) => {
    if (column === 'willing_to_travel') return mockTravelColumnReady;
    if (column === 'preferred_job_types') return mockJobTypesColumnReady;
    return true;
  },
}));

const STUDENT_ID = '00000000-0000-4000-8000-0000000000aa';
const USER_ID = '00000000-0000-4000-8000-0000000000bb';
let mockWorld;
function freshWorld() {
  return {
    sp: {
      id: STUDENT_ID,
      user_id: USER_ID,
      department: 'Computer Science',
      branch: 'CSE',
      batch_year: 2022,
      graduation_year: 2026,
      joining_academic_year: null,
      cgpa: 8.4,
      tenth_percentage: 91,
      twelfth_percentage: 88,
      diploma_percentage: null,
      backlogs_active: 0,
      backlogs_history: 0,
      gender: 'female',
      bio: 'Synthetic student bio.',
      linkedin_url: null,
      github_url: null,
      portfolio_url: null,
      expected_salary_min: null, // never set: the API shows 0
      expected_salary_max: null,
      preferred_locations: ['Pune'],
      preferred_job_titles: ['Software Engineer'],
      preferred_work_modes: ['hybrid'],
      preferred_job_types: ['internship'],
      willing_to_relocate: true,
      willing_to_travel: true,
      aux_profile: {
        phones: [{ label: 'Primary', value: '' }],
        emails: [{ label: 'Personal', value: 'student.synthetic@example.com' }],
        address: { line1: '1 Example Road', city: 'Pune', state: 'MH', pincode: '411001' },
        batchLabel: '2022-26',
      },
      resume_url: null,
      account_email: 'student@example.edu',
      communication_email: 'student@example.edu',
      user_phone: null,
      avatar_url: null,
    },
    skills: ['Python', 'SQL'],
    projects: [{ title: 'Seat Finder', description: 'Synthetic', tech_stack: ['Flask'], project_url: null, github_url: null, start_date: null, end_date: null }],
    writes: [],
  };
}

const mockQuery = jest.fn(async (sql, params = []) => {
  const s = String(sql);
  if (/INSERT INTO student_profiles \(user_id, tenant_id/.test(s)) return { rows: [] };
  if (/FROM student_profiles sp\s+INNER JOIN users u/.test(s)) return { rows: [{ ...mockWorld.sp }] };
  if (/FROM student_skills/.test(s)) return { rows: mockWorld.skills.map((skill_name) => ({ skill_name })) };
  if (/FROM student_projects/.test(s)) return { rows: mockWorld.projects.map((p) => ({ ...p })) };
  if (/information_schema\.columns/.test(s)) return { rows: [{ '?column?': 1 }] };
  throw new Error(`unexpected query: ${s.slice(0, 60)} ${params.length}`);
});
const mockClient = {
  query: jest.fn(async (sql, params = []) => {
    const s = String(sql);
    mockWorld.writes.push(s.replace(/\s+/g, ' ').slice(0, 40));
    if (/SELECT id FROM student_profiles/.test(s)) return { rows: [{ id: STUDENT_ID }] };
    if (/FOR UPDATE/.test(s)) {
      return {
        rows: [{
          expected_salary_min: mockWorld.sp.expected_salary_min,
          expected_salary_max: mockWorld.sp.expected_salary_max,
          preferred_locations: mockWorld.sp.preferred_locations,
          willing_to_relocate: mockWorld.sp.willing_to_relocate,
          willing_to_travel: mockWorld.sp.willing_to_travel,
          preferred_job_titles: mockWorld.sp.preferred_job_titles,
          preferred_work_modes: mockWorld.sp.preferred_work_modes,
          preferred_job_types: mockWorld.sp.preferred_job_types,
        }],
      };
    }
    if (/UPDATE student_profiles SET/.test(s)) {
      const [department, branch, batch_year, graduation_year, tenth, twelfth, diploma, ba, bh, gender, bio, li, gh, pf, smin, smax, locs, reloc, aux] = params;
      Object.assign(mockWorld.sp, {
        department, branch, batch_year, graduation_year, tenth_percentage: tenth, twelfth_percentage: twelfth,
        diploma_percentage: diploma, backlogs_active: ba, backlogs_history: bh, gender, bio, linkedin_url: li,
        github_url: gh, portfolio_url: pf, expected_salary_min: smin, expected_salary_max: smax,
        preferred_locations: locs, willing_to_relocate: reloc, aux_profile: JSON.parse(aux),
      });
      let extra = 20;
      if (/preferred_job_titles/.test(s)) {
        mockWorld.sp.preferred_job_titles = params[extra];
        mockWorld.sp.preferred_work_modes = params[extra + 1];
        extra += 2;
      }
      if (/willing_to_travel/.test(s)) {
        mockWorld.sp.willing_to_travel = params[extra];
        extra += 1;
      }
      if (/preferred_job_types/.test(s)) {
        mockWorld.sp.preferred_job_types = params[extra];
      }
      return { rows: [] };
    }
    if (/UPDATE users SET phone/.test(s)) {
      mockWorld.sp.user_phone = params[0];
      mockWorld.sp.communication_email = params[1];
      return { rows: [] };
    }
    if (/DELETE FROM student_skills/.test(s)) { mockWorld.skills = []; return { rows: [] }; }
    if (/INSERT INTO student_skills/.test(s)) { mockWorld.skills.push(params[1]); return { rows: [] }; }
    if (/DELETE FROM student_projects/.test(s)) { mockWorld.projects = []; return { rows: [] }; }
    if (/INSERT INTO student_projects/.test(s)) {
      mockWorld.projects.push({ title: params[1], description: params[2], tech_stack: params[3], project_url: params[4], github_url: params[5], start_date: params[6], end_date: params[7] });
      return { rows: [] };
    }
    throw new Error(`unexpected write: ${s.slice(0, 60)}`);
  }),
};
jest.mock('@/lib/db', () => ({
  query: (...a) => mockQuery(...a),
  transaction: async (fn) => fn(mockClient),
}));

const { PUT } = require('../route');

const put = async (body) => {
  const res = await PUT({ json: async () => body, headers: { get: () => null } });
  if (res.status === 500) {
    const why = console.error.mock.calls.map((c) => c.map((x) => (x && x.stack) || String(x)).join(' ')).join('\n');
    throw new Error(`route failed: ${why.slice(0, 800)}`);
  }
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  mockWorld = freshWorld();
  mockTravelColumnReady = true;
  mockJobTypesColumnReady = true;
  jest.clearAllMocks();
  mockSession.mockResolvedValue({ user: { id: USER_ID, role: 'student', email: 'student@example.edu' } });
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => console.error.mockRestore());

const CONTACT = (phone) => ({
  communicationEmail: 'student@example.edu',
  emails: [{ label: 'College', value: 'student@example.edu' }, { label: 'Personal', value: 'student.synthetic@example.com' }],
  phones: [{ label: 'Primary', value: phone, dial: '+91' }],
  address: { line1: '1 Example Road', city: 'Pune', state: 'MH', pincode: '411001' },
});

describe('the circular block is gone', () => {
  test('Contact saves the mobile number while expected salary was never set (shown as 0)', async () => {
    const r = await put(CONTACT('+919876543210'));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.user_phone).toBe('+919876543210');
    expect(mockWorld.sp.aux_profile.phones).toEqual([{ label: 'Primary', value: '+919876543210' }]);
    // Salary stays "not set" (null), never stored as 0.
    expect(mockWorld.sp.expected_salary_min).toBeNull();
    expect(mockWorld.sp.expected_salary_max).toBeNull();
  });

  test('Contact still saves when a stored salary pair is invalid (max below min)', async () => {
    mockWorld.sp.expected_salary_min = 900000;
    mockWorld.sp.expected_salary_max = 500000;
    const r = await put(CONTACT('+919876543210'));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.user_phone).toBe('+919876543210');
    // The stored salary is left exactly as it was.
    expect([mockWorld.sp.expected_salary_min, mockWorld.sp.expected_salary_max]).toEqual([900000, 500000]);
  });

  test('Preferences: blank or 0 salary saves as "not set"; a real range saves; an invalid range is refused', async () => {
    expect((await put({ expectedSalaryMin: 0, expectedSalaryMax: 0, preferredLocations: 'Pune', willingToRelocate: true })).status).toBe(200);
    expect(mockWorld.sp.expected_salary_min).toBeNull();
    expect((await put({ expectedSalaryMin: '', expectedSalaryMax: '', preferredLocations: 'Pune', willingToRelocate: true })).status).toBe(200);
    expect((await put({ expectedSalaryMin: 600000, expectedSalaryMax: 900000, preferredLocations: 'Pune, Mumbai', willingToRelocate: false })).status).toBe(200);
    expect([mockWorld.sp.expected_salary_min, mockWorld.sp.expected_salary_max]).toEqual([600000, 900000]);
    expect(mockWorld.sp.preferred_locations).toEqual(['Pune', 'Mumbai']);
    const bad = await put({ expectedSalaryMin: -1, expectedSalaryMax: 500000, preferredLocations: 'Pune', willingToRelocate: true });
    expect(bad.status).toBe(400);
    expect([mockWorld.sp.expected_salary_min, mockWorld.sp.expected_salary_max]).toEqual([600000, 900000]);
  });
});

describe('a section save changes only that section', () => {
  test('Contact leaves academics, bio, salary, locations, skills and projects unchanged; skills/projects not rewritten', async () => {
    const before = JSON.parse(JSON.stringify(mockWorld));
    await put(CONTACT('+919876543210'));
    for (const k of ['tenth_percentage', 'twelfth_percentage', 'gender', 'bio', 'preferred_locations', 'preferred_job_titles', 'preferred_work_modes', 'preferred_job_types', 'willing_to_relocate', 'willing_to_travel', 'cgpa', 'batch_year']) {
      expect([k, mockWorld.sp[k]]).toEqual([k, before.sp[k]]);
    }
    expect(mockWorld.skills).toEqual(before.skills);
    expect(mockWorld.projects).toEqual(before.projects);
    expect(mockWorld.writes.some((w) => /student_skills|student_projects/.test(w))).toBe(false);
    // College-maintained aux keys are kept.
    expect(mockWorld.sp.aux_profile.batchLabel).toBe('2022-26');
  });

  test('About saves only the bio; contact details stay', async () => {
    await put(CONTACT('+919876543210'));
    const r = await put({ bio: 'Updated synthetic bio.' });
    expect(r.status).toBe(200);
    expect(mockWorld.sp.bio).toBe('Updated synthetic bio.');
    expect(mockWorld.sp.user_phone).toBe('+919876543210');
    expect(mockWorld.sp.aux_profile.address.city).toBe('Pune');
  });

  test('Skills save rewrites skills only', async () => {
    const r = await put({ skills: ['Python', 'Docker'] });
    expect(r.status).toBe(200);
    expect(mockWorld.skills).toEqual(['Python', 'Docker']);
    expect(mockWorld.projects).toHaveLength(1);
  });

  test('a section with its own error is refused; nothing is written', async () => {
    const r = await put(CONTACT('+915876543210'));
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/Indian mobile numbers must be 10 digits/);
    expect(mockWorld.writes).toEqual([]);
  });

  test('a body with no profile fields is refused instead of blanking the profile', async () => {
    const r = await put({ phone: '+919812345678' });
    expect(r).toEqual({ status: 400, body: { error: 'Nothing to save. Change a section and save it again.' } });
    expect(mockWorld.writes).toEqual([]);
    expect(mockWorld.skills).toEqual(['Python', 'SQL']);
  });

  test('college-controlled fields are still refused', async () => {
    const r = await put({ cgpa: 9.9, bio: 'x' });
    expect(r.status).toBe(403);
    expect(mockWorld.writes).toEqual([]);
  });

  test('Contact save keeps a comma-containing location and stored titles', async () => {
    mockWorld.sp.preferred_locations = ['Washington, D.C.', 'Remote'];
    mockWorld.sp.preferred_job_titles = ['Finance Analyst'];
    const r = await put(CONTACT('+919876543210'));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.preferred_locations).toEqual(['Washington, D.C.', 'Remote']);
    expect(mockWorld.sp.preferred_job_titles).toEqual(['Finance Analyst']);
    expect(r.body.profile.preferredLocations).toEqual(['Washington, D.C.', 'Remote']);
  });

  test('Preferences can save array locations, titles and work modes', async () => {
    const r = await put({
      expectedSalaryMin: 600000,
      expectedSalaryMax: 900000,
      preferredLocations: ['Washington, D.C.', 'India'],
      preferredJobTitles: ['Finance Analyst', 'Business Analyst'],
      preferredWorkModes: ['remote', 'hybrid'],
      willingToRelocate: true,
    });
    expect(r.status).toBe(200);
    expect(mockWorld.sp.preferred_locations).toEqual(['Washington, D.C.', 'India']);
    expect(mockWorld.sp.preferred_job_titles).toEqual(['Finance Analyst', 'Business Analyst']);
    expect(mockWorld.sp.preferred_work_modes).toEqual(['remote', 'hybrid']);
  });

  test('stale preference save is refused when the stored preferences changed', async () => {
    mockWorld.sp.preferred_job_titles = ['College Title'];
    const r = await put({
      expectedSalaryMin: '',
      expectedSalaryMax: '',
      preferredLocations: ['Pune'],
      preferredJobTitles: ['Student Title'],
      preferredWorkModes: ['hybrid'],
      willingToRelocate: true,
      preferencesBaseline: {
        expectedSalaryMin: '',
        expectedSalaryMax: '',
        preferredLocations: ['Pune'],
        preferredJobTitles: ['Software Engineer'],
        preferredWorkModes: ['hybrid'],
        willingToRelocate: true,
      },
    });
    expect(r.status).toBe(409);
    expect(mockWorld.sp.preferred_job_titles).toEqual(['College Title']);
  });

  test('over-limit new titles are refused and stored titles stay', async () => {
    const submitted = Array.from({ length: 11 }, (_, i) => `Role ${i + 1}`);
    const r = await put({
      expectedSalaryMin: '',
      expectedSalaryMax: '',
      preferredLocations: ['Pune'],
      preferredJobTitles: submitted,
      preferredWorkModes: ['hybrid'],
      willingToRelocate: true,
    });
    expect(r.status).toBe(400);
    expect(mockWorld.sp.preferred_job_titles).toEqual(['Software Engineer']);
  });

  test('legacy over-limit titles can be re-saved unchanged or reduced by one', async () => {
    const stored = Array.from({ length: 11 }, (_, i) => `Role ${i + 1}`);
    mockWorld.sp.preferred_job_titles = stored;
    const keep = await put({
      expectedSalaryMin: '',
      expectedSalaryMax: '',
      preferredLocations: ['Pune'],
      preferredJobTitles: stored,
      preferredWorkModes: ['hybrid'],
      willingToRelocate: true,
    });
    expect(keep.status).toBe(200);
    expect(mockWorld.sp.preferred_job_titles).toEqual(stored);
    const reduced = stored.slice(0, 10);
    const next = await put({
      expectedSalaryMin: '',
      expectedSalaryMax: '',
      preferredLocations: ['Pune'],
      preferredJobTitles: reduced,
      preferredWorkModes: ['hybrid'],
      willingToRelocate: true,
    });
    expect(next.status).toBe(200);
    expect(mockWorld.sp.preferred_job_titles).toEqual(reduced);
  });

  test('unauthenticated → 401', async () => {
    mockSession.mockResolvedValue(null);
    expect((await put({ bio: 'x' })).status).toBe(401);
  });
});

describe('willingness to travel partial saves', () => {
  const prefs = (extra = {}) => ({
    expectedSalaryMin: '',
    expectedSalaryMax: '',
    preferredLocations: ['Pune'],
    preferredJobTitles: ['Software Engineer'],
    preferredWorkModes: ['hybrid'],
    willingToRelocate: true,
    ...extra,
  });

  test('Preferences can save Yes, No and Not specified', async () => {
    expect((await put(prefs({ willingToTravel: true }))).status).toBe(200);
    expect(mockWorld.sp.willing_to_travel).toBe(true);
    expect((await put(prefs({ willingToTravel: false }))).status).toBe(200);
    expect(mockWorld.sp.willing_to_travel).toBe(false);
    expect((await put(prefs({ willingToTravel: null }))).status).toBe(200);
    expect(mockWorld.sp.willing_to_travel).toBeNull();
    expect(mockWorld.sp.willing_to_relocate).toBe(true);
  });

  test('omitted travel keeps a stored Yes', async () => {
    const r = await put(prefs());
    expect(r.status).toBe(200);
    expect(mockWorld.sp.willing_to_travel).toBe(true);
    expect(r.body.profile.willingToTravel).toBe(true);
  });

  test('invalid travel is refused and stored travel stays', async () => {
    const r = await put(prefs({ willingToTravel: 'yes' }));
    expect(r.status).toBe(400);
    expect(mockWorld.sp.willing_to_travel).toBe(true);
    expect(mockWorld.writes).toEqual([]);
  });

  test('older baseline without travel does not clear stored Yes', async () => {
    const r = await put(prefs({
      preferredLocations: ['Pune', 'Mumbai'],
      preferencesBaseline: {
        expectedSalaryMin: '',
        expectedSalaryMax: '',
        preferredLocations: ['Pune'],
        preferredJobTitles: ['Software Engineer'],
        preferredWorkModes: ['hybrid'],
        willingToRelocate: true,
      },
    }));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.willing_to_travel).toBe(true);
    expect(mockWorld.sp.preferred_locations).toEqual(['Pune', 'Mumbai']);
  });

  test('stale travel baseline returns 409', async () => {
    mockWorld.sp.willing_to_travel = false;
    const r = await put(prefs({
      willingToTravel: true,
      preferencesBaseline: {
        expectedSalaryMin: '',
        expectedSalaryMax: '',
        preferredLocations: ['Pune'],
        preferredJobTitles: ['Software Engineer'],
        preferredWorkModes: ['hybrid'],
        willingToRelocate: true,
        willingToTravel: true,
      },
    }));
    expect(r.status).toBe(409);
    expect(mockWorld.sp.willing_to_travel).toBe(false);
  });

  test('missing column + Yes is 503 and does not write preferences', async () => {
    mockTravelColumnReady = false;
    const beforeSalary = mockWorld.sp.expected_salary_min;
    const r = await put(prefs({ expectedSalaryMin: 600000, willingToTravel: true }));
    expect(r.status).toBe(503);
    expect(r.body.error).toMatch(/Willingness to travel is not available/);
    expect(mockWorld.writes).toEqual([]);
    expect(mockWorld.sp.expected_salary_min).toBe(beforeSalary);
    expect(mockWorld.sp.willing_to_travel).toBe(true);
  });

  test('missing column + omitted or null travel still saves Contact', async () => {
    mockTravelColumnReady = false;
    mockWorld.sp.willing_to_travel = undefined;
    const r = await put(CONTACT('+919876543210'));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.user_phone).toBe('+919876543210');
    const nullSave = await put(prefs({ willingToTravel: null }));
    expect(nullSave.status).toBe(200);
    expect(mockWorld.sp.willing_to_relocate).toBe(true);
  });
});

describe('preferred job types and merged salary', () => {
  const prefs = (extra = {}) => ({
    expectedSalaryMin: '',
    expectedSalaryMax: '',
    preferredLocations: ['Pune'],
    preferredJobTitles: ['Software Engineer'],
    preferredWorkModes: ['hybrid'],
    willingToRelocate: true,
    ...extra,
  });

  test('Preferences can save job types in display order', async () => {
    const r = await put(prefs({ preferredJobTypes: ['contract', 'Full-time', 'part time'] }));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.preferred_job_types).toEqual(['full_time', 'part_time', 'contract']);
    expect(r.body.profile.preferredJobTypes).toEqual(['full_time', 'part_time', 'contract']);
  });

  test('empty job types store as no preference', async () => {
    const r = await put(prefs({ preferredJobTypes: [] }));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.preferred_job_types).toBeNull();
  });

  test('omitted job types keep a stored list', async () => {
    const r = await put(prefs());
    expect(r.status).toBe(200);
    expect(mockWorld.sp.preferred_job_types).toEqual(['internship']);
  });

  test('older baseline without job types does not clear a stored list', async () => {
    const r = await put(prefs({
      preferredLocations: ['Pune', 'Mumbai'],
      preferencesBaseline: {
        expectedSalaryMin: '',
        expectedSalaryMax: '',
        preferredLocations: ['Pune'],
        preferredJobTitles: ['Software Engineer'],
        preferredWorkModes: ['hybrid'],
        willingToRelocate: true,
        willingToTravel: true,
      },
    }));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.preferred_job_types).toEqual(['internship']);
    expect(mockWorld.sp.preferred_locations).toEqual(['Pune', 'Mumbai']);
  });

  test('unknown job type is refused and stored list stays', async () => {
    const r = await put(prefs({ preferredJobTypes: ['freelance'] }));
    expect(r.status).toBe(400);
    expect(mockWorld.sp.preferred_job_types).toEqual(['internship']);
    expect(mockWorld.writes).toEqual([]);
  });

  test('max below min is refused after merge and stored salary stays', async () => {
    mockWorld.sp.expected_salary_min = 600000;
    mockWorld.sp.expected_salary_max = 900000;
    const onlyMax = await put({ expectedSalaryMax: 500000 });
    expect(onlyMax.status).toBe(400);
    expect([mockWorld.sp.expected_salary_min, mockWorld.sp.expected_salary_max]).toEqual([600000, 900000]);
    const both = await put(prefs({ expectedSalaryMin: 900000, expectedSalaryMax: 500000 }));
    expect(both.status).toBe(400);
    expect([mockWorld.sp.expected_salary_min, mockWorld.sp.expected_salary_max]).toEqual([600000, 900000]);
  });

  test('min-only salary save is allowed', async () => {
    const r = await put(prefs({ expectedSalaryMin: 600000, expectedSalaryMax: '' }));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.expected_salary_min).toBe(600000);
    expect(mockWorld.sp.expected_salary_max).toBeNull();
  });
});

describe('migration 128 and 129 compatibility fixtures', () => {
  const prefs = (extra = {}) => ({
    expectedSalaryMin: '',
    expectedSalaryMax: '',
    preferredLocations: ['Pune'],
    preferredJobTitles: ['Software Engineer'],
    preferredWorkModes: ['hybrid'],
    willingToRelocate: true,
    ...extra,
  });

  test.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])('128 ready=%s 129 ready=%s: Contact still saves', async (travelReady, jobTypesReady) => {
    mockTravelColumnReady = travelReady;
    mockJobTypesColumnReady = jobTypesReady;
    const r = await put(CONTACT('+919876543210'));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.user_phone).toBe('+919876543210');
    expect(mockWorld.sp.preferred_job_titles).toEqual(['Software Engineer']);
  });

  test('only 128 present: non-empty job types are 503 and do not write', async () => {
    mockTravelColumnReady = true;
    mockJobTypesColumnReady = false;
    const r = await put(prefs({ preferredJobTypes: ['internship'], willingToTravel: true }));
    expect(r.status).toBe(503);
    expect(r.body.error).toMatch(/Preferred job types are not available/);
    expect(mockWorld.writes).toEqual([]);
    expect(mockWorld.sp.preferred_job_types).toEqual(['internship']);
  });

  test('only 129 present: Yes travel is 503; empty job types still save', async () => {
    mockTravelColumnReady = false;
    mockJobTypesColumnReady = true;
    const travel = await put(prefs({ willingToTravel: true, preferredJobTypes: [] }));
    expect(travel.status).toBe(503);
    expect(mockWorld.writes).toEqual([]);
    const types = await put(prefs({ preferredJobTypes: ['contract'] }));
    expect(types.status).toBe(200);
    expect(mockWorld.sp.preferred_job_types).toEqual(['contract']);
  });

  test('both 128 and 129 absent: omitted or empty job types still save Contact', async () => {
    mockTravelColumnReady = false;
    mockJobTypesColumnReady = false;
    mockWorld.sp.willing_to_travel = undefined;
    mockWorld.sp.preferred_job_types = undefined;
    const contact = await put(CONTACT('+919876543210'));
    expect(contact.status).toBe(200);
    const empty = await put(prefs({ preferredJobTypes: [], willingToTravel: null }));
    expect(empty.status).toBe(200);
  });

  test('both 128 and 129 present: travel and job types save together', async () => {
    mockTravelColumnReady = true;
    mockJobTypesColumnReady = true;
    const r = await put(prefs({ willingToTravel: false, preferredJobTypes: ['full_time', 'internship'] }));
    expect(r.status).toBe(200);
    expect(mockWorld.sp.willing_to_travel).toBe(false);
    expect(mockWorld.sp.preferred_job_types).toEqual(['full_time', 'internship']);
  });
});
