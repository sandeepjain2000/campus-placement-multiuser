/**
 * Student certifications: validation and mapping. Client-safe except the SQL helpers at the bottom.
 */

export const STUDENT_CERTIFICATION_LIMITS = Object.freeze({
  maxRows: 20,
  nameMax: 200,
  issuerMax: 200,
  credentialIdMax: 100,
  credentialUrlMax: 500,
  descriptionMax: 2000,
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const CATALOGUE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const CERTIFICATION_MESSAGES = Object.freeze({
  unauthorized: 'Unauthorized',
  archived: 'Your student account has been archived. Contact your placement office if this is a mistake.',
  invalid: 'Please correct the highlighted certification fields.',
  tooMany: 'You can save at most 20 certifications.',
  conflict: 'These certifications were changed in another window. Reload and try again.',
  unavailable: 'Certifications are not available yet. Try again after the database update.',
  notFound: 'Student not found',
});

function trimTo(value, max) {
  if (value == null) return '';
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).replace(/\u0000/g, '').trim();
  if (text.length > max) return null;
  return text;
}

export function currentUtcMonth(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function monthToDate(month) {
  if (!month) return null;
  return `${month}-01`;
}

export function isUuid(value) {
  return UUID_RE.test(String(value || ''));
}

function monthProblem(month, { allowFutureYear = 2100, notAfter = null } = {}) {
  if (!month) return null;
  const match = MONTH_RE.exec(month);
  if (!match) return 'Use a month in YYYY-MM format.';
  const year = Number(match[1]);
  if (year < 1970) return `Use a year from 1970 to ${allowFutureYear}.`;
  if (notAfter && month > notAfter) return 'Use a month that is not in the future.';
  if (year > allowFutureYear) return `Use a year from 1970 to ${allowFutureYear}.`;
  return null;
}

function urlProblem(url) {
  if (!url) return null;
  if (url.length > STUDENT_CERTIFICATION_LIMITS.credentialUrlMax) {
    return `Use at most ${STUDENT_CERTIFICATION_LIMITS.credentialUrlMax} characters.`;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return 'Enter a full http or https link.';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'Enter a full http or https link.';
  return null;
}

export function emptyCertification() {
  return {
    id: '',
    name: '',
    issuer: '',
    issueMonth: '',
    expiryMonth: '',
    credentialId: '',
    credentialUrl: '',
    description: '',
    catalogueEntryId: '',
  };
}

/**
 * @returns {{ ok: true, rows: object[] } | { ok: false, error: string, fields?: object }}
 */
export function validateCertificationList(input, { now = new Date() } = {}) {
  if (!Array.isArray(input)) return { ok: false, error: CERTIFICATION_MESSAGES.invalid };
  if (input.length > STUDENT_CERTIFICATION_LIMITS.maxRows) {
    return { ok: false, error: CERTIFICATION_MESSAGES.tooMany };
  }
  const rows = [];
  const seenIds = new Set();
  const thisMonth = currentUtcMonth(now);
  for (let i = 0; i < input.length; i += 1) {
    const raw = input[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: CERTIFICATION_MESSAGES.invalid, fields: { [i]: 'Invalid certification.' } };
    }
    const name = trimTo(raw.name, STUDENT_CERTIFICATION_LIMITS.nameMax);
    if (!name) return { ok: false, error: 'Enter a certification name.', fields: { [`${i}.name`]: 'Enter a certification name.' } };
    const issuer = trimTo(raw.issuer, STUDENT_CERTIFICATION_LIMITS.issuerMax);
    if (issuer == null) return { ok: false, error: CERTIFICATION_MESSAGES.invalid, fields: { [`${i}.issuer`]: 'Issuing organisation is too long.' } };
    const issueMonth = trimTo(raw.issueMonth, 7);
    const expiryMonth = trimTo(raw.expiryMonth, 7);
    if (issueMonth == null || expiryMonth == null) return { ok: false, error: CERTIFICATION_MESSAGES.invalid };
    const issueErr = monthProblem(issueMonth, { allowFutureYear: Number(thisMonth.slice(0, 4)), notAfter: thisMonth });
    if (issueErr) return { ok: false, error: issueErr, fields: { [`${i}.issueMonth`]: issueErr } };
    const expiryErr = monthProblem(expiryMonth, { allowFutureYear: 2100 });
    if (expiryErr) return { ok: false, error: expiryErr, fields: { [`${i}.expiryMonth`]: expiryErr } };
    if (issueMonth && expiryMonth && expiryMonth < issueMonth) {
      return { ok: false, error: 'Expiry month cannot be before the issue month.', fields: { [`${i}.expiryMonth`]: 'Expiry month cannot be before the issue month.' } };
    }
    const credentialId = trimTo(raw.credentialId, STUDENT_CERTIFICATION_LIMITS.credentialIdMax);
    if (credentialId == null) return { ok: false, error: CERTIFICATION_MESSAGES.invalid, fields: { [`${i}.credentialId`]: 'Credential ID is too long.' } };
    const credentialUrl = trimTo(raw.credentialUrl, STUDENT_CERTIFICATION_LIMITS.credentialUrlMax);
    if (credentialUrl == null) return { ok: false, error: CERTIFICATION_MESSAGES.invalid, fields: { [`${i}.credentialUrl`]: 'Credential URL is too long.' } };
    const urlErr = urlProblem(credentialUrl);
    if (urlErr) return { ok: false, error: urlErr, fields: { [`${i}.credentialUrl`]: urlErr } };
    const description = raw.description == null ? '' : String(raw.description).replace(/\u0000/g, '');
    if (description.length > STUDENT_CERTIFICATION_LIMITS.descriptionMax) {
      return { ok: false, error: 'Description is too long.', fields: { [`${i}.description`]: 'Use at most 2,000 characters.' } };
    }
    const catalogueEntryId = trimTo(raw.catalogueEntryId, 80) || '';
    if (catalogueEntryId && (!CATALOGUE_ID_RE.test(catalogueEntryId) || catalogueEntryId.length > 80)) {
      return { ok: false, error: CERTIFICATION_MESSAGES.invalid, fields: { [`${i}.catalogueEntryId`]: 'Unknown catalogue entry.' } };
    }
    let id = '';
    if (raw.id) {
      if (!isUuid(raw.id)) return { ok: false, error: CERTIFICATION_MESSAGES.invalid };
      if (seenIds.has(raw.id)) return { ok: false, error: CERTIFICATION_MESSAGES.invalid };
      seenIds.add(raw.id);
      id = String(raw.id);
    }
    rows.push({
      id,
      name,
      issuer,
      issueMonth,
      expiryMonth,
      credentialId,
      credentialUrl,
      description: description.trim(),
      catalogueEntryId,
    });
  }
  return { ok: true, rows };
}

export function rowToApi(row) {
  return {
    id: row.id,
    name: row.name || '',
    issuer: row.issuer || '',
    issueMonth: row.issue_month || row.issueMonth || '',
    expiryMonth: row.expiry_month || row.expiryMonth || '',
    credentialId: row.credential_id || row.credentialId || '',
    credentialUrl: row.credential_url || row.credentialUrl || '',
    description: row.description || '',
    catalogueEntryId: row.catalogue_entry_id || row.catalogueEntryId || '',
  };
}

export function certificationRevision(rows) {
  if (!rows?.length) return 'empty';
  let latest = '';
  for (const row of rows) {
    const stamp = row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at || '');
    if (stamp > latest) latest = stamp;
  }
  return `${rows.length}:${latest || 'none'}`;
}

export function sameCertificationPayload(a, b) {
  const norm = (rows) =>
    (rows || []).map((row) => ({
      id: row.id || '',
      name: row.name || '',
      issuer: row.issuer || '',
      issueMonth: row.issueMonth || '',
      expiryMonth: row.expiryMonth || '',
      credentialId: row.credentialId || '',
      credentialUrl: row.credentialUrl || '',
      description: row.description || '',
      catalogueEntryId: row.catalogueEntryId || '',
    }));
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

export const CERTIFICATION_SELECT_SQL = `
SELECT id, name, issuer,
       to_char(issue_month, 'YYYY-MM') AS issue_month,
       to_char(expiry_month, 'YYYY-MM') AS expiry_month,
       credential_id, credential_url, description, catalogue_entry_id,
       sort_order, updated_at
FROM student_certifications
WHERE student_id = $1::uuid
ORDER BY sort_order ASC, created_at ASC`;
