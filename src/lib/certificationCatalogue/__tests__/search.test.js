import { rankCertificationCatalogue, scoreCertificationMatch } from '@/lib/certificationCatalogue/search';
import { builtInEntries, studentCatalogueEntries } from '@/lib/certificationCatalogue/rules';

const catalogue = studentCatalogueEntries(builtInEntries());

function namesFor(query) {
  return rankCertificationCatalogue(catalogue, query).map((entry) => entry.name);
}

test('short query Da prefers Data names and ignores incidental Fundamentals matches', () => {
  const names = namesFor('Da');
  expect(names.some((name) => /data/i.test(name))).toBe(true);
  expect(names).not.toContain('Microsoft Certified: Azure Fundamentals');
  expect(names).not.toContain('Microsoft Certified: Azure AI Fundamentals');
  expect(names).not.toContain('Certified Kubernetes Administrator (CKA)');
  expect(names).not.toContain('Salesforce Certified Tableau Desktop Foundations');
});

test('exact alias AZ-900 ranks Azure Fundamentals first', () => {
  expect(namesFor('AZ-900')[0]).toBe('Microsoft Certified: Azure Fundamentals');
});

test('prefix aws returns AWS certifications first', () => {
  const names = namesFor('aws');
  expect(names.length).toBeGreaterThan(0);
  expect(names.every((name) => /aws/i.test(name))).toBe(true);
});

test('empty query returns no suggestions', () => {
  expect(rankCertificationCatalogue(catalogue, '   ')).toEqual([]);
});

test('longer incidental-safe substring can still match Azure', () => {
  expect(scoreCertificationMatch({ name: 'Microsoft Certified: Azure Fundamentals', issuer: 'Microsoft', aliases: [] }, 'zure')).toBeGreaterThan(0);
});
