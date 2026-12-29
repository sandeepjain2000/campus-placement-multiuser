/**
 * Skill Insights — browser checks on intercepted fixtures. Opt-in: skipped unless
 * PH_SKILL_INSIGHTS_BROWSER=1. Proves UI behaviour only; no insights figure comes from the database.
 *
 * Env (runtime only, never stored here):
 *   PH_SI_STUDENT_EMAIL, PH_SI_ALUMNI_EMAIL, PH_SI_COLLEGE_EMAIL, PH_SI_PASSWORD
 *   (PH_SI_STUDENT_PASSWORD etc. override the shared one)
 *
 * Sign-in goes through the auth API so the role home (which can reconcile offers) is never opened.
 * After sign-in every /api call except the session lookup is answered locally.
 * Signing in itself updates users.last_login on a normal server.
 */
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { assertNotCoreAccount } = require('../genuineAccounts');

const ENABLED = process.env.PH_SKILL_INSIGHTS_BROWSER === '1';
const ACCOUNTS = {
  student: process.env.PH_SI_STUDENT_EMAIL,
  alumni: process.env.PH_SI_ALUMNI_EMAIL,
  college: process.env.PH_SI_COLLEGE_EMAIL,
};
const STUDENT_PAGE = '/dashboard/student/skill-insights';
const ROOT = '[data-testid="skill-insights"]';
const REPORTS_PAGE = '/dashboard/college/reports';
const DEMAND_PAGE = '/dashboard/college/skill-demand';
const SHOTS = path.join(__dirname, '..', 'artifacts', 'skill-insights');
// Writing files inside the project mid-run can disturb the webpack dev server, so images are saved afterwards.
const pending = [];
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 375, height: 812 },
];

const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'skill-insights', `${name}.json`), 'utf8'));

const REPORTS = {
  summary: { placementRate: 62, avgPackage: 720000, highestPackage: 1500000, companiesVisited: 9 },
  deptPlacement: [{ dept: 'Computer Science', placed: 30, total: 50, pct: 60 }],
  salaryDist: [{ range: '5–8 LPA', count: 20, pct: 40 }],
  topRecruiters: [{ name: 'Fixture Employer 1', hires: 8, ctc: '7.0 LPA' }],
  yoy: [{ metric: 'Offers', prev: '40', curr: '48', change: '20%', up: true }],
  studentCompanyEvents: [],
};

const sessions = {};
const passwordFor = (role) => process.env[`PH_SI_${role.toUpperCase()}_PASSWORD`] || process.env.PH_SI_PASSWORD;

async function signIn(playwright, baseURL, role) {
  const email = assertNotCoreAccount(ACCOUNTS[role]);
  const ctx = await playwright.request.newContext({ baseURL });
  const { csrfToken } = await (await ctx.get('/api/auth/csrf')).json();
  const { question, token } = await (await ctx.get('/api/auth/captcha')).json();
  const [, a, b] = question.match(/(\d+) \+ (\d+)/);
  await ctx.post('/api/auth/callback/credentials', {
    form: { csrfToken, email, password: passwordFor(role), captchaToken: token, captchaAnswer: String(Number(a) + Number(b)), json: 'true' },
  });
  const session = await (await ctx.get('/api/auth/session')).json();
  if (session?.user?.email !== email) throw new Error(`Sign-in failed for the ${role} test account`);
  const state = await ctx.storageState();
  await ctx.dispose();
  return state;
}

/**
 * @param {(params: URLSearchParams) => object|Promise<object>} reply fixture body, or { status, error }
 */
async function open(browser, baseURL, role, viewport, reply) {
  const context = await browser.newContext({
    baseURL,
    storageState: await sessions[role],
    viewport: { width: viewport.width, height: viewport.height },
    acceptDownloads: true,
  });
  await context.addInitScript(() => {
    window.sessionStorage.setItem('placementhub_browser_session', '1');
    // ClientErrorGuard swallows these, so they never surface as page errors.
    window.addEventListener('unhandledrejection', (e) => console.error(`SI-REJECTION ${e.reason?.message || e.reason?.type || e.reason}`));
  });
  const calls = [];
  const state = { reply, reports: REPORTS };
  await context.route((url) => url.pathname.startsWith('/api/'), async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/auth/')) return route.continue();
    calls.push(url.pathname + url.search);
    let body = {};
    if (url.pathname === '/api/student/skill-insights' || url.pathname === '/api/college/reports/skills') body = await state.reply(url.searchParams);
    else if (url.pathname === '/api/college/reports') body = state.reports;
    else if (url.pathname.startsWith('/api/notifications')) body = { notifications: [], unreadCount: 0 };
    const failed = typeof body.status === 'number';
    return route.fulfill({ status: failed ? body.status : 200, json: failed ? { error: body.error } : body }).catch(() => {});
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.text().startsWith('SI-REJECTION')) errors.push(m.text()); });
  return { context, page, calls, state, errors, mobile: viewport.name === 'mobile' };
}

