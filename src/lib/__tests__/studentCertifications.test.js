/** @jest-environment node */
const {
  validateCertificationList,
  certificationRevision,
  sameCertificationPayload,
  monthToDate,
  rowToApi,
} = require('@/lib/studentCertifications');
const { BUILT_IN_CERTIFICATION_CATALOGUE } = require('@/lib/certificationCatalogue/builtIn');
const { sanitiseStoredCatalogue, applyCatalogueChange, studentCatalogueEntries } = require('@/lib/certificationCatalogue/rules');

const NOW = new Date('2026-12-24T00:00:00.000Z');

test('built-in catalogue has 61 starter entries with unique ids', () => {
  expect(BUILT_IN_CERTIFICATION_CATALOGUE).toHaveLength(61);
  const ids = BUILT_IN_CERTIFICATION_CATALOGUE.map((e) => e.id);
  expect(new Set(ids).size).toBe(61);
  for (const entry of BUILT_IN_CERTIFICATION_CATALOGUE) {
    expect(entry.name).toBeTruthy();
    expect(entry.issuer).toBeTruthy();
    expect(entry.description).toBeTruthy();
    expect(entry.source).toMatch(/^https:\/\//);
  }
});

test('official-name corrections are present, with the earlier names kept as aliases', () => {
  const byId = Object.fromEntries(BUILT_IN_CERTIFICATION_CATALOGUE.map((e) => [e.id, e]));
  expect(byId['google-cloud-digital-leader'].name).toBe('Cloud Digital Leader');
  expect(byId['google-cloud-digital-leader'].aliases).toContain('Google Cloud Digital Leader');
  expect(byId.tableau.name).toBe('Salesforce Certified Tableau Desktop Foundations');
  expect(byId.tableau.aliases).toContain('Tableau Desktop Specialist');
  expect(byId['oracle-java'].name).toBe('Oracle Certified Professional: Java SE 17 Developer');
  expect(byId.tally.name).toBe('TallyProfessional');
  expect(byId['six-sigma'].name).toBe('Certified Six Sigma Green Belt (CSSGB)');
  expect(byId.nptel.name).toBe('NPTEL Online Certification');
  expect(byId.pcap.name).toBe('PCAP – Certified Associate Python Programmer');
  expect(byId['salesforce-admin'].name).toBe('Salesforce Certified Platform Administrator');
  expect(byId.excel.name).toBe('Microsoft Office Specialist: Excel Associate (Microsoft 365 Apps)');
});

test('valid certification list is normalised', () => {
  const result = validateCertificationList(
    [{ name: '  AWS Certified Cloud Practitioner ', issuer: 'Amazon Web Services', issueMonth: '2025-04', expiryMonth: '2028-04', credentialUrl: 'https://aws.amazon.com/verification/example' }],
    { now: NOW },
  );
  expect(result.ok).toBe(true);
  expect(result.rows[0].name).toBe('AWS Certified Cloud Practitioner');
  expect(monthToDate('2025-04')).toBe('2025-04-01');
});

test.each([
  [[{ name: '' }], 'Enter a certification name.'],
  [[{ name: 'X', issueMonth: '2027-01' }], 'Use a month that is not in the future.'],
  [[{ name: 'X', issueMonth: '2025-06', expiryMonth: '2025-01' }], 'Expiry month cannot be before the issue month.'],
  [[{ name: 'X', credentialUrl: 'javascript:alert(1)' }], 'Enter a full http or https link.'],
  [Array.from({ length: 21 }, () => ({ name: 'X' })), 'You can save at most 20 certifications.'],
])('rejects invalid list %j', (input, error) => {
  const result = validateCertificationList(input, { now: NOW });
  expect(result.ok).toBe(false);
  expect(result.error).toBe(error);
});

test('revision and no-op compare', () => {
  expect(certificationRevision([])).toBe('empty');
  const rows = [{ updated_at: '2026-12-23T10:00:00.000Z' }, { updated_at: '2026-12-23T11:00:00.000Z' }];
  expect(certificationRevision(rows)).toBe('2:2026-12-23T11:00:00.000Z');
  const a = [{ id: '1', name: 'A', issuer: '', issueMonth: '', expiryMonth: '', credentialId: '', credentialUrl: '', description: '', catalogueEntryId: '' }];
  expect(sameCertificationPayload(a, a)).toBe(true);
  expect(rowToApi({ id: '1', name: 'A', issue_month: '2025-04' }).issueMonth).toBe('2025-04');
});

test('catalogue uses built-in when nothing is stored, and hides inactive student entries', () => {
  const clean = sanitiseStoredCatalogue(null);
  expect(clean.useBuiltIn).toBe(true);
  expect(clean.entries).toHaveLength(61);
  const hidden = studentCatalogueEntries(clean.entries.map((e, i) => (i === 0 ? { ...e, active: false } : e)));
  expect(hidden).toHaveLength(60);
});

test('catalogue add/edit/reset and restore missing starters', () => {
  const added = applyCatalogueChange(null, {
    op: 'add',
    entry: { name: 'Campus Safety Briefing', issuer: 'College', category: 'operations', aliases: [], description: 'Internal briefing.' },
  });
  expect(added.ok).toBe(true);
  expect(added.entries).toHaveLength(62);
  const without = added.entries.filter((e) => e.id !== 'aws-cloud-practitioner');
  const restored = applyCatalogueChange(without, { op: 'restore-missing-starters' });
  expect(restored.ok).toBe(true);
  expect(restored.entries.some((e) => e.id === 'aws-cloud-practitioner')).toBe(true);
  const reset = applyCatalogueChange(added.entries, { op: 'reset' });
  expect(reset.reset).toBe(true);
});
