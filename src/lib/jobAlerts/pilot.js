/**
 * Owner-confirmed pilot recipients (D16, requirements FR-37).
 *
 * `email_verified_at` is NOT evidence of mailbox ownership (college-created accounts get it at insert), so job-alert
 * email goes only to people a Super Admin has confirmed, matched by a one-way hash of the exact login address.
 * If the login address changes, the stored hash no longer matches and the confirmation stops applying.
 */
import { createHash } from 'crypto';
import { isBounceRiskOrDemoLoginAddress } from '@/lib/demoMailSafe';

/** The owner approved two or three existing genuine QA aliases for the initial pilot. */
export const MAX_PILOT_RECIPIENTS = 3;

/** One-way hash of the lower-cased login email. */
export function hashLoginEmail(email) {
  return createHash('sha256').update(String(email || '').trim().toLowerCase()).digest('hex');
}

/** a***@domain, so the screen shows which mailbox without printing it in full. */
export function maskEmail(email) {
  const s = String(email || '').trim();
  const at = s.indexOf('@');
  if (at < 1) return '';
  return `${s[0]}***${s.slice(at)}`;
}

const RESERVED_DOMAIN = /(^|\.)(test|invalid|localhost|example|local)$|(^|\.)example\.(com|org|net)$/i;

/**
 * Whether an address may be confirmed as a pilot recipient. Does not prove the mailbox is genuine: that is the
 * owner's confirmation, which is the point of the pilot.
 * @returns {{ ok: true } | { ok: false, error: string }}
 */
export function validatePilotAddress(email) {
  const s = String(email || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return { ok: false, error: 'Enter a valid email address.' };
  const domain = s.slice(s.lastIndexOf('@') + 1).toLowerCase();
  if (RESERVED_DOMAIN.test(domain)) return { ok: false, error: 'Test and reserved domains cannot be confirmed as pilot recipients.' };
  if (isBounceRiskOrDemoLoginAddress(s)) return { ok: false, error: 'Demo and known bounce addresses cannot be confirmed as pilot recipients.' };
  return { ok: true };
}
