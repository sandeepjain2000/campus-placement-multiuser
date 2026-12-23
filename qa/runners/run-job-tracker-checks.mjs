/**
 * Job Tracker checks (Delta workbook sheet "06 Job Tracker", spec tasks 5.4 and 6.5).
 *
 * Runs only this feature's checks, not the full suites. Signs in with genuine accounts only
 * (QA_STUDENT_EMAIL, QA_ALUMNI_EMAIL, QA_EMPLOYER_EMAIL, QA_COLLEGE_ADMIN_EMAIL, password in
 * DEMO_SEED_PASSWORD). Default base is the local dev server (QA_BASE_URL to override).
 *
 * Safety:
 *  - Never submits an application: POSTs to the apply routes are aborted and reported as a failure.
 *  - Saves drafts only, and removes every draft this run created before it exits.
 *  - Sends no mail (saving and discarding drafts sends nothing).
 *
 * Writes qa/data/job_tracker_check_results.json. `npm run qa:job-tracker-update` copies it into the workbook.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { qaAccountPassword } from '../qaAccountPassword.js';

const require = createRequire(import.meta.url);
const { loginThroughUi } = require('../answerLoginCaptcha.js');
const { genuineAccount } = require('../genuineAccounts.js');

const BASE = (process.env.QA_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const OUT = path.join(process.cwd(), 'qa/data/job_tracker_check_results.json');
const SHOT_DIR = path.join(process.cwd(), 'qa/artifacts/job-tracker');
const PASSWORD = qaAccountPassword();
const ACCOUNTS = {
  student: genuineAccount('student'),
  alumni: genuineAccount('alumni'),
  employer: genuineAccount('employer'),
  college: genuineAccount('college_admin'),
};
const TRACKER = '/dashboard/student/tracker';
const BROWSE = {
  drives: '/dashboard/student/drives',
  internships: '/dashboard/student/internships',
  projects: '/dashboard/student/projects',
  hackathons: '/dashboard/student/hackathons',
  alumniJobs: '/dashboard/alumni/jobs',
};
const APPLY_ROUTES = /\/api\/student\/(applications|program-applications)(\?|$|\/)/;

const results = [];
const notes = [];
function record(id, status, actual, automation = 'Automated') {
  results.push({ id, status, actual: String(actual).slice(0, 900), automation, executedAt: new Date().toISOString() });
  console.log(`${status.padEnd(8)} ${id}  ${actual}`);
}

async function api(page, method, url) {
  try {
    return await apiOnce(page, method, url);
  } catch (e) {
    if (!/Execution context was destroyed/.test(String(e?.message))) throw e;
    await settle(page); // a redirect was still running; try once more
    return apiOnce(page, method, url);
  }
}

async function apiOnce(page, method, url) {
  return page.evaluate(
    async ({ method, url }) => {
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' } });
      let body = null;
      try {
        body = await r.json();
      } catch {
        body = null;
      }
      return { status: r.status, body };
    },
    { method, url },
  );
}

async function tracker(page) {
  const res = await api(page, 'GET', '/api/student/job-tracker');
  if (res.status !== 200) throw new Error(`job-tracker API ${res.status}`);
  return res.body;
}
const draftsOf = (t) => (t.items || []).filter((i) => i.kind === 'draft');

async function signIn(browser, email, viewport = { width: 1400, height: 900 }) {
  const context = await browser.newContext({ viewport });
  context.setDefaultTimeout(30_000); // a missing element fails the step instead of hanging the run
  const page = await context.newPage();
  const blockedSubmits = [];
  await page.route(APPLY_ROUTES, (route) => {
    if (route.request().method() === 'GET') return route.continue();
    blockedSubmits.push(`${route.request().method()} ${route.request().url()}`);
    return route.abort();
  });
  await loginThroughUi(page, BASE, email, PASSWORD);
  await settle(page); // the post-login redirect must finish before page.evaluate calls
  return { context, page, blockedSubmits };
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 45_000 }).catch(() => {});
  await page.waitForTimeout(800);
}

async function openTracker(page) {
  await page.goto(BASE + TRACKER, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Job Tracker' }).waitFor({ timeout: 60_000 });
  await settle(page);
}

async function tabLabels(page) {
  return page.getByRole('tab').allInnerTexts();
}

/** First enabled "Apply" row on a browse page, or null with the reason. */
async function findApplyRow(page, href, preferTitle) {
  await page.goto(BASE + href, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const rows = page.locator('tbody tr');
  const n = await rows.count();
  let pick = null;
  for (let i = 0; i < n; i += 1) {
    const row = rows.nth(i);
    const btn = row.getByRole('button', { name: /^Apply$/ });
    if ((await btn.count()) === 0 || !(await btn.first().isEnabled())) continue;
    const text = (await row.innerText()).replace(/\s+/g, ' ');
    if (!pick || (preferTitle && text.includes(preferTitle))) pick = { row, text };
    if (preferTitle && text.includes(preferTitle)) break;
  }
  if (pick) return pick;
  const main = (await page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ');
  return { none: main.slice(0, 220) || 'no rows' };
}

function dialog(page) {
  return page.getByRole('dialog');
}

async function selectedCvLabel(page) {
  const checked = dialog(page).locator('[role="radio"][aria-checked="true"], [role="radio"][data-checked]');
  if ((await checked.count()) === 0) return '';
  return (await checked.first().locator('xpath=ancestor::label[1]').innerText()).replace(/\s+/g, ' ').trim();
}

async function waitToast(page, re, timeout = 15_000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const body = await page.locator('body').innerText().catch(() => '');
    const hit = body.split('\n').find((l) => re.test(l));
    if (hit) return hit.trim();
    await page.waitForTimeout(300);
  }
  return '';
}

async function counts(page, url) {
  const r = await api(page, 'GET', url);
  if (r.status !== 200) return { status: r.status };
  const b = r.body || {};
  const list = Array.isArray(b) ? b : b.applications || b.notifications || b.items || b.rows || [];
  return { status: 200, n: list.length, unread: b.unreadCount };
}

async function main() {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const created = new Set();
  let stu;
  let jt001Student = null;
  try {
    // ---------- Student (alias2) ----------
    stu = await signIn(browser, ACCOUNTS.student);
    const { page } = stu;
    const before = await tracker(page);
    const preDraftIds = new Set(draftsOf(before).map((d) => d.draft?.id || d.id));
    const totalApps = (before.items || []).filter((i) => i.kind !== 'draft').length;
    notes.push(`student ${ACCOUNTS.student}: ${totalApps} applications, ${preDraftIds.size} drafts before the run`);

    // JT-001 (student): role home, My Applications card, first entry
    await page.goto(`${BASE}/dashboard/student`, { waitUntil: 'domcontentloaded' });
    await settle(page);
    const firstLink = async (p) =>
      p.evaluate(() => {
        const card = [...document.querySelectorAll('[data-slot="card"]')].find((c) =>
          /^My Applications$/.test((c.querySelector('[data-slot="card-title"]')?.textContent || '').trim()),
        );
        const a = card?.querySelector('a[href]');
        return a ? { text: a.textContent.trim(), href: a.getAttribute('href') } : null;
      });
    const stuFirst = await firstLink(page);

    // New student: empty states on every tab (only meaningful when the account has no rows)
    await openTracker(page);
    const emptyChecks = [];
    if ((before.items || []).length === 0) {
      for (const [tab, title] of [
        ['Active', 'No active applications'],
        ['Incomplete', 'No saved drafts'],
        ['Outcomes', 'No outcomes yet'],
        ['Withdrawn', 'Nothing withdrawn'],
      ]) {
        await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
        const shown = await page.getByText(title, { exact: true }).isVisible().catch(() => false);
        emptyChecks.push(`${tab}: ${shown ? title : 'MISSING'}`);
      }
      const cta = await page.getByRole('link', { name: 'Browse drives' }).count();
      emptyChecks.push(`Needs your action disabled=${await page.getByRole('button', { name: /Needs your action/ }).isDisabled()}`);
      emptyChecks.push(`CTA Browse drives=${cta > 0}`);
    }

    // JT-007: open Apply, close it, nothing saved
    const target = await findApplyRow(page, BROWSE.internships, 'Data Analyst Intern');
    let jt007 = null;
    let jt008 = null;
    let jt009 = null;
    let draftTitle = '';
    if (target.none) {
      jt007 = ['Blocked', `No internship with an enabled Apply for this student: ${target.none}`];
    } else {
      draftTitle = (target.text.match(/Brightpath Labs \(Testing\)\s+(.*?Intern)/) || [])[1] || target.text.slice(0, 60);
      const posts = [];
      const onReq = (r) => {
        if (r.method() === 'POST' && r.url().includes('/api/student/application-drafts')) posts.push(r.url());
      };
      page.on('request', onReq);
      await target.row.getByRole('button', { name: /^Apply$/ }).click();
      await dialog(page).waitFor({ timeout: 20_000 });
      await settle(page);
      await dialog(page).getByRole('button', { name: 'Cancel' }).click();
      await dialog(page).waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {});
      await target.row.getByRole('button', { name: /^Apply$/ }).click();
      await dialog(page).waitFor({ timeout: 20_000 });
      await page.keyboard.press('Escape');
      await dialog(page).waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {});
      page.off('request', onReq);
      const after = await tracker(page);
      const newDrafts = draftsOf(after).filter((d) => !preDraftIds.has(d.draft?.id || d.id));
      jt007 =
        posts.length === 0 && newDrafts.length === 0
          ? ['Pass', `"${draftTitle}": opened Apply and closed it twice (Cancel, then Escape). No draft request sent; drafts unchanged (${draftsOf(after).length}).`]
          : ['Fail', `Draft requests=${posts.length}; new drafts=${newDrafts.length}`];

      // JT-009 baseline: employer applications and notifications, college notifications
      const emp = await signIn(browser, ACCOUNTS.employer);
      const col = await signIn(browser, ACCOUNTS.college);
      const empAppsBefore = await counts(emp.page, '/api/employer/applications');
      const empNotesBefore = await counts(emp.page, '/api/notifications');
      const colNotesBefore = await counts(col.page, '/api/notifications');

      // JT-008: Save draft twice on the same listing -> one draft
      await page.goto(BASE + BROWSE.internships, { waitUntil: 'domcontentloaded' });
      await settle(page);
      const row = (await findApplyRow(page, BROWSE.internships, draftTitle)).row;
      const toasts = [];
      for (let k = 0; k < 2; k += 1) {
        await row.getByRole('button', { name: /^Apply$/ }).click();
        await dialog(page).waitFor({ timeout: 20_000 });
        await settle(page);
        const cv = await selectedCvLabel(page);
        await dialog(page).getByRole('button', { name: 'Save draft' }).click();
        toasts.push(`${await waitToast(page, /Draft saved/)} [CV: ${cv || 'none selected'}]`);
        await dialog(page).waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {});
        if (await dialog(page).isVisible().catch(() => false)) await page.keyboard.press('Escape');
        await page.waitForTimeout(600);
      }
      const afterSave = await tracker(page);
      const mine = draftsOf(afterSave).filter((d) => !preDraftIds.has(d.draft?.id || d.id));
      mine.forEach((d) => created.add(d.draft?.id || d.id));
      const sameListing = mine.filter((d) => d.title === draftTitle);
      jt008 = [
        sameListing.length === 1 && toasts.every((t) => t.includes('Draft saved')) ? 'Pass' : 'Fail',
        `Internships, "${draftTitle}": saved twice. Toasts: ${toasts.join(' | ')}. Drafts for this listing: ${sameListing.length}; Incomplete count from API: ${afterSave.counts?.incomplete}.`,
      ];

      const empAppsAfter = await counts(emp.page, '/api/employer/applications');
      const empNotesAfter = await counts(emp.page, '/api/notifications');
      const colNotesAfter = await counts(col.page, '/api/notifications');
      const same = (a, b) => a.status === 200 && b.status === 200 && a.n === b.n && a.unread === b.unread;
      jt009 = [
        same(empAppsBefore, empAppsAfter) && same(empNotesBefore, empNotesAfter) && same(colNotesBefore, colNotesAfter)
          ? 'Pass'
          : 'Fail',
        `Before/after saving: employer applications ${empAppsBefore.n}->${empAppsAfter.n}; employer alerts ${empNotesBefore.n}->${empNotesAfter.n} (unread ${empNotesBefore.unread}->${empNotesAfter.unread}); college alerts ${colNotesBefore.n}->${colNotesAfter.n} (unread ${colNotesBefore.unread}->${colNotesAfter.unread}).`,
      ];
      await emp.context.close();
      await col.context.close();
    }
    record('TC-JT-007', ...jt007);
    if (jt008) record('TC-JT-008', jt008[0], `${jt008[1]} Not exercised: Drives, Projects, Hackathons (no posting for this campus) and Browse Alumni Jobs (see TC-JT-003).`);
    else record('TC-JT-008', 'Blocked', 'No internship to save a draft on.');
    if (jt009) record('TC-JT-009', ...jt009);
    else record('TC-JT-009', 'Blocked', 'No draft was saved.');

    // Drafts-only student view, then Resume, layout, keyboard, Discard
    await openTracker(page);
    const tabsDraft = await tabLabels(page);
    await page.getByRole('tab', { name: /^Incomplete/ }).click();
    await page.waitForTimeout(500);
    const draftRow = page.locator('tbody tr').filter({ hasText: draftTitle });
    if (draftTitle) await draftRow.first().waitFor({ timeout: 20_000 }).catch(() => {}); // rows load after the tab switch
    const hasRow = draftTitle && (await draftRow.count()) > 0;
    const rowText = hasRow ? (await draftRow.first().innerText()).replace(/\s+/g, ' ') : '';
    await page.screenshot({ path: path.join(SHOT_DIR, 'incomplete-desktop.png'), fullPage: true });

    // JT-010: Resume reopens with the saved CV (internship drafts carry the CV only)
    if (hasRow) {
      const savedCvId = draftsOf(await tracker(page)).find((d) => d.title === draftTitle)?.draft?.cvId || '';
      await draftRow.first().getByRole('button', { name: 'Resume' }).click();
      await dialog(page).waitFor({ timeout: 20_000 });
      await settle(page);
      const dTitle = (await dialog(page).locator('h2, [id="student-apply-cv-modal-title"]').first().innerText()).trim();
      const cv = await selectedCvLabel(page);
      const submitEnabled = await dialog(page).getByRole('button', { name: 'Submit application' }).isEnabled();
      const checkedValue = await dialog(page)
        .locator('[role="radio"][aria-checked="true"]')
        .first()
        .getAttribute('value')
        .catch(() => null);
      await dialog(page).getByRole('button', { name: 'Cancel' }).click();
      await dialog(page).waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {});
      const stillOne = draftsOf(await tracker(page)).filter((d) => d.title === draftTitle).length;
      const cvOk = Boolean(cv) && (!checkedValue || !savedCvId || checkedValue === savedCvId);
      record(
        'TC-JT-010',
        'Blocked',
        `Resume part ${cvOk && stillOne === 1 ? 'passed' : 'FAILED'}: dialog "${dTitle}" opened with CV "${cv}" selected; Submit application enabled=${submitEnabled}; closing kept the draft (${stillOne}). Submit not run: it would apply alias2 to a demo internship (keep-list data) and send a confirmation email. Needs the owner's OK or a ZZ-QA posting. Drive location not checked (no drive for this campus).`,
      );
    } else {
      record('TC-JT-010', 'Blocked', 'No draft row to resume.');
    }

    // JT-013: 375 px width and keyboard
    if (hasRow) {
      await page.setViewportSize({ width: 375, height: 812 });
      await openTracker(page);
      await page.getByRole('tab', { name: /^Incomplete/ }).click();
      await page.waitForTimeout(600);
      const layout = await page.evaluate(() => {
        const doc = document.documentElement;
        const td = document.querySelector('tbody tr td[data-label="Status"]');
        const badges = [...document.querySelectorAll('tbody td[data-label="Status"]')].map((c) => c.innerText.trim());
        const btns = [...document.querySelectorAll('tbody button')].map((b) => {
          const r = b.getBoundingClientRect();
          return { t: b.innerText.trim(), inView: r.left >= 0 && r.right <= window.innerWidth + 1 };
        });
        return {
          overflow: doc.scrollWidth - doc.clientWidth,
          tdDisplay: td ? getComputedStyle(td).display : null,
          statusTexts: badges,
          btns,
        };
      });
      await page.screenshot({ path: path.join(SHOT_DIR, 'incomplete-375.png'), fullPage: true });
      await page.setViewportSize({ width: 1400, height: 900 });
      await openTracker(page);
      await page.getByRole('tab', { name: /^Incomplete/ }).click();
      await page.waitForTimeout(400);
      await page.locator('h1').click();
      const reached = [];
      for (let k = 0; k < 40; k += 1) {
        await page.keyboard.press('Tab');
        const f = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return '';
          const role = el.getAttribute('role') || el.tagName.toLowerCase();
          const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ');
          return `${role}:${name.slice(0, 40)}`;
        });
        if (f) reached.push(f);
      }
      const seen = (re) => reached.some((r) => re.test(r));
      const want = {
        tabs: seen(/^tab:(Active|Incomplete)/),
        search: seen(/^input:.*search/i),
        resume: seen(/^button:Resume/),
        discard: seen(/^button:Discard/),
      };
      const statusOk = layout.statusTexts.length > 0 && layout.statusTexts.every((t) => t.length > 0);
      const btnsOk = layout.btns.every((b) => b.inView);
      const ok = layout.overflow <= 1 && statusOk && btnsOk && Object.values(want).every(Boolean);
      record(
        'TC-JT-013',
        ok ? 'Pass' : 'Fail',
        `375 px: horizontal overflow ${layout.overflow}px; cell display "${layout.tdDisplay}"; Status text "${layout.statusTexts.join(' / ')}"; row buttons in view ${btnsOk}. Keyboard (Tab from the heading) reached tabs=${want.tabs}, search=${want.search}, Resume=${want.resume}, Discard=${want.discard}. Focus order: ${[...new Set(reached)].slice(0, 12).join(' > ')}. Screenshots: qa/artifacts/job-tracker/.`,
      );
    } else {
      record('TC-JT-013', 'Blocked', 'No draft row to check.');
    }

    // JT-012: Discard asks first; Cancel keeps it, confirm removes it
    if (hasRow) {
      await openTracker(page);
      await page.getByRole('tab', { name: /^Incomplete/ }).click();
      await page.waitForTimeout(400);
      const row = page.locator('tbody tr').filter({ hasText: draftTitle }).first();
      await row.getByRole('button', { name: 'Discard' }).click();
      const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog'));
      await confirm.first().waitFor({ timeout: 10_000 });
      const confirmText = (await confirm.first().innerText()).replace(/\s+/g, ' ');
      await confirm.first().getByRole('button', { name: 'Cancel' }).click();
      await page.waitForTimeout(500);
      const keptAfterCancel = draftsOf(await tracker(page)).filter((d) => d.title === draftTitle).length;
      await row.getByRole('button', { name: 'Discard' }).click();
      await confirm.first().waitFor({ timeout: 10_000 });
      await confirm.first().getByRole('button', { name: 'Discard draft' }).click();
      const toast = await waitToast(page, /Draft discarded/);
      await page.waitForTimeout(800);
      const after = await tracker(page);
      const left = draftsOf(after).filter((d) => d.title === draftTitle).length;
      const tabsAfter = await tabLabels(page);
      if (left === 0) created.clear();
      record(
        'TC-JT-012',
        keptAfterCancel === 1 && left === 0 && toast ? 'Pass' : 'Fail',
        `Confirm: "${confirmText.slice(0, 160)}". Cancel kept the draft (${keptAfterCancel}). Discard draft: toast "${toast}"; drafts for the listing ${left}; tabs ${tabsAfter.join(' / ')}.`,
      );
    } else {
      record('TC-JT-012', 'Blocked', 'No draft row to discard.');
    }

    // Matrix rows for spec 6.5
    notes.push(`new student (no rows): ${emptyChecks.join('; ') || 'not applicable, account has rows'}`);
    notes.push(`drafts only: tabs ${tabsDraft.join(' / ')}; draft row "${rowText.slice(0, 160)}"`);
    if (stu.blockedSubmits.length) notes.push(`BLOCKED SUBMIT ATTEMPTS: ${stu.blockedSubmits.join(', ')}`);

    // JT-002 / 004 / 005 / 006 / 011 need applications, offers, withdrawals or a closed listing
    const noApps = totalApps === 0;
    const needs = 'alias2 has no applications; creating one means applying to a demo internship (keep-list data, sends a confirmation email). Needs the owner\'s OK or a ZZ-QA posting.';
    if (noApps) {
      record('TC-JT-002', 'Blocked', needs);
      record('TC-JT-004', 'Blocked', `Needs an application with a pending offer. ${needs}`);
      record('TC-JT-005', 'Blocked', `Needs a pending offer past its deadline. ${needs}`);
      record('TC-JT-006', 'Blocked', `Needs withdrawn applications. ${needs}`);
    }
    record('TC-JT-011', 'Blocked', 'Needs a draft on a listing that then closes. The only closed listings are demo data (closed duplicates, no draft); closing an open one changes keep-list data.');

    // JT-001 student result is combined with the alumnus below
    jt001Student = stuFirst;
    await stu.context.close();
    stu = null;

    // ---------- Alumnus (alias3) ----------
    console.log('… alumnus checks');
    const alu = await signIn(browser, ACCOUNTS.alumni);
    await alu.page.goto(`${BASE}/dashboard/student`, { waitUntil: 'domcontentloaded' });
    await settle(alu.page);
    const aluFirst = await firstLink(alu.page);
    let aluOpens = false;
    if (aluFirst?.href === TRACKER) {
      await alu.page.locator(`a[href="${TRACKER}"]`).first().click();
      await alu.page.waitForURL(/\/dashboard\/student\/tracker/, { timeout: 30_000 }).catch(() => {});
      aluOpens = await alu.page.getByRole('heading', { name: 'Job Tracker' }).isVisible({ timeout: 30_000 }).catch(() => false);
    }
    const aluT = await tracker(alu.page);
    await openTracker(alu.page);
    const aluCta = await alu.page.getByRole('link', { name: 'Browse alumni jobs' }).count();
    const okFirst = (f) => f && f.text === 'Job Tracker' && f.href === TRACKER;
    record(
      'TC-JT-001',
      okFirst(jt001Student) && okFirst(aluFirst) && aluOpens ? 'Pass' : 'Fail',
      `Home, My Applications card, first entry: student "${jt001Student?.text}" -> ${jt001Student?.href}; alumnus "${aluFirst?.text}" -> ${aluFirst?.href}; clicking it opens the Job Tracker page=${aluOpens}.`,
    );
    const aluApps = (aluT.items || []).filter((i) => i.kind !== 'draft');
    if (aluApps.length === 0) {
      await alu.page.goto(BASE + BROWSE.alumniJobs, { waitUntil: 'domcontentloaded' });
      await settle(alu.page);
      const gate = (await alu.page.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
      record(
        'TC-JT-003',
        'Blocked',
        `Alumnus has no applications (audience "${aluT.audience}", empty-state link "Browse alumni jobs" shown=${aluCta > 0}). Browse Alumni Jobs is gated: "${gate}". Needs a CV on alias3 and an alumni job to apply to (owner's OK).`,
      );
    } else {
      const bad = aluApps.filter((i) => !['full_time', 'contract', 'job'].includes(String(i.openingType)));
      record('TC-JT-003', bad.length ? 'Fail' : 'Pass', `Alumnus rows: ${aluApps.map((i) => i.openingType).join(', ')}`);
    }
    notes.push(`alumnus ${ACCOUNTS.alumni}: audience ${aluT.audience}, ${aluApps.length} applications`);
    await alu.context.close();
  } catch (e) {
    notes.push(`RUN STOPPED EARLY: ${String(e?.message || e).split('\n')[0]}`);
    process.exitCode = 1;
  } finally {
    // Remove any draft this run created, even after a failure.
    if (created.size) {
      const ctx = stu || (await signIn(browser, ACCOUNTS.student));
      for (const id of created) {
        const r = await api(ctx.page, 'DELETE', `/api/student/application-drafts/${id}`);
        notes.push(`cleanup: deleted draft ${id} (${r.status})`);
      }
    }
    await browser.close();
  }

  const summary = results.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {});
  fs.writeFileSync(
    OUT,
    `${JSON.stringify({ baseUrl: BASE, executedAt: new Date().toISOString(), summary, notes, results }, null, 2)}\n`,
  );
  console.log('\nNotes:\n - ' + notes.join('\n - '));
  console.log('Summary:', summary, '->', path.relative(process.cwd(), OUT));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
