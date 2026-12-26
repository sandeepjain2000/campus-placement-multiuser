process.env.S3_BUCKET_NAME = 'test-bucket';
process.env.AWS_REGION = 'ap-south-1';
process.env.AWS_ACCESS_KEY_ID = 'test';
process.env.AWS_SECRET_ACCESS_KEY = 'test';

jest.mock('@/lib/db', () => ({ query: jest.fn() }));
jest.mock('@/lib/s3', () => {
  const actual = jest.requireActual('@/lib/s3');
  return {
    ...actual,
    isS3Configured: () => true,
    createDownloadUrlForKey: jest.fn(async (key) => ({ downloadUrl: `https://signed.example/${key}` })),
  };
});

const { query } = require('@/lib/db');
const { buildUserDataExportPayload } = require('@/lib/userDataExport/buildPayload');

const USER = '11111111-1111-1111-1111-111111111111';
const BUCKET = 'https://test-bucket.s3.ap-south-1.amazonaws.com/';

describe('student data export', () => {
  it('includes CVs, documents and CV reviews', async () => {
    query.mockImplementation(async (sql) => {
      if (/FROM student_profiles sp\s+JOIN users/.test(sql)) {
        return { rows: [{ id: 'p1', user_id: USER, willing_to_travel: true, willing_to_relocate: false, preferred_job_types: ['contract'] }] };
      }
      if (/FROM student_cv_reviews/.test(sql)) {
        return { rows: [{ student_cv_id: 'cv1', summary: { ok: true }, local_findings: [] }] };
      }
      if (/FROM student_cvs/.test(sql)) {
        return { rows: [{ id: 'cv1', label: 'Main', original_file_name: 'cv.pdf', file_url: `${BUCKET}students/${USER}/cv.pdf` }] };
      }
      if (/FROM student_documents/.test(sql)) {
        return { rows: [{ id: 'd1', document_name: 'Marksheet', file_url: `${BUCKET}students/${USER}/doc.pdf` }] };
      }
      if (/FROM student_certifications/.test(sql)) {
        return { rows: [{ id: 'c1', name: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services' }] };
      }
      if (/FROM student_opportunity_exclusions/.test(sql)) {
        return { rows: [{ opportunity_kind: 'internship', drive_id: null, job_id: 'job-1' }] };
      }
      return { rows: [] };
    });

    const payload = await buildUserDataExportPayload({ id: USER, role: 'student' });
    expect(payload.sections.cvs).toHaveLength(1);
    expect(payload.sections.cvs[0].download_url).toBe(`https://signed.example/students/${USER}/cv.pdf`);
    expect(payload.sections.documents).toHaveLength(1);
    expect(payload.sections.documents[0].download_url).toBe(`https://signed.example/students/${USER}/doc.pdf`);
    expect(payload.sections.cv_reviews).toEqual([
      { student_cv_id: 'cv1', summary: { ok: true }, local_findings: [] },
    ]);
    expect(payload.sections.program_applications).toEqual([]);
    expect(payload.sections.certifications).toEqual([
      { id: 'c1', name: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services' },
    ]);
    expect(payload.sections.opportunity_exclusions).toEqual([
      { opportunity_kind: 'internship', drive_id: null, job_id: 'job-1' },
    ]);
    expect(payload.sections.student_profile.willing_to_travel).toBe(true);
    expect(payload.sections.student_profile.willing_to_relocate).toBe(false);
    expect(payload.sections.student_profile.preferred_job_types).toEqual(['contract']);
  });
});
