/** @jest-environment node */
const mockQuery = jest.fn();
jest.mock('@/lib/db', () => ({ query: (...args) => mockQuery(...args) }));
jest.mock('@/lib/migrationReady', () => ({
  jobPostingNotDeletedSql: async () => '',
  jobVisibilityCollegeApprovedSql: async () => '',
}));
jest.mock('@/lib/studentOpportunityQuery', () => ({
  studentListedJobPostingSql: () => 'TRUE',
}));

const { loadStudentPreferenceSuggestions } = require('@/lib/studentPreferenceSuggestions');

beforeEach(() => {
  mockQuery.mockReset();
});

test('gated browse returns starter lists only', async () => {
  const result = await loadStudentPreferenceSuggestions({
    tenantIds: ['tenant-1'],
    tenantId: 'tenant-1',
    isAlumni: false,
    canBrowse: false,
  });
  expect(mockQuery).not.toHaveBeenCalled();
  expect(result.titles).toEqual(expect.arrayContaining(['Software Engineer', 'Finance Analyst']));
  expect(result.locations).toEqual(expect.arrayContaining(['Pune', 'India']));
  expect(result.locations).not.toContain('Remote');
});

test('campus student queries internships and drives, not alumni jobs', async () => {
  mockQuery.mockImplementation(async (sql) => {
    if (String(sql).includes('FROM job_postings')) {
      return { rows: [{ title: 'Campus Intern', locations: ['Pune'] }] };
    }
    return { rows: [{ title: 'Campus Drive', locations: ['Hyderabad'] }] };
  });
  const result = await loadStudentPreferenceSuggestions({
    tenantIds: ['00000000-0000-4000-8000-000000000001'],
    tenantId: '00000000-0000-4000-8000-000000000001',
    isAlumni: false,
    canBrowse: true,
  });
  const postingCall = mockQuery.mock.calls.find(([sql]) => String(sql).includes('FROM job_postings'));
  expect(postingCall[1].at(-1)).toEqual(['internship', 'short_project', 'hackathon']);
  expect(result.titles).toEqual(expect.arrayContaining(['Campus Intern', 'Campus Drive']));
  expect(result.locations).toEqual(expect.arrayContaining(['Pune', 'Hyderabad']));
});

test('alumni queries alumni job types', async () => {
  mockQuery.mockResolvedValueOnce({ rows: [{ title: 'Alumni Role', locations: ['Remote', 'Bengaluru'] }] });
  const result = await loadStudentPreferenceSuggestions({
    tenantIds: ['00000000-0000-4000-8000-000000000001'],
    tenantId: '00000000-0000-4000-8000-000000000001',
    isAlumni: true,
    canBrowse: true,
  });
  expect(mockQuery.mock.calls[0][1].at(-1)).toEqual(['full_time', 'contract']);
  expect(result.titles).toContain('Alumni Role');
  expect(result.locations).toContain('Bengaluru');
  expect(result.locations).not.toContain('Remote');
});
