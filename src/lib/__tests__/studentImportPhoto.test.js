const { prepareImportedStudentPhoto } = require('../studentImportPhoto');

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const BUCKET = 'https://bucket.s3.ap-south-1.amazonaws.com/';

function keyFromUrl(url) {
  const s = String(url || '');
  return s.startsWith(BUCKET) ? s.slice(BUCKET.length) : null;
}

describe('prepareImportedStudentPhoto', () => {
  it('keeps the current photo when the cell is blank', async () => {
    const fetchImage = jest.fn();
    const current = `${BUCKET}students/${USER}/avatar/old.png`;
    await expect(
      prepareImportedStudentPhoto({ incoming: '', userId: USER, current }, { fetchImage, keyFromUrl }),
    ).resolves.toBe(current);
    expect(fetchImage).not.toHaveBeenCalled();
  });

  it('keeps this student\'s own stored photo from an exported link', async () => {
    const fetchImage = jest.fn();
    const stored = `${BUCKET}students/${USER}/avatar/old.png`;
    const incoming = `/api/s3/view?url=${encodeURIComponent(stored)}`;
    await expect(
      prepareImportedStudentPhoto(
        { incoming, userId: USER, current: stored },
        { fetchImage, keyFromUrl, isConfigured: () => true },
      ),
    ).resolves.toBe(stored);
    expect(fetchImage).not.toHaveBeenCalled();
  });

  it('refuses another student\'s stored photo', async () => {
    await expect(
      prepareImportedStudentPhoto(
        { incoming: `${BUCKET}students/${OTHER}/avatar/old.png`, userId: USER, current: '' },
        { keyFromUrl, isConfigured: () => true },
      ),
    ).rejects.toThrow(/this student/);
  });

  it('copies an external https image into this student\'s avatar storage', async () => {
    const fetchImage = jest.fn(async () => ({
      body: Buffer.from('img'),
      contentType: 'image/png',
      extension: 'png',
    }));
    const upload = jest.fn(async () => ({ fileUrl: `${BUCKET}students/${USER}/avatar/new.png` }));
    const saved = await prepareImportedStudentPhoto(
      { incoming: 'https://example.com/photo.png', userId: USER, current: '' },
      {
        fetchImage,
        upload,
        keyFromUrl,
        isConfigured: () => true,
        validate: () => ({ ok: true, contentType: 'image/png' }),
      },
    );
    expect(saved).toBe(`${BUCKET}students/${USER}/avatar/new.png`);
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({ userId: USER, fileName: 'photo.png' }));
  });
});
