const { getDashboardMenu } = require('../dashboardMenu');
const fs = require('fs');
const path = require('path');

const TRACKER = '/dashboard/student/tracker';

const hrefs = (menu) => menu.sections.flatMap((s) => s.items.map((i) => i.href));
const section = (menu, id) => menu.sections.find((s) => s.id === id);

describe('Job Tracker menu item', () => {
  const campus = getDashboardMenu('student', { role: 'student', isAlumni: false });
  const alumni = getDashboardMenu('student', { role: 'student', isAlumni: true });

  it('is the first item of My Applications for a campus student', () => {
    const apps = section(campus, 'student-applications');
    expect(apps.title).toBe('My Applications');
    expect(apps.items[0]).toMatchObject({ label: 'Job Tracker', href: TRACKER });
  });

  it('is the first item of My Applications for an alumnus too', () => {
    const apps = section(alumni, 'student-applications');
    expect(apps.items[0]).toMatchObject({ label: 'Job Tracker', href: TRACKER });
  });

  it('appears exactly once for each audience', () => {
    expect(hrefs(campus).filter((h) => h === TRACKER)).toHaveLength(1);
    expect(hrefs(alumni).filter((h) => h === TRACKER)).toHaveLength(1);
  });

  it('does not appear for other roles', () => {
    for (const role of ['employer', 'college_admin', 'super_admin']) {
      expect(hrefs(getDashboardMenu(role, { role }))).not.toContain(TRACKER);
    }
  });

  it('keeps every existing My Applications route, so links, notifications and QA routes still resolve', () => {
    const campusHrefs = hrefs(campus);
    for (const h of [
      '/dashboard/student/applications/drives',
      '/dashboard/student/applications/internships',
      '/dashboard/student/applications/projects',
      '/dashboard/student/applications/hackathons',
      '/dashboard/student/interviews',
      '/dashboard/student/offers',
    ]) {
      expect(campusHrefs).toContain(h);
    }
    expect(hrefs(alumni)).toContain('/dashboard/alumni/applications/jobs');
  });

  it('the alumni menu still hides campus-only pages', () => {
    const alumniHrefs = hrefs(alumni);
    expect(alumniHrefs).not.toContain('/dashboard/student/drives');
    expect(alumniHrefs).not.toContain('/dashboard/student/applications/drives');
  });

  it('the page lives under the student prefix, not the alumni prefix that campus students can also reach', () => {
    expect(TRACKER.startsWith('/dashboard/student/')).toBe(true);
    expect(fs.existsSync(path.resolve(__dirname, '..', '..', 'app', 'dashboard', 'student', 'tracker', 'page.js'))).toBe(true);
  });
});
