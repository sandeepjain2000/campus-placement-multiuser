/**
 * Certifications Entry — safe browser checks.
 * Genuine accounts only. Does not send mail. Does not apply migrations.
 * Saving is skipped while the shared database has no student_certifications table.
 */
const { test, expect } = require('@playwright/test');
const { answerLoginCaptcha } = require('../answerLoginCaptcha');
const { envOrEnvLocal } = require('../envLocalValue.cjs');
for (const key of ['QA_STUDENT_EMAIL', 'QA_ALUMNI_EMAIL', 'QA_COLLEGE_ADMIN_EMAIL', 'QA_EMPLOYER_EMAIL', 'QA_SUPER_ADMIN_EMAIL', 'QA_COMMITTEE_EMAIL']) {
  if (!process.env[key]) process.env[key] = envOrEnvLocal(key);
}
const { genuineAccount } = require('../genuineAccounts');

async function loginAs(page, email) {
  await page.goto(`/login?email=${encodeURIComponent(email)}`);
  await expect(page.locator('#login-form').locator('#login-email').first()).toHaveValue(email, { timeout: 15_000 });
  await answerLoginCaptcha(page);
  await page.locator('#login-form').locator('#login-submit').first().click();
  await page.waitForURL(/\/dashboard\//, { timeout: 15_000 });
}

test.describe('Certifications Entry', () => {
  test('student profile opens Certifications without loading them on Academics', async ({ page }) => {
    const certRequests = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/student/certifications')) certRequests.push(req.url());
    });
    await loginAs(page, genuineAccount('student'));
    await page.goto('/dashboard/student/profile');
    await expect(page.getByRole('tab', { name: 'Academics' })).toBeVisible({ timeout: 20_000 });
    expect(certRequests).toHaveLength(0);
    await page.getByRole('tab', { name: 'Certifications' }).click();
    await expect(page.getByText(/not independently verified/i)).toBeVisible();
    await expect(page.getByText(/Certificate files stay under Documents/i)).toBeVisible();
    const unavailable = page.getByText(/not available yet/i);
    const empty = page.getByText('No certifications added yet.');
    await expect(unavailable.or(empty)).toBeVisible({ timeout: 15_000 });
  });

  test('student menu no longer shows Certificates (Future); Completion Certificate stays', async ({ page }) => {
    await loginAs(page, genuineAccount('student'));
    await page.goto('/dashboard/student/profile');
    await expect(page.getByText('Completion Certificate (Future)')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Certificates (Future)')).toHaveCount(0);
  });

  test('alumni can open the Certifications tab', async ({ page }) => {
    await loginAs(page, genuineAccount('alumni'));
    await page.goto('/dashboard/student/profile');
    await page.getByRole('tab', { name: 'Certifications' }).click();
    await expect(page.getByText(/not independently verified/i)).toBeVisible();
  });

  test('super admin can open the certification catalogue tab', async ({ page }) => {
    await loginAs(page, genuineAccount('super_admin'));
    await page.goto('/dashboard/admin/settings');
    await page.getByRole('tab', { name: 'Certification catalogue' }).click();
    await expect(page.getByText('Certification catalogue').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Add certification' })).toBeVisible();
  });
});