async function shot(t, name, target) {
  const file = path.join(SHOTS, `${name}-${t.mobile ? 'mobile' : 'desktop'}.png`);
  await t.page.evaluate(() => document.fonts.ready);
  await t.page.waitForTimeout(400);
  if (target) {
    const size = t.page.viewportSize();
    const box = await target.boundingBox();
    await t.page.setViewportSize({ width: size.width, height: Math.ceil(box.height) + 400 });
    await t.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await t.page.waitForTimeout(600);
    const b = await target.boundingBox();
    pending.push([file, await t.page.screenshot({ clip: { x: b.x - 8, y: Math.max(0, b.y - 8), width: b.width + 16, height: b.height + 16 } })]);
    await t.page.setViewportSize(size);
  } else {
    // Grow the viewport so inner scrolling containers are captured whole.
    const size = t.page.viewportSize();
    const extra = await t.page.evaluate(() =>
      Math.max(...[document.scrollingElement, ...document.querySelectorAll('div, main')]
        .filter((el) => el && (el === document.scrollingElement || /(auto|scroll)/.test(getComputedStyle(el).overflowY)))
        .map((el) => el.scrollHeight - el.clientHeight)),
    );
    if (extra > 0) await t.page.setViewportSize({ width: size.width, height: size.height + extra });
    pending.push([file, await t.page.screenshot({ fullPage: true })]);
    await t.page.setViewportSize(size);
  }
}

async function expectNoOverflow(page, scope) {
  const overflow = await page.evaluate((sel) => {
    const root = document.querySelector(sel) || document.body;
    const limit = document.documentElement.clientWidth;
    const wide = [...root.querySelectorAll('*')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.right > limit + 1 && !el.closest('[aria-hidden="true"]');
    });
    const inner = [...root.querySelectorAll('[data-slot="table-container"]')].filter((el) => el.scrollWidth > el.clientWidth + 1);
    return [...wide, ...inner].slice(0, 5).map((el) => `${el.tagName}.${el.className}`);
  }, scope);
  expect(overflow).toEqual([]);
}

async function choose(page, label, option) {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).click();
}

function parseCsv(text) {
  return text.replace(/^\uFEFF/, '').trim().split('\n').map((line) => {
    const cells = [];
    let cur = '';
    let quoted = false;
    for (const ch of line) {
      if (ch === '"') quoted = !quoted;
      else if (ch === ',' && !quoted) { cells.push(cur); cur = ''; } else cur += ch;
    }
    cells.push(cur);
    return cells;
  });
}

async function exportSkills(page) {
  await page.getByRole('button', { name: /Export CSV/ }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /Skill demand/ }).click()]);
  expect(download.suggestedFilename()).toMatch(/^reports_skill_demand_\d{4}-\d{2}-\d{2}\.csv$/);
  const [headers, ...rows] = parseCsv(fs.readFileSync(await download.path(), 'utf8'));
  return rows.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i]])));
}

const studentReply = (p) =>
  fixture(p.get('types') ? 'student-insufficient' : p.get('days') === '90' ? 'student-90-days' : 'student-ready');
const collegeReply = (p) =>
  fixture(p.get('types') ? 'college-insufficient' : p.get('department') ? 'college-withheld' : 'college-ready');

if (ENABLED) test.use({ trace: 'off', video: 'off', screenshot: 'off', actionTimeout: 15_000, launchOptions: { slowMo: 0 } });

