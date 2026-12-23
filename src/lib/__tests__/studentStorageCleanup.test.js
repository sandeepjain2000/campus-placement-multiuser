process.env.S3_BUCKET_NAME = 'test-bucket';
process.env.AWS_REGION = 'ap-south-1';
process.env.AWS_ACCESS_KEY_ID = 'test';
process.env.AWS_SECRET_ACCESS_KEY = 'test';

jest.mock('@/lib/s3', () => {
  const actual = jest.requireActual('@/lib/s3');
  return {
    ...actual,
    isS3Configured: () => true,
    listS3KeysByPrefix: jest.fn(),
    deleteS3Objects: jest.fn(async (keys) => keys.length),
  };
});

const { listS3KeysByPrefix, deleteS3Objects } = require('@/lib/s3');
const { collectStudentStorageKeys, deleteStudentStorage } = require('@/lib/studentStorageCleanup');

const USER = '11111111-1111-1111-1111-111111111111';
const BUCKET = 'https://test-bucket.s3.ap-south-1.amazonaws.com/';

describe('student storage cleanup', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('collects only this student\'s own-bucket files', async () => {
    const runQuery = async (sql) => {
      if (/avatar_url/.test(sql)) return { rows: [{ url: `${BUCKET}students/${USER}/avatar/a.png` }] };
      if (/resume_url/.test(sql)) return { rows: [{ url: `${BUCKET}students/${USER}/cv.pdf` }] };
      if (/student_cvs/.test(sql)) return { rows: [{ url: `${BUCKET}students/22222222-2222-2222-2222-222222222222/other.pdf` }] };
      return { rows: [{ url: 'https://example.com/doc.pdf' }] };
    };
    const collected = await collectStudentStorageKeys(runQuery, USER);
    expect(collected.keys.sort()).toEqual([`students/${USER}/avatar/a.png`, `students/${USER}/cv.pdf`]);
  });

  it('deletes the student prefix and keeps the avatar when asked', async () => {
    listS3KeysByPrefix.mockResolvedValue([
      `students/${USER}/cv.pdf`,
      `students/${USER}/avatar/a.png`,
      `students/${USER}/orphan.pdf`,
    ]);
    const result = await deleteStudentStorage(
      { userId: USER, keys: [`students/${USER}/cv.pdf`] },
      { includeAvatar: false },
    );
    expect(listS3KeysByPrefix).toHaveBeenCalledWith(`students/${USER}/`);
    expect(deleteS3Objects.mock.calls[0][0].sort()).toEqual([
      `students/${USER}/cv.pdf`,
      `students/${USER}/orphan.pdf`,
    ]);
    expect(result.deleted).toBe(2);
  });

  it('does not list or delete when the user id is not a student id', async () => {
    const result = await deleteStudentStorage({ userId: '', keys: ['students/x'] });
    expect(result.skipped).toBe(true);
    expect(listS3KeysByPrefix).not.toHaveBeenCalled();
    expect(deleteS3Objects).not.toHaveBeenCalled();
  });
});
