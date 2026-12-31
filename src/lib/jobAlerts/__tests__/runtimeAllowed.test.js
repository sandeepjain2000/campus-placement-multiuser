/**
 * Environment isolation (review issue 6, AC-31): local and Vercel share a database, so the runtime decides whether
 * job-alert EMAIL may run. No database needed.
 */
import { jobAlertEmailRuntimeAllowed } from '@/lib/jobAlerts/config';

const LOCAL_DB = 'postgresql://postgres@127.0.0.1:54329/ph_isolated_ja_abc123';
const SHARED_DB = 'postgresql://user:pw@aws-0-region.pooler.supabase.com:5432/postgres';

describe('jobAlertEmailRuntimeAllowed', () => {
  test('Vercel production only', () => {
    expect(jobAlertEmailRuntimeAllowed({ VERCEL_ENV: 'production' })).toBe(true);
    for (const env of ['preview', 'development', undefined, '', 'Production', 'prod']) {
      expect(jobAlertEmailRuntimeAllowed({ VERCEL_ENV: env })).toBe(false);
    }
  });

  test('local development and a local production build never send, even against the shared database', () => {
    expect(jobAlertEmailRuntimeAllowed({ NODE_ENV: 'development', DATABASE_URL: SHARED_DB })).toBe(false);
    expect(jobAlertEmailRuntimeAllowed({ NODE_ENV: 'production', DATABASE_URL: SHARED_DB })).toBe(false);
    expect(jobAlertEmailRuntimeAllowed({ NODE_ENV: 'production', DATABASE_URL: SHARED_DB, NEXTAUTH_URL: 'https://app.example.test' })).toBe(false);
  });

  test('the isolated-test exception needs the flag AND a local provider sink AND an isolated local database', () => {
    const ok = { JOB_ALERT_EMAIL_ISOLATED_TEST: '1', ZEPTOMAIL_API_URL: 'http://127.0.0.1:9001/', DATABASE_URL: LOCAL_DB };
    expect(jobAlertEmailRuntimeAllowed(ok)).toBe(true);
    expect(jobAlertEmailRuntimeAllowed({ ...ok, JOB_ALERT_EMAIL_ISOLATED_TEST: '0' })).toBe(false);
    expect(jobAlertEmailRuntimeAllowed({ ...ok, JOB_ALERT_EMAIL_ISOLATED_TEST: undefined })).toBe(false);
    // flag set but the provider URL is the real one
    expect(jobAlertEmailRuntimeAllowed({ ...ok, ZEPTOMAIL_API_URL: 'https://api.zeptomail.in/v1.1/email' })).toBe(false);
    expect(jobAlertEmailRuntimeAllowed({ ...ok, ZEPTOMAIL_API_URL: undefined })).toBe(false);
    // flag set but the database is the shared one
    expect(jobAlertEmailRuntimeAllowed({ ...ok, DATABASE_URL: SHARED_DB })).toBe(false);
    // local host but not an isolated database name
    expect(jobAlertEmailRuntimeAllowed({ ...ok, DATABASE_URL: 'postgresql://postgres@127.0.0.1:5432/postgres' })).toBe(false);
    expect(jobAlertEmailRuntimeAllowed({ ...ok, DATABASE_URL: 'postgresql://postgres@127.0.0.1:5432/campus_placement' })).toBe(false);
    // a look-alike host
    expect(jobAlertEmailRuntimeAllowed({ ...ok, ZEPTOMAIL_API_URL: 'http://127.0.0.1.evil.test/' })).toBe(false);
    expect(jobAlertEmailRuntimeAllowed({ ...ok, DATABASE_URL: 'postgresql://postgres@localhost.evil.test:5432/ph_isolated_x' })).toBe(false);
  });

  test('the flag cannot unlock email on a preview or development Vercel runtime that has a real provider', () => {
    expect(jobAlertEmailRuntimeAllowed({
      VERCEL_ENV: 'preview', JOB_ALERT_EMAIL_ISOLATED_TEST: '1',
      ZEPTOMAIL_API_URL: 'https://api.zeptomail.in/v1.1/email', DATABASE_URL: SHARED_DB,
    })).toBe(false);
  });

  test('garbage input is treated as not allowed', () => {
    expect(jobAlertEmailRuntimeAllowed({})).toBe(false);
    expect(jobAlertEmailRuntimeAllowed({ JOB_ALERT_EMAIL_ISOLATED_TEST: '1', ZEPTOMAIL_API_URL: 'not a url', DATABASE_URL: 'also not' })).toBe(false);
  });
});