test.describe('Skill Insights (intercepted fixtures)', () => {
  test.skip(!ENABLED, 'Set PH_SKILL_INSIGHTS_BROWSER=1 to run.');

  // One attempt per account for the whole run, so a wrong password is never retried.
  test.beforeAll(async ({ playwright }, info) => {
    if (!ENABLED) return;
    const { baseURL } = info.project.use;
    if (!['localhost', '127.0.0.1'].includes(new URL(baseURL).hostname)) throw new Error('Local server only');
    if (Object.keys(ACCOUNTS).some((r) => !ACCOUNTS[r] || !passwordFor(r))) {
      throw new Error('Set PH_SI_STUDENT_EMAIL, PH_SI_ALUMNI_EMAIL, PH_SI_COLLEGE_EMAIL and PH_SI_PASSWORD.');
    }
    test.setTimeout(180_000);
    for (const role of Object.keys(ACCOUNTS)) sessions[role] = await signIn(playwright, baseURL, role);
  });

  test.afterAll(() => {
    if (!pending.length) return;
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const [file, image] of pending) fs.writeFileSync(file, image);
  });

  for (const vp of VIEWPORTS) {
    test.describe(vp.name, () => {
      test.setTimeout(180_000);
      let t;
      const go = async ({ browser, baseURL }, role, reply = role === 'college' ? collegeReply : studentReply) => {
        t = await open(browser, baseURL, role, vp, reply);
        await t.page.goto(role === 'college' ? DEMAND_PAGE : STUDENT_PAGE, { timeout: 90_000 });
        return t.page;
      };
      const list = () => t.page.getByTestId(t.mobile ? 'skills-list' : 'skills-table');
      const rows = () => list().locator(t.mobile ? 'li' : 'tbody tr');
      const section = () => t.page.getByTestId('skill-demand');
      test.afterEach(async () => {
        if (!t) return;
        await t.context.close();
        const { errors } = t;
        t = null;
        expect(errors).toEqual([]);
      });

      test('student list, toggle and explanation', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'student');
        const body = fixture('student-ready');
        await expect(page.getByText('Based on 40 postings from 9 employers in the last 365 days.')).toBeVisible({ timeout: 60_000 });
        await expect(page.getByTestId('skill-insights-test-notice')).toHaveCount(0);
        await expect(page.getByRole('checkbox', { name: 'Only openings for my branch and batch' })).toBeChecked();
        await expect(rows()).toHaveCount(body.skills.length);
        await expect(page.getByTestId(t.mobile ? 'skills-table' : 'skills-list')).toBeHidden();
        for (const [i, s] of body.skills.entries()) {
          await expect(rows().nth(i)).toContainText(s.name);
          await expect(rows().nth(i)).toContainText(`${s.postings} of 40`);
          await expect(rows().nth(i)).toContainText(`${s.percent}%`);
        }
        await expectNoOverflow(page, ROOT);
        await shot(t, 'student-ready');

        const before = t.calls.filter((c) => c.includes('skill-insights')).length;
        await page.getByRole('tab', { name: 'Recorded', exact: true }).click();
        await expect(rows()).toHaveCount(body.skills.filter((s) => s.recorded).length);
        await page.getByRole('tab', { name: 'Not recorded' }).click();
        await expect(rows()).toHaveCount(body.skills.filter((s) => !s.recorded).length);
        await expect(rows().first()).toContainText('13 of 40');
        await expect(rows().first()).toContainText('33%');
        await page.getByRole('tab', { name: 'All' }).click();
        await expect(rows()).toHaveCount(body.skills.length);
        expect(t.calls.filter((c) => c.includes('skill-insights')).length).toBe(before);

        await expect(page.getByText(/It doesn't mean you don't have it/)).toBeVisible();
        await expect(page.getByText('Go to My Profile')).toHaveAttribute('href', '/dashboard/student/profile');
        await page.getByText('How this is calculated').click();
        await expect(page.getByText(/shares can add up to more than 100%/)).toBeVisible();
      });

      test('student filters, loading and insufficient data', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'student');
        await expect(rows().first()).toBeVisible({ timeout: 60_000 });
        let release;
        const held = new Promise((r) => { release = r; });
        t.state.reply = async (p) => { await held; return studentReply(p); };
        await choose(page, 'Period', 'Last 90 days');
        await expect(page.getByText('Loading skill insights…')).toBeVisible();
        await expect(list()).toHaveCount(0);
        await shot(t, 'student-loading');
        release();
        await expect(page.getByText('Limited sample')).toBeVisible();
        await expect(page.getByText(/in the last 90 days/)).toBeVisible();
        await page.getByRole('button', { name: 'Reset filters' }).click();
        await expect(page.getByText(/in the last 365 days/)).toBeVisible();
        await page.getByRole('checkbox', { name: 'Placement drives' }).click();
        await page.getByRole('checkbox', { name: 'Internships' }).click();
        await expect(page.getByRole('checkbox', { name: 'Projects' })).toBeDisabled();
        await expect(page.getByText('Not enough postings yet')).toBeVisible();
        await expect(page.getByText(/We found 4 postings with skills from 4 employers/)).toBeVisible();
        expect(t.calls.filter((c) => c.includes('skill-insights')).at(-1)).toBe('/api/student/skill-insights?types=short_project');
        await expect(page.getByTestId('skill-insights-test-notice')).toHaveCount(0);
        await shot(t, 'student-insufficient');
      });

      test('keyboard-only filter use', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'student');
        await expect(rows().first()).toBeVisible({ timeout: 60_000 });
        await page.getByRole('combobox', { name: 'Period' }).focus();
        // Tab forward through the type checkboxes to Hackathons.
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await expect(page.getByRole('checkbox', { name: 'Hackathons' })).toBeFocused();
        await page.keyboard.press('Space');
        await expect(page.getByText('Not enough postings yet')).toBeVisible();
        await page.keyboard.press('Space');
        await expect(rows().first()).toBeVisible();
        await page.getByRole('combobox', { name: 'Period' }).focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('option', { name: 'Last 365 days' })).toBeFocused();
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('ArrowUp');
        await expect(page.getByRole('option', { name: 'Last 90 days' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.getByText(/in the last 90 days/)).toBeVisible();
        await page.getByRole('tab', { name: 'All' }).focus();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        await expect(page.getByRole('tab', { name: 'Recorded', exact: true })).toHaveAttribute('aria-selected', 'true');
      });

      test('no profile skills and no eligibility group', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'student', () => fixture('student-no-profile-skills'));
        await expect(page.getByRole('checkbox', { name: 'Only openings for my batch' })).toBeChecked({ timeout: 60_000 });
        await expect(page.getByText(/Branch filtering can’t be applied because your profile has no academic eligibility group/)).toBeVisible();
        await expect(page.getByText('See which of these skills are on your profile')).toBeVisible();
        await expect(page.getByRole('tablist')).toHaveCount(0);
        await expect(rows()).toHaveCount(7);
        await shot(t, 'student-no-profile-skills');
      });

      test('long skill names wrap', async ({ browser, baseURL }) => {
        const body = fixture('student-ready');
        body.skills[0].name = 'W'.repeat(60);
        body.skills[1].name = 'Advanced distributed systems observability and reliability';
        const page = await go({ browser, baseURL }, 'student', () => body);
        await expect(rows().first()).toBeVisible({ timeout: 60_000 });
        await expectNoOverflow(page, ROOT);
      });

      test('browse gate', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'student', () => fixture('student-gated'));
        await expect(page.getByText('Complete your profile to see Skill Insights')).toBeVisible({ timeout: 60_000 });
        await expect(page.getByRole('checkbox')).toHaveCount(0);
      });

      test('alumni variant', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'alumni', () => fixture('student-alumni'));
        await expect(page.getByText('Skills requested in alumni jobs approved for your campus on PlacementHub.')).toBeVisible({ timeout: 60_000 });
        await expect(page).toHaveURL(/\/dashboard\/student\/skill-insights$/);
        await expect(page.getByRole('checkbox')).toHaveCount(2);
        await expect(page.getByRole('checkbox', { name: 'Contract jobs' })).toBeChecked();
        await expect(rows()).toHaveCount(3);
        await expectNoOverflow(page, ROOT);
        await shot(t, 'student-alumni');
      });

      test('student error and retry', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'student', () => ({ status: 503, error: 'Skill insights could not be loaded.' }));
        await expect(page.getByText('Could not load skill insights')).toBeVisible({ timeout: 60_000 });
        await shot(t, 'student-error');
        t.state.reply = studentReply;
        await page.getByRole('button', { name: 'Try again' }).click();
        await expect(rows().first()).toBeVisible();
      });

      test('college coverage, priorities and CSV', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'college');
        const body = fixture('college-ready');
        const priorities = page.getByTestId('skill-priorities');
        await expect(priorities).toBeVisible({ timeout: 60_000 });
        await expect(page.getByRole('heading', { level: 1, name: 'Skill Demand' })).toBeVisible();
        await expect(page.getByText('Season summary')).toHaveCount(0);
        for (const p of body.priorities.items) await expect(priorities).toContainText(p.name);
        await expect(section().getByText('116 of 167')).toBeVisible();
        await expect(section().getByText('Possible priority', { exact: true })).toHaveCount(body.priorities.items.length);
        await expect(section().locator(t.mobile ? 'table' : 'ul.divide-y')).toHaveCount(0);
        await expectNoOverflow(page, '[data-testid="skill-demand"]');
        await shot(t, 'college-ready');

        await page.getByRole('button', { name: /Export CSV/ }).click();
        await expect(page.getByRole('menuitem')).toHaveCount(1);
        const menu = await page.getByRole('menu').boundingBox();
        expect(menu.x).toBeGreaterThanOrEqual(0);
        expect(menu.x + menu.width).toBeLessThanOrEqual(vp.width);
        await page.getByRole('button', { name: /Export CSV/ }).click();
        const csv = await exportSkills(page);
        expect(csv.map((r) => [r.Skill, +r.Postings, +r.Employers, +r.Students_recorded, r.Possible_priority])).toEqual(
          body.skills.map((s) => [s.name, s.postings, s.employers, s.students, s.priority ? 'Yes' : 'No']),
        );
        expect(csv.every((r) => r.Data_note == null)).toBe(true);
      });

      test('college withheld coverage and independent filters', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'college');
        await expect(page.getByTestId('skill-priorities')).toBeVisible({ timeout: 60_000 });
        await choose(page, 'Department', 'Mechanical');
        await expect(page.getByText("Student coverage isn’t shown")).toBeVisible();
        await expect(page.getByText('Branch filtering can’t be applied')).toBeVisible();
        await expect(section().getByText('Recorded by students')).toHaveCount(0);
        await expect(page.getByTestId('skill-priorities')).toHaveCount(0);
        await expectNoOverflow(page, '[data-testid="skill-demand"]');
        await shot(t, 'college-withheld', section());
        const csv = await exportSkills(page);
        expect(csv).toHaveLength(9);
        for (const r of csv) expect([r.Students_recorded, r.Students_with_skills, r.Coverage_pct, r.Possible_priority, r.Department]).toEqual(['', '', '', '', 'Mechanical']);

        await page.getByRole('button', { name: 'Reset filters' }).click();
        await expect(page.getByTestId('skill-priorities')).toBeVisible();
        await page.getByRole('checkbox', { name: 'Placement drives' }).click();
        await page.getByRole('checkbox', { name: 'Internships' }).click();
        await expect(page.getByText('Not enough postings yet')).toBeVisible();
        await expect(section().getByText('116 of 167')).toBeVisible();
        await shot(t, 'college-insufficient', section());
        await expect(page.getByRole('button', { name: /Export CSV/ })).toHaveCount(0);
        expect(t.calls.filter((c) => c === '/api/college/reports')).toEqual([]);
      });

      test('college Reports stays separate and links to Skill Demand', async ({ browser, baseURL }) => {
        t = await open(browser, baseURL, 'college', vp, collegeReply);
        const { page } = t;
        await page.goto(REPORTS_PAGE, { timeout: 90_000 });
        await expect(page.getByText('Season summary')).toBeVisible({ timeout: 60_000 });
        await expect(section()).toHaveCount(0);
        expect(t.calls.filter((c) => c.startsWith('/api/college/reports/skills'))).toEqual([]);
        if (!t.mobile) {
          await page.getByRole('button', { name: /Export CSV/ }).click();
          await expect(page.getByRole('menuitem')).toHaveCount(5);
          await page.getByRole('button', { name: /Export CSV/ }).click();
          await page.getByRole('link', { name: 'Skill Demand' }).click();
        } else {
          await page.locator('.dashboard-mobile-menu-toggle').click();
          await page.locator(`a[href="${DEMAND_PAGE}"]:visible`).first().click();
        }
        await expect(page).toHaveURL(/\/dashboard\/college\/skill-demand$/, { timeout: 60_000 });
        await expect(page.getByTestId('skill-priorities')).toBeVisible({ timeout: 60_000 });
        await page.goBack();
        await expect(page.getByText('Season summary')).toBeVisible();
        await expect(section()).toHaveCount(0);
      });

      test('college sparse coverage withholds priorities', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'college', () => fixture('college-sparse'));
        await expect(page.getByText(/fewer than half of these students/)).toBeVisible({ timeout: 60_000 });
        await expect(section().getByText('Recorded by students').first()).toBeVisible();
        await expectNoOverflow(page, '[data-testid="skill-demand"]');
        await shot(t, 'college-sparse', section());
        const csv = await exportSkills(page);
        expect(csv.every((r) => r.Possible_priority === '' && r.Coverage_pct !== '')).toBe(true);
      });

      test('college error and retry, long names', async ({ browser, baseURL }) => {
        const page = await go({ browser, baseURL }, 'college', () => ({ status: 503, error: 'Skill demand could not be loaded.' }));
        await expect(page.getByText('Skill demand could not be loaded', { exact: true })).toBeVisible({ timeout: 60_000 });
        const body = fixture('college-ready');
        body.skills[0].name = 'W'.repeat(60);
        body.priorities.items[0].name = 'W'.repeat(60);
        t.state.reply = () => body;
        await section().getByRole('button', { name: 'Try again' }).click();
        await expect(page.getByTestId('skill-priorities')).toBeVisible();
        await expectNoOverflow(page, '[data-testid="skill-demand"]');
      });
    });
  }
});
