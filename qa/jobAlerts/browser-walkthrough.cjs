/**
 * Instant Job Alerts browser walkthrough. Isolated only:
 *  - a throwaway database cloned from ph_isolated_ja_template (local embedded Postgres),
 *  - a local HTTP sink standing in for the email provider (nothing leaves this machine),
 *  - synthetic accounts with random in-memory passwords (no core account, no real mailbox).
 * Run: node qa/jobAlerts/browser-walkthrough.cjs   (needs a production build, PH_ISOLATED_TEST_DATABASE_URL set)
 * Screenshots go to ../_job-alerts-evidence/screenshots (outside the app repo).
 */
const http = require('http');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { randomBytes } = require('crypto');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const { chromium } = require('@playwright/test');
const { makeFixtures } = require('../../src/lib/jobAlerts/__tests__/helpers/fixtures.js');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(ROOT, '..', '_job-alerts-evidence', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const APP_PORT = 3120;
const SINK_PORT = 3121;
const BASE = `http://localhost:${APP_PORT}`;
const PG = { host: '127.0.0.1', port: 54329, user: 'postgres' };
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  -> ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pw = () => randomBytes(9).toString('base64url') + 'aA1!';

async function main() {
  const dbName = `ph_isolated_ja_wt_${Date.now().toString(36)}`;
  const admin = new Client({ ...PG, database: 'postgres' });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName} TEMPLATE ph_isolated_ja_template`);
  await admin.end();
  const db = new Client({ ...PG, database: dbName });
  await db.connect();
  const f = makeFixtures(db);

  // ---- seed -------------------------------------------------------------
  const passwords = {};
  const tenantId = await f.tenant('Walkthrough Campus');
  const otherTenant = await f.tenant('Other Campus');
  const college = await f.collegeAdmin(tenantId);
  const sa = await f.superAdmin();
  const emp = await f.employer({ tenantId });
  const mk = async (key, opts) => {
    const s = await f.student({ tenantId, ...opts, email: `${key}@sink-mail.dev` });
    return s;
  };
  const A = await mk('pilot.a', {});
  const B = await mk('pilot.b', { communicationEmail: 'someone.else@sink-mail.dev' });
  const C = await mk('nonpilot.c', {});
  const D = await mk('alumnus.d', { alumni: true });
  const E = await mk('legacy.e', { cv: 'none', resumeUrl: 'https://files.sink-mail.dev/old.pdf' });
  void otherTenant;
  const accounts = {
    super: (await db.query('SELECT email FROM users WHERE id=$1', [sa])).rows[0].email,
    college: (await db.query('SELECT email FROM users WHERE id=$1', [college])).rows[0].email,
    A: A.email, B: B.email, C: C.email, D: D.email, E: E.email,
  };
  const ids = { super: sa, college, A: A.userId, B: B.userId, C: C.userId, D: D.userId, E: E.userId };
  for (const k of Object.keys(accounts)) {
    passwords[k] = pw();
    await db.query('UPDATE users SET password_hash=$1 WHERE id=$2', [bcrypt.hashSync(passwords[k], 8), ids[k]]);
  }
  const NEXTAUTH_SECRET = randomBytes(24).toString('hex');

  // ---- sink -------------------------------------------------------------
  const sink = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let j = {};
      try { j = JSON.parse(body); } catch { /* ignore */ }
      sink.push({ url: req.url, to: (j.to || []).map((t) => t.email_address?.address), subject: j.subject, html: j.htmlbody || '', text: j.textbody || '' });
      res.writeHead(201, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ request_id: `sink-${sink.length}`, data: [{ message: 'OK' }] }));
    });
  });
  await new Promise((r) => server.listen(SINK_PORT, '127.0.0.1', r));

  // ---- app --------------------------------------------------------------
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    DATABASE_URL: `postgresql://postgres@127.0.0.1:54329/${dbName}`,
    NEXTAUTH_URL: BASE, NEXTAUTH_SECRET,
    ZEPTOMAIL_API_URL: `http://127.0.0.1:${SINK_PORT}/v1.1/email`,
    ZEPTOMAIL_API_KEY: 'Zoho-enczapikey fake-local-sink-key', ZEPTOMAIL_FROM_EMAIL: 'noreply@sink-mail.dev',
    JOB_ALERT_EMAIL_ISOLATED_TEST: '1', MAIL_QUEUE_WORKER: 'off',
    SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', SMTP_PASSWORD: '', SMTP_PORT: '', EMAIL_FROM: '', OUTBOUND_EMAIL_OVERRIDE: '',
    VERCEL_ENV: '', VERCEL: '',
  };
  const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(APP_PORT)], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let appLog = '';
  app.stdout.on('data', (d) => (appLog += d));
  app.stderr.on('data', (d) => (appLog += d));
  for (let i = 0; i < 60; i += 1) {
    try { const r = await fetch(`${BASE}/login`); if (r.ok) break; } catch { /* wait */ }
    await sleep(1000);
  }

  const browser = await chromium.launch();
  const { answerLoginCaptcha, waitForLoginPageSettled } = require('../answerLoginCaptcha');
  const newCtx = (mobile) => browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
  const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
  async function fillLogin(page, email, password) {
    await waitForLoginPageSettled(page);
    const form = page.locator('#login-form').first();
    await form.locator('#login-email').evaluate((el) => { el.readOnly = false; });
    await form.locator('#login-password').evaluate((el) => { el.readOnly = false; });
    await form.locator('#login-email').fill(email);
    await form.locator('#login-password').fill(password);
    await answerLoginCaptcha(page);
    await form.locator('#login-submit').click();
  }
  async function signIn(page, key, path0 = '/login') {
    await page.goto(`${BASE}${path0}`, { waitUntil: 'domcontentloaded' });
    await fillLogin(page, accounts[key], passwords[key]);
    await page.waitForURL(/\/dashboard\//, { timeout: 90000 });
  }
  const api = async (page, method, url, data) => {
    const r = await page.request.fetch(`${BASE}${url}`, { method, data, headers: { 'content-type': 'application/json' } });
    let j = null; try { j = await r.json(); } catch { /* none */ }
    return { status: r.status(), json: j };
  };

  try {
    // ---- Super Admin: tab, pilots, switch, mode ---------------------------
    const ctxS = await newCtx(false);
    const ps = await ctxS.newPage();
    await signIn(ps, 'super');
    await ps.goto(`${BASE}/dashboard/admin/settings`, { waitUntil: 'domcontentloaded' });
    await ps.getByRole('tab', { name: /job alerts/i }).click().catch(() => {});
    await sleep(1500);
    await shot(ps, '01-superadmin-job-alerts-initial-desktop');
    check('Super Admin Job alerts tab renders', (await ps.getByText(/job alerts/i).count()) > 0);

    check('set mode: in_app_and_email (before switch)', (await api(ps, 'PATCH', '/api/admin/job-alerts', { action: 'set_mode', tenantId, mode: 'in_app_and_email' })).status === 200);
    const sw = await api(ps, 'PATCH', '/api/admin/job-alerts', { action: 'set_email_switch', enabled: true });
    check('enable platform email switch (sink provider)', sw.status === 200, JSON.stringify(sw.json?.error || ''));
    for (const k of ['A', 'B', 'D']) {
      const r = await api(ps, 'PATCH', '/api/admin/job-alerts', { action: 'confirm_pilot', email: accounts[k] });
      check(`confirm pilot ${k}`, r.status === 200, JSON.stringify(r.json?.error || ''));
    }
    const bad = await api(ps, 'PATCH', '/api/admin/job-alerts', { action: 'confirm_pilot', email: 'x@example.test' });
    check('reserved address rejected as pilot', bad.status === 400);
    const four = await api(ps, 'PATCH', '/api/admin/job-alerts', { action: 'confirm_pilot', email: accounts.C });
    check('confirm C (3rd+1 would exceed) -> fourth rejected', four.status === 409, `status ${four.status}`);
    await ps.reload({ waitUntil: 'domcontentloaded' });
    await ps.getByRole('tab', { name: /job alerts/i }).click().catch(() => {});
    await sleep(1500);
    await shot(ps, '02-superadmin-job-alerts-configured-desktop');
    const m = await newCtx(true);
    const pm = await m.newPage();
    await signIn(pm, 'super');
    await pm.goto(`${BASE}/dashboard/admin/settings`, { waitUntil: 'domcontentloaded' });
    await sleep(1500);
    await pm.getByRole('tab', { name: /job alerts/i }).click().catch(() => {});
    await sleep(1200);
    await shot(pm, '03-superadmin-job-alerts-mobile');
    await m.close();

    // ---- students: opt in -------------------------------------------------
    const prefs = {};
    for (const k of ['A', 'B', 'D']) {
      const c = await newCtx(false);
      const p = await c.newPage();
      await signIn(p, k);
      prefs[k] = await api(p, 'PATCH', '/api/student/alert-preferences', { emailEnabled: true });
      if (k === 'A') {
        await p.goto(`${BASE}/dashboard/alerts`, { waitUntil: 'domcontentloaded' });
        await sleep(1500);
        await shot(p, '04-student-alerts-pilot-optin-desktop');
      }
      await c.close();
    }
    check('pilot students opted in', ['A', 'B', 'D'].every((k) => prefs[k].status === 200));
    const cc = await newCtx(false);
    const pc = await cc.newPage();
    await signIn(pc, 'C');
    const cPref = await api(pc, 'GET', '/api/student/alert-preferences');
    check('non-pilot student sees no email option', cPref.json?.pilotEligible === false, JSON.stringify(cPref.json));
    await cc.close();

    // ---- approve an internship, a job and a drive -------------------------
    const ctxC = await newCtx(false);
    const pcol = await ctxC.newPage();
    await signIn(pcol, 'college');
    const job1 = await f.posting({ employerId: emp.employerId, tenantId, jobType: 'internship', status: 'pending', title: 'Walkthrough internship' });
    const r1 = await api(pcol, 'PATCH', '/api/college/internships', { jobId: job1, action: 'approve' });
    check('college approves internship', r1.status === 200, JSON.stringify(r1.json).slice(0, 120));
    await sleep(6000);
    const dbg = await db.query(`SELECT u.email, a.outcome, a.reason FROM job_alert_email_attempts a JOIN users u ON u.id=a.user_id`);
    console.log('ATTEMPTS', JSON.stringify(dbg.rows));
    const dbg2 = await db.query(`SELECT status, skip_reason, context FROM mail_delivery_logs ORDER BY created_at`);
    console.log('LOGS', JSON.stringify(dbg2.rows));
    const toList = () => sink.map((s) => s.to.join(',')).sort();
    const sentTo = sink.flatMap((s) => s.to);
    check('sink: email to pilot A only for A', sentTo.includes(accounts.A));
    check('sink: pilot B (different communication email) is skipped, nothing sent to either address', !sentTo.includes(accounts.B) && !sentTo.includes('someone.else@sink-mail.dev'));
    check('sink: none to non-pilot C, alumnus D, legacy E', !sentTo.includes(accounts.C) && !sentTo.includes(accounts.D) && !sentTo.includes(accounts.E), toList().join(' | '));
    const first = sink[0];
    check('email body generic with /dashboard/alerts link and no job details', !!first && /\/dashboard\/alerts/.test(first.html) && !/Walkthrough internship/.test(first.html + first.text), first ? first.subject : 'no email');
    check('exactly 1 email for first approval (internship: A only)', sink.length === 1, `got ${sink.length}`);
    const notif = await db.query(`SELECT user_id FROM job_alert_deliveries d JOIN job_alert_events e ON e.id=d.event_id WHERE e.opportunity_id=$1`, [job1]).catch(() => ({ rows: [] }));
    check('in-app alerts created for eligible students', notif.rows.length >= 3, `rows ${notif.rows.length}`);

    const before = sink.length;
    const job2 = await f.posting({ employerId: emp.employerId, tenantId, jobType: 'full_time', status: 'pending', title: 'Walkthrough job' });
    check('college approves job', (await api(pcol, 'PATCH', '/api/college/jobs', { jobId: job2, action: 'approve' })).status === 200);
    await sleep(6000);
    const jobTo = sink.slice(before).flatMap((s) => s.to);
    check('second approval (job): A held by 24 h rule, alumnus D (pilot, jobs open to alumni) emailed once', sink.length === before + 1 && jobTo.join() === accounts.D, jobTo.join());

    // switch off then approve again
    await api(ps, 'PATCH', '/api/admin/job-alerts', { action: 'set_email_switch', enabled: false });
    await db.query(`DELETE FROM job_alert_email_attempts`);
    const job3 = await f.posting({ employerId: emp.employerId, tenantId, jobType: 'internship', status: 'pending', title: 'Walkthrough after switch off' });
    const n0 = sink.length;
    await api(pcol, 'PATCH', '/api/college/internships', { jobId: job3, action: 'approve' });
    await sleep(5000);
    check('switch off: approval sends no email', sink.length === n0);
    const inapp = await db.query(`SELECT COUNT(*)::int n FROM job_alert_deliveries d JOIN job_alert_events e ON e.id=d.event_id WHERE e.opportunity_id=$1`, [job3]);
    check('switch off: in-app alerts still created', inapp.rows[0].n >= 3, `n ${inapp.rows[0].n}`);

    // drive
    const drive = await f.drive({ tenantId, employerId: emp.employerId, status: 'requested', title: 'Walkthrough drive' });
    const rd = await api(pcol, 'PATCH', '/api/college/drives', { driveId: drive.id, action: 'approve' });
    check('college approves drive', rd.status === 200, JSON.stringify(rd.json).slice(0, 100));
    await sleep(3000);
    const dEv = await db.query(`SELECT status FROM job_alert_events WHERE opportunity_id=$1`, [drive.id]);
    check('drive produced an alert event', dEv.rowCount === 1, dEv.rows[0]?.status);

    // ---- student alerts page + bell ---------------------------------------
    const ca = await newCtx(false);
    const pa = await ca.newPage();
    await signIn(pa, 'A');
    await pa.goto(`${BASE}/dashboard/alerts`, { waitUntil: 'domcontentloaded' });
    await sleep(1500);
    await shot(pa, '05-student-alerts-list-desktop');
    check('alerts page lists an alert', (await pa.getByText(/internship|job|drive/i).count()) > 0);
    const cm = await newCtx(true);
    const pam = await cm.newPage();
    await signIn(pam, 'A');
    await pam.goto(`${BASE}/dashboard/alerts`, { waitUntil: 'domcontentloaded' });
    await sleep(1500);
    await shot(pam, '06-student-alerts-list-mobile');
    await cm.close();
    await ca.close();

    // ---- sign-in return flows --------------------------------------------
    const fresh = await newCtx(false);
    const pf = await fresh.newPage();
    await pf.goto(`${BASE}/dashboard/alerts`, { waitUntil: 'domcontentloaded' });
    await pf.waitForURL(/\/login/, { timeout: 30000 });
    check('signed out -> login keeps exact next', /next=%2Fdashboard%2Falerts/.test(pf.url()), pf.url());
    await fillLogin(pf, accounts.A, passwords.A);
    await pf.waitForURL(/\/dashboard\/alerts/, { timeout: 90000 });
    check('after sign-in returns to /dashboard/alerts', /\/dashboard\/alerts$/.test(new URL(pf.url()).pathname));
    await shot(pf, '07-return-after-signin-desktop');
    await fresh.close();

    const fm = await newCtx(true);
    const pfm = await fm.newPage();
    await pfm.goto(`${BASE}/dashboard/alerts`, { waitUntil: 'domcontentloaded' });
    await pfm.waitForURL(/\/login/, { timeout: 30000 });
    await fillLogin(pfm, accounts.A, passwords.A);
    await pfm.waitForURL(/\/dashboard\/alerts/, { timeout: 90000 });
    check('mobile: returns to /dashboard/alerts', true);
    await shot(pfm, '08-return-after-signin-mobile');
    await fm.close();

    for (const bad2 of ['/dashboard/alerts/x', '//evil.test', 'https://evil.test/', '/dashboard/student']) {
      const c = await newCtx(false);
      const p = await c.newPage();
      await p.goto(`${BASE}/login?next=${encodeURIComponent(bad2)}`, { waitUntil: 'domcontentloaded' });
      await fillLogin(p, accounts.A, passwords.A);
      await p.waitForURL(/\/dashboard\//, { timeout: 90000 });
      check(`malformed next ${bad2} ignored`, !/\/dashboard\/alerts$/.test(new URL(p.url()).pathname) && new URL(p.url()).origin === BASE, p.url());
      await c.close();
    }
    for (const role of ['college', 'super']) {
      const c = await newCtx(false);
      const p = await c.newPage();
      await p.goto(`${BASE}/login?next=${encodeURIComponent('/dashboard/alerts')}`, { waitUntil: 'domcontentloaded' });
      await fillLogin(p, accounts[role], passwords[role]);
      await p.waitForURL(/\/dashboard\//, { timeout: 90000 });
      check(`${role} with next=alerts lands on a valid page`, new URL(p.url()).origin === BASE, new URL(p.url()).pathname);
      await c.close();
    }

    // ---- no real mail ----------------------------------------------------
    const smtp = /smtp/i.test(appLog) && /ECONNREFUSED|connect/i.test(appLog);
    check('every email went to the local sink only (SMTP unused)', !smtp);
    check('job-alert emails all went to synthetic addresses', sink.filter((s) => /new alerts/.test(s.subject)).every((s) => s.to.every((t) => /@sink-mail\.dev$/.test(t))));
    await ctxS.close();
  } catch (e) {
    check('walkthrough completed without exception', false, String(e && e.stack || e).slice(0, 600));
  } finally {
    await browser.close().catch(() => {});
    app.kill();
    server.close();
    await db.end().catch(() => {});
    const a2 = new Client({ ...PG, database: 'postgres' });
    await a2.connect();
    await a2.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => {});
    await a2.end();
    fs.writeFileSync(path.join(OUT, '..', 'walkthrough-results.json'), JSON.stringify({ results, emails: sink.map((s) => ({ to: s.to, subject: s.subject })) }, null, 2));
    const failed = results.filter((r) => !r.ok);
    console.log(`\nWalkthrough: ${results.length - failed.length} of ${results.length} checks passed`);
    if (failed.length) fs.writeFileSync(path.join(OUT, '..', 'app-log-tail.txt'), appLog.slice(-6000));
    process.exit(failed.length ? 1 : 0);
  }
}
main().catch((e) => { console.error(e); process.exit(2); });
