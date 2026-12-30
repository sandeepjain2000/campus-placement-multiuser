import bcrypt from 'bcryptjs';
import { cleanPhone } from '@/lib/collegeOnboarding';
import { normalizeOrganizationName, organizationNameKey } from '@/lib/organizationNames';
import { normalizeUserEmail, roleAccountLabel } from '@/lib/userEmail';
import { getEmailValidationError, getPasswordValidationError, validateRegistration } from '@/lib/validators';
import { stripValidationErrorCode } from '@/lib/validationErrorCode';
import { parseContactName } from './names';
import { CATEGORY_LABELS } from './statuses';

const plain = (m) => stripValidationErrorCode(m || '');
const cut = (s) => String(s || '').slice(0, 500);
export const identityKey = (emailKey, collegeKey) => `${emailKey}\n${collegeKey}`;
const contentKey = (r, pw) => JSON.stringify([r.collegeKey, r.emailKey, r.contactName.replace(/\s+/g, ' '), cleanPhone(r.phone) || r.phone, pw]);

export function passwordProblem(password) {
  const err = plain(getPasswordValidationError(password));
  if (err) return err;
  if (bcrypt.truncates(String(password ?? ''))) return 'Password is longer than 72 bytes.';
  return '';
}

/** Field checks for one row. Name errors from validateRegistration are replaced by the bulk name rules. */
export function checkFields({ collegeName, contactName, email, phone }, password) {
  const college = normalizeOrganizationName(collegeName);
  const emailKey = normalizeUserEmail(email);
  const missing = [];
  if (!college) missing.push('college name');
  if (!emailKey) missing.push('email');
  if (!String(contactName || '').trim()) missing.push('contact name');
  if (!password) missing.push('password');
  if (missing.length) return { category: 'missing', message: `Missing: ${missing.join(', ')}.` };

  const emailErr = getEmailValidationError(emailKey);
  if (emailErr || emailKey.length > 255) return { category: 'invalid_email', message: plain(emailErr) || 'Email is too long.' };
  if (college.length > 255) return { category: 'invalid', message: 'College name is longer than 255 characters.' };
  const name = parseContactName(contactName);
  if (name.error) return { category: 'invalid', message: name.error };
  const rawPhone = String(phone || '').trim();
  const clean = rawPhone ? cleanPhone(rawPhone) : '';
  if (rawPhone && !clean) return { category: 'invalid', message: 'Enter a valid mobile number, such as 9876543210 or +919876543210.' };

  const { errors } = validateRegistration({ email: emailKey, password, phone: clean, role: 'college_admin', firstName: name.firstName, lastName: name.lastName });
  const other = Object.entries(errors).find(([k]) => k !== 'firstName' && k !== 'lastName');
  if (other) return { category: 'invalid', message: plain(other[1]) };
  const pwErr = passwordProblem(password);
  if (pwErr) return { category: 'invalid', message: pwErr };
  return { ok: true, collegeName: college, email: emailKey, phone: clean, firstName: name.firstName, lastName: name.lastName };
}

/** Steps that need only the file. `existing` is { emails: Set, colleges: Set, closedEmails: Set, closedColleges: Set }. */
export function validateRows(parsed, existing = {}) {
  const { passwords } = parsed;
  const has = (set, k) => Boolean(set && set.has(k));
  const rows = parsed.rows.map((src) => {
    const r = {
      rowNumber: src.rowNumber, collegeName: cut(src.collegeName), contactName: cut(src.contactName), email: cut(src.email),
      phone: cut(src.phone), status: cut(src.status), emailKey: cut(normalizeUserEmail(src.email)), collegeKey: cut(organizationNameKey(src.collegeName)),
      interested: src.status === 'Interested', category: null, message: '', warning: '', passwordStatus: null, requiresConfirmation: false,
    };
    if (src.malformed) return Object.assign(r, { category: 'invalid', message: 'This row has more cells than the header. Put values that contain commas in quotes.' });
    if (!r.interested) return Object.assign(r, { category: 'excluded', message: 'Status is not Interested.' });
    const pw = passwords.get(r.rowNumber) || '';
    r.passwordStatus = !pw ? 'missing' : passwordProblem(pw) ? 'invalid' : 'valid';
    if (pw && pw !== pw.trim()) r.warning = 'Password starts or ends with a space.';
    const res = checkFields(src, pw);
    if (!res.ok) Object.assign(r, { category: res.category, message: res.message });
    else r.phone = res.phone;
    return r;
  });

  // Group rows linked by email or college.
  const valid = rows.filter((r) => !r.category);
  const parent = new Map(valid.map((r) => [r, r]));
  const find = (r) => { while (parent.get(r) !== r) r = parent.get(r); return r; };
  const seen = new Map();
  for (const r of valid) {
    for (const k of [`e:${r.emailKey}`, `c:${r.collegeKey}`]) {
      if (seen.has(k)) parent.set(find(r), find(seen.get(k)));
      else seen.set(k, r);
    }
  }
  const groups = new Map();
  for (const r of valid) { const g = find(r); groups.set(g, [...(groups.get(g) || []), r]); }
  const key = (r) => contentKey(r, passwords.get(r.rowNumber));
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    if (new Set(g.map(key)).size > 1) {
      for (const r of g) Object.assign(r, { category: 'conflict', message: `Conflicts with row ${list(g.filter((o) => o !== r))} (same email or college). Correct the file.` });
    } else {
      for (const r of g.slice(1)) Object.assign(r, { category: 'duplicate', duplicateOf: g[0] });
    }
  }

  // Different colleges may share a password: the team hands passwords over separately.
  for (const r of rows) {
    if (!r.category) {
      if (has(existing.emails, r.emailKey)) {
        const role = existing.emailRoles?.get(r.emailKey);
        Object.assign(r, { category: 'already_registered', message: role ? `This email is already registered to a ${roleAccountLabel(role)}.` : 'This email is already registered in PlacementHub.' });
      }
      else if (has(existing.colleges, r.collegeKey)) Object.assign(r, { category: 'already_registered', message: 'A college with this name already exists in PlacementHub.' });
      else {
        r.category = 'eligible';
        if (has(existing.closedEmails, r.emailKey) || has(existing.closedColleges, r.collegeKey)) {
          r.requiresConfirmation = true;
          r.message = 'An earlier account for this college was deleted. Register this row on its own.';
        }
      }
    }
  }
  for (const r of rows) {
    if (r.category !== 'duplicate') continue;
    r.message = duplicateReason(r.duplicateOf);
    delete r.duplicateOf;
  }
  return rows;
}

function duplicateReason(orig) {
  const lead = `Duplicate of row ${orig.rowNumber}.`;
  if (orig.category === 'already_registered') return `${lead} ${orig.message}`;
  if (orig.requiresConfirmation) return `${lead} Only the original record can be registered, after its own confirmation.`;
  if (orig.category === 'eligible') return `${lead} Only the original record is eligible for registration.`;
  return `${lead} ${orig.message || 'The original row is not eligible for registration.'}`;
}

function list(rows) {
  const nums = rows.slice(0, 5).map((r) => r.rowNumber).join(', ');
  return rows.length > 5 ? `${nums} and ${rows.length - 5} more` : nums;
}

export function countRows(rows) {
  const categories = Object.fromEntries(Object.keys(CATEGORY_LABELS).map((k) => [k, 0]));
  for (const r of rows) categories[r.category] += 1;
  const interested = rows.filter((r) => r.interested).length;
  return { total: rows.length, interested, excluded: categories.excluded, categories };
}
