/**
 * Task S.1: alumni job salary is stored as annual CTC, so every label for it says per year.
 * Internship stipend is genuinely monthly and keeps "/mo". Labels only: the numbers are not changed.
 */
import { buildSingleStudentOpportunityCsvPayload, buildStudentOpportunityCsvPayload } from '@/lib/studentOpportunityCsvExport';
import { formatOpportunityEmailBlock } from '@/lib/studentOpportunityEmail';

const row = { id: 'j1', title: 'Engineer', companyName: 'Acme', salaryMin: 1200000, salaryMax: 1800000 };

describe('alumni job pay labels (annual)', () => {
  it('list CSV headers say INR/yr for jobs and INR/mo for internships', () => {
    const job = buildStudentOpportunityCsvPayload([row], { kind: 'job' });
    expect(job.headers).toEqual(expect.arrayContaining(['Salary Min (INR/yr)', 'Salary Max (INR/yr)']));
    expect(job.headers.join('|')).not.toMatch(/\/mo/);
    const intern = buildStudentOpportunityCsvPayload([row], { kind: 'internship' });
    expect(intern.headers).toEqual(expect.arrayContaining(['Salary Min (INR/mo)', 'Salary Max (INR/mo)']));
  });

  it('single-job CSV labels say INR/yr for jobs and INR/mo for internships', () => {
    const job = buildSingleStudentOpportunityCsvPayload(row, { kind: 'job' });
    const labels = job.rows.map((r) => r[0]);
    expect(labels).toEqual(expect.arrayContaining(['Salary Min (INR/yr)', 'Salary Max (INR/yr)']));
    expect(labels.join('|')).not.toMatch(/\/mo/);
    const intern = buildSingleStudentOpportunityCsvPayload(row, { kind: 'internship' });
    expect(intern.rows.map((r) => r[0])).toEqual(expect.arrayContaining(['Salary Min (INR/mo)']));
  });

  it('CSV values are unchanged (labels only)', () => {
    const a = buildStudentOpportunityCsvPayload([row], { kind: 'job' }).rows[0];
    const b = buildStudentOpportunityCsvPayload([row], { kind: 'internship' }).rows[0];
    expect(a.slice(0, 4)).toEqual(b.slice(0, 4));
  });

  it('email block says /yr for jobs and /mo for internships', () => {
    expect(formatOpportunityEmailBlock(row, { kind: 'job', origin: 'https://x.test' })).toMatch(/Compensation: .* \/yr/);
    expect(formatOpportunityEmailBlock(row, { kind: 'job', origin: 'https://x.test' })).not.toMatch(/\/mo/);
    expect(formatOpportunityEmailBlock(row, { kind: 'internship', origin: 'https://x.test' })).toMatch(/Compensation: .* \/mo/);
  });
});
