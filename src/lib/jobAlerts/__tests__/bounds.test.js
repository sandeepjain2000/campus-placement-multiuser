/**
 * Bounded delivery (review issue 5, AC-38). The worst-case timeline is an ESTIMATE; this test ties it to the real
 * `maxDuration` that the three college approval route files export, so changing one without the other fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  CLAIM_LOCK_TIMEOUT_MS, EMAIL_START_LIMIT_MS, PER_APPROVAL_EMAIL_CAP, PER_DAY_EMAIL_CAP, ROUTE_MAX_DURATION_S,
  SEND_HARD_CAP_MS, TIMELINE_MARGIN_MS, TIMELINE_MS, TOTAL_USAGE_CEILING, worstCaseMs,
} from '@/lib/jobAlerts/limits';

const root = path.join(__dirname, '../../../..');
const ROUTES = [
  'src/app/api/college/drives/route.js',
  'src/app/api/college/internships/route.js',
  'src/app/api/college/jobs/route.js',
];

describe('execution budget', () => {
  test('safeguard 1: all three approval routes export the same explicit maxDuration', () => {
    for (const rel of ROUTES) {
      const src = fs.readFileSync(path.join(root, rel), 'utf8');
      const m = /export const maxDuration = (\d+);/.exec(src);
      expect([rel, m && Number(m[1])]).toEqual([rel, ROUTE_MAX_DURATION_S]);
    }
  });

  test('every route that reaches the approval hooks is covered (no fourth caller exists)', () => {
    const callers = [];
    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) { if (ent.name !== 'node_modules' && ent.name !== '__tests__') walk(p); continue; }
        if (!/\.(js|jsx)$/.test(ent.name)) continue;
        const src = fs.readFileSync(p, 'utf8');
        if (/patchCollegeJobListingApproval\(|handleApproval\(/.test(src)) callers.push(path.relative(root, p).replace(/\\/g, '/'));
      }
    };
    walk(path.join(root, 'src/app'));
    expect(callers.sort()).toEqual([...ROUTES].sort());
  });

  test('the worst-case timeline plus the margin fits inside the route duration', () => {
    expect(worstCaseMs() + TIMELINE_MARGIN_MS).toBeLessThanOrEqual(ROUTE_MAX_DURATION_S * 1000);
    expect(TIMELINE_MS.startLimit).toBe(EMAIL_START_LIMIT_MS);
    expect(TIMELINE_MS.send).toBe(SEND_HARD_CAP_MS);
    expect(TIMELINE_MS.claim).toBe(CLAIM_LOCK_TIMEOUT_MS + 10_000);
    expect(worstCaseMs()).toBe(88_000);
  });

  test('the last send that can start still ends before the route is cut off, whatever the database waits are', () => {
    const lastStart = TIMELINE_MS.requestBeforeResponse + EMAIL_START_LIMIT_MS + TIMELINE_MS.claim;
    expect(lastStart + SEND_HARD_CAP_MS + TIMELINE_MS.settle).toBeLessThan(ROUTE_MAX_DURATION_S * 1000);
  });

  test('the route duration is within the documented Vercel limits for Hobby and Pro (300 s default and maximum on Hobby)', () => {
    expect(ROUTE_MAX_DURATION_S).toBeLessThanOrEqual(300);
  });

  test('the caps match the owner-approved pilot values', () => {
    expect(PER_APPROVAL_EMAIL_CAP).toBe(10);
    expect(PER_DAY_EMAIL_CAP).toBe(10);
    expect(TOTAL_USAGE_CEILING).toBe(15);
  });
});
