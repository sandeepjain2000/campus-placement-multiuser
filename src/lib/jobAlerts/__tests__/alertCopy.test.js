import { ALERT_LINKS, buildAlertContent } from '@/lib/jobAlerts/deliver';
import { legacyListingTitle } from '@/lib/jobPostingCollegeApproval';
import { kindForJobType } from '@/lib/jobAlerts/recipients';

const NOTIFICATION_TYPES = ['info', 'success', 'warning', 'error', 'drive', 'offer', 'application'];

describe('alert wording and links', () => {
  test.each([
    ['drive', '/dashboard/student/drives'],
    ['internship', '/dashboard/student/internships'],
    ['project', '/dashboard/student/projects'],
    ['hackathon', '/dashboard/student/hackathons'],
    ['alumni_job', '/dashboard/alumni/jobs'],
  ])('%s alert links to %s, uses an existing type and fits the column', (kind, link) => {
    const c = buildAlertContent(kind, { title: 'Data Analyst', companyName: 'Acme' });
    expect(c.link).toBe(link);
    expect(ALERT_LINKS[kind]).toBe(link);
    expect(NOTIFICATION_TYPES).toContain(c.type);
    expect(c.link.length).toBeLessThanOrEqual(255);
    expect(c.title).toContain('Data Analyst');
    expect(c.message).toContain('Acme');
  });

  test('no stale wording, no vendor name, no real-time promise', () => {
    for (const kind of Object.keys(ALERT_LINKS)) {
      const c = buildAlertContent(kind, { title: 'T', companyName: 'Acme' });
      expect(`${c.title} ${c.message}`).not.toMatch(/under Placements|short project|zepto|instant|immediately|real.?time/i);
    }
  });

  test('a very long title is clipped to the existing 250 character rule', () => {
    const c = buildAlertContent('internship', { title: 'x'.repeat(400), companyName: 'Acme' });
    expect(c.title.length).toBeLessThanOrEqual(250);
  });

  test('a missing company gets a neutral name instead of "undefined"', () => {
    expect(buildAlertContent('drive', { title: 'T', companyName: '' }).message).toMatch(/^An employer/);
  });

  test('unknown kinds are rejected', () => {
    expect(() => buildAlertContent('ppo', { title: 'T', companyName: 'A' })).toThrow();
  });

  test('legacy titles are produced by one function and match the previous wording exactly', () => {
    expect(legacyListingTitle('internship', 'X')).toBe('New internship: X');
    expect(legacyListingTitle('hackathon', 'X')).toBe('New hackathon: X');
    expect(legacyListingTitle('short_project', 'X')).toBe('New project: X');
    expect(legacyListingTitle('full_time', 'X')).toBe('New alumni job: X');
    expect(legacyListingTitle('contract', 'X')).toBe('New alumni job: X');
    expect(legacyListingTitle('ppo', 'X')).toBe('New job: X');
    expect(legacyListingTitle('mentorship', 'X')).toBeNull();
  });

  test('job types map to opportunity kinds', () => {
    expect(kindForJobType('internship')).toBe('internship');
    expect(kindForJobType('short_project')).toBe('project');
    expect(kindForJobType('hackathon')).toBe('hackathon');
    expect(kindForJobType('full_time')).toBe('alumni_job');
    expect(kindForJobType('contract')).toBe('alumni_job');
    expect(kindForJobType('ppo')).toBeNull();
    expect(kindForJobType('part_time')).toBeNull();
  });
});
