/**
 * Route wiring for pasted logo links: employer profile PATCH + college settings POST.
 * Login, DB, network fetch and S3 writes are mocked; the real logoRehost logic runs.
 */
process.env.S3_BUCKET_NAME = 'test-bucket';
process.env.AWS_REGION = 'ap-south-1';
const BUCKET = 'https://test-bucket.s3.ap-south-1.amazonaws.com/';

jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/db', () => ({ query: jest.fn() }));
jest.mock('@/lib/remoteImageFetch', () => {
  const actual = jest.requireActual('@/lib/remoteImageFetch');
  return { ...actual, fetchRemoteImage: jest.fn() };
});
jest.mock('@/lib/s3', () => {
  const actual = jest.requireActual('@/lib/s3');
  return { ...actual, uploadLinkedLogoBuffer: jest.fn(), deleteS3Object: jest.fn() };
});

const { getServerSession } = require('next-auth/next');
const { query } = require('@/lib/db');
const { fetchRemoteImage, RemoteImageError } = require('@/lib/remoteImageFetch');
const { uploadLinkedLogoBuffer, deleteS3Object } = require('@/lib/s3');

const PNG = { body: Buffer.from('png'), contentType: 'image/png', extension: 'png' };

function jsonRequest(url, method, body) {
  return new Request(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => console.error.mockRestore?.());

describe('PATCH /api/employer/profile', () => {
  const { PATCH } = require('@/app/api/employer/profile/route');
  let savedLogo;

  function mockEmployerDb(currentLogo) {
    savedLogo = undefined;
    query.mockImplementation(async (sql, params) => {
      if (/FROM employer_profiles/i.test(sql) && /SELECT/i.test(sql)) {
        return { rows: [{ id: 'ep1', user_id: 'u1', logo_url: savedLogo ?? currentLogo }] };
      }
      if (/UPDATE employer_profiles/i.test(sql)) {
        savedLogo = params[6];
        return { rows: [] };
      }
      return { rows: [] };
    });
  }

  beforeEach(() => {
    getServerSession.mockResolvedValue({ user: { id: 'u1', role: 'employer' } });
  });

  test('new pasted link is stored as our S3 copy', async () => {
    mockEmployerDb(null);
    fetchRemoteImage.mockResolvedValue(PNG);
    uploadLinkedLogoBuffer.mockResolvedValue({ fileUrl: `${BUCKET}employers/u1/logo/linked/a.png` });
    const res = await PATCH(jsonRequest('http://localhost/api/employer/profile', 'PATCH', { logoUrl: 'https://cdn.example.com/logo.png' }));
    expect(res.status).toBe(200);
    expect(fetchRemoteImage).toHaveBeenCalledWith('https://cdn.example.com/logo.png');
    expect(uploadLinkedLogoBuffer.mock.calls[0][0].keyPrefix).toBe('employers/u1/logo');
    expect(savedLogo).toBe(`${BUCKET}employers/u1/logo/linked/a.png`);
    const json = await res.json();
    expect(json.profile.logo_url).toBe(`${BUCKET}employers/u1/logo/linked/a.png`);
  });

  test('saving other fields with the same logo fetches nothing', async () => {
    const stored = `${BUCKET}employers/u1/logo/linked/a.png`;
    mockEmployerDb(stored);
    const res = await PATCH(jsonRequest('http://localhost/api/employer/profile', 'PATCH', { logoUrl: stored, description: 'x' }));
    expect(res.status).toBe(200);
    expect(fetchRemoteImage).not.toHaveBeenCalled();
    expect(uploadLinkedLogoBuffer).not.toHaveBeenCalled();
    expect(deleteS3Object).not.toHaveBeenCalled();
  });

  test('replacing a linked copy deletes the old one', async () => {
    mockEmployerDb(`${BUCKET}employers/u1/logo/linked/old.png`);
    fetchRemoteImage.mockResolvedValue(PNG);
    uploadLinkedLogoBuffer.mockResolvedValue({ fileUrl: `${BUCKET}employers/u1/logo/linked/new.png` });
    const res = await PATCH(jsonRequest('http://localhost/api/employer/profile', 'PATCH', { logoUrl: 'https://cdn.example.com/new.png' }));
    expect(res.status).toBe(200);
    expect(deleteS3Object).toHaveBeenCalledWith('employers/u1/logo/linked/old.png');
  });

  test('blocked link → 400 with a plain message, nothing saved', async () => {
    mockEmployerDb(null);
    fetchRemoteImage.mockRejectedValue(new RemoteImageError('That logo link points to a private address.', 'blocked_address'));
    const res = await PATCH(jsonRequest('http://localhost/api/employer/profile', 'PATCH', { logoUrl: 'https://169.254.169.254/' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/private address/);
    expect(savedLogo).toBeUndefined();
    expect(uploadLinkedLogoBuffer).not.toHaveBeenCalled();
  });

  test('invalid other field → rejected before any fetch', async () => {
    mockEmployerDb(null);
    const res = await PATCH(jsonRequest('http://localhost/api/employer/profile', 'PATCH', {
      logoUrl: 'https://cdn.example.com/logo.png',
      foundedYear: 1200,
    }));
    expect(res.status).toBe(400);
    expect(fetchRemoteImage).not.toHaveBeenCalled();
  });
});

describe('POST /api/college/settings', () => {
  const { POST } = require('@/app/api/college/settings/route');
  let savedLogo;

  function mockCollegeDb(currentLogo) {
    savedLogo = undefined;
    query.mockImplementation(async (sql, params) => {
      if (/SELECT settings, logo_url FROM tenants/i.test(sql)) {
        return { rows: [{ settings: {}, logo_url: currentLogo }] };
      }
      if (/UPDATE tenants/i.test(sql)) {
        savedLogo = params[2];
        return { rows: [] };
      }
      return { rows: [] };
    });
  }

  beforeEach(() => {
    getServerSession.mockResolvedValue({ user: { id: 'c1', role: 'college_admin', tenant_id: 't1' } });
  });

  test('new pasted link is stored as our S3 copy and returned', async () => {
    mockCollegeDb('');
    fetchRemoteImage.mockResolvedValue(PNG);
    uploadLinkedLogoBuffer.mockResolvedValue({ fileUrl: `${BUCKET}tenants/t1/logo/linked/a.png` });
    const res = await POST(jsonRequest('http://localhost/api/college/settings', 'POST', { logoUrl: 'https://cdn.example.com/logo.png' }));
    expect(res.status).toBe(200);
    expect(uploadLinkedLogoBuffer.mock.calls[0][0].keyPrefix).toBe('tenants/t1/logo');
    expect(savedLogo).toBe(`${BUCKET}tenants/t1/logo/linked/a.png`);
    expect((await res.json()).logoUrl).toBe(`${BUCKET}tenants/t1/logo/linked/a.png`);
  });

  test('unchanged logo fetches nothing', async () => {
    const stored = `${BUCKET}tenants/t1/logo/up.png`;
    mockCollegeDb(stored);
    const res = await POST(jsonRequest('http://localhost/api/college/settings', 'POST', { logoUrl: stored }));
    expect(res.status).toBe(200);
    expect(fetchRemoteImage).not.toHaveBeenCalled();
  });

  test('DB failure removes the new copy (no orphan)', async () => {
    query.mockImplementation(async (sql) => {
      if (/SELECT settings, logo_url FROM tenants/i.test(sql)) return { rows: [{ settings: {}, logo_url: '' }] };
      if (/UPDATE tenants/i.test(sql)) throw new Error('db down');
      return { rows: [] };
    });
    fetchRemoteImage.mockResolvedValue(PNG);
    uploadLinkedLogoBuffer.mockResolvedValue({ fileUrl: `${BUCKET}tenants/t1/logo/linked/a.png` });
    const res = await POST(jsonRequest('http://localhost/api/college/settings', 'POST', { logoUrl: 'https://cdn.example.com/logo.png' }));
    expect(res.status).toBe(500);
    expect(deleteS3Object).toHaveBeenCalledWith('tenants/t1/logo/linked/a.png');
  });
});
