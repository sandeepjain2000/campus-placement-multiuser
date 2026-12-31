/**
 * D7 (AC-21): the tenant-wide student alert no longer reaches alumni, independently of activation, and nothing else
 * about it changes. Existing notification rows are never edited or removed.
 */
const safety = require('./helpers/mailSafety');
const { ENABLED, createSuiteDb, dropSuiteDb, openDirect } = require('./helpers/isolatedDb');
const { makeFixtures } = require('./helpers/fixtures');

jest.mock('@/lib/zeptomail', () => require('./helpers/mailSafety').zeptoMock());
jest.mock('nodemailer', () => require('./helpers/mailSafety').nodemailerMock());

const d = ENABLED ? describe : describe.skip;

d('notifyStudentsOfTenant (D7)', () => {
  jest.setTimeout(60000);
  let suite; let direct; let f; let svc;

  beforeAll(async () => {
    suite = await createSuiteDb();
    process.env.DATABASE_URL = suite.url;
    safety.installMailSafety();
    direct = await openDirect(suite.name);
    f = makeFixtures(direct);
    svc = require('@/lib/notificationService');
  });
  afterAll(async () => { await direct.end(); await dropSuiteDb(suite.name); });
  afterEach(() => safety.assertNoRealMail());

  const count = (userId) => direct.query(`SELECT 1 FROM notifications WHERE user_id = $1`, [userId]).then((r) => r.rowCount);
  const payload = { title: 'New internship: X', message: 'm', type: 'drive', link: '/dashboard/student/internships' };

  test('campus students and a student with no profile row get it, alumni and other roles and other campuses do not', async () => {
    const t = await f.tenant(); const other = await f.tenant();
    const campus = await f.student({ tenantId: t });
    const alumnus = await f.student({ tenantId: t, alumni: true });
    const inactive = await f.student({ tenantId: t, active: false });
    const elsewhere = await f.student({ tenantId: other });
    const admin = await f.collegeAdmin(t);
    const noProfile = (await direct.query(
      `INSERT INTO users (tenant_id, email, password_hash, role, first_name, is_active, is_verified, email_verified_at)
       VALUES ($1, 'noprofile@example.test', 'x', 'student', 'No', true, true, NOW()) RETURNING id`, [t])).rows[0].id;

    await svc.notifyStudentsOfTenant(t, payload);

    expect(await count(campus.userId)).toBe(1);
    expect(await count(noProfile)).toBe(1);             // unchanged behaviour for an account without a profile row
    expect(await count(alumnus.userId)).toBe(0);        // the fix
    expect(await count(inactive.userId)).toBe(0);
    expect(await count(elsewhere.userId)).toBe(0);
    expect(await count(admin)).toBe(0);
  });

  test('alumni jobs still reach alumni through their own helper, and other helpers are untouched', async () => {
    const t = await f.tenant();
    const campus = await f.student({ tenantId: t });
    const alumnus = await f.student({ tenantId: t, alumni: true });
    await svc.notifyAlumniStudentsOfTenant(t, { ...payload, title: 'New alumni job: Y' });
    expect(await count(alumnus.userId)).toBe(1);
    expect(await count(campus.userId)).toBe(0);
    await svc.notifyUsersOneAtATime([alumnus.userId], { title: 'Named user', message: 'm' });
    expect(await count(alumnus.userId)).toBe(2);
  });

  test('history is not touched: older alerts in alumni inboxes stay exactly as they were', async () => {
    const t = await f.tenant();
    const alumnus = await f.student({ tenantId: t, alumni: true });
    await direct.query(`INSERT INTO notifications (user_id, title, message, type, created_at) VALUES ($1, 'Old broadcast', 'm', 'drive', NOW() - INTERVAL '10 days')`, [alumnus.userId]);
    await svc.notifyStudentsOfTenant(t, payload);
    const rows = (await direct.query(`SELECT title, deleted_at, is_read FROM notifications WHERE user_id = $1`, [alumnus.userId])).rows;
    expect(rows).toEqual([{ title: 'Old broadcast', deleted_at: null, is_read: false }]);
  });

  test('an older schema without student_profiles.is_alumni keeps the previous behaviour', async () => {
    const t = await f.tenant();
    const s = await f.student({ tenantId: t });
    await direct.query('ALTER TABLE student_profiles RENAME COLUMN is_alumni TO is_alumni_hidden');
    try {
      await svc.notifyStudentsOfTenant(t, payload);
      expect(await count(s.userId)).toBe(1);
    } finally {
      await direct.query('ALTER TABLE student_profiles RENAME COLUMN is_alumni_hidden TO is_alumni');
    }
  });
});
