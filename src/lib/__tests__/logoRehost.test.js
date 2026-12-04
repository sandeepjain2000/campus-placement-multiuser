import { prepareLogoForSave, linkedLogoKey, RemoteImageError } from '@/lib/logoRehost';

const BUCKET = 'https://bucket.s3.ap-south-1.amazonaws.com/';
const keyFromUrl = (url) => (String(url || '').startsWith(BUCKET) ? String(url).slice(BUCKET.length) : null);
const PREFIX = 'employers/u1/logo';

function makeDeps(overrides = {}) {
  let n = 0;
  return {
    fetchImage: jest.fn(async () => ({ body: Buffer.from('png'), contentType: 'image/png', extension: 'png' })),
    upload: jest.fn(async ({ keyPrefix, extension }) => {
      n += 1;
      const key = `${keyPrefix}/linked/new-${n}.${extension}`;
      return { fileUrl: BUCKET + key, key };
    }),
    remove: jest.fn(async () => {}),
    keyFromUrl,
    ...overrides,
  };
}

describe('prepareLogoForSave', () => {
  test('unchanged link: nothing fetched, nothing stored, nothing deleted', async () => {
    const deps = makeDeps();
    const plan = await prepareLogoForSave({
      incoming: 'https://example.com/logo.png',
      current: 'https://example.com/logo.png',
      keyPrefix: PREFIX,
      deps,
    });
    await plan.afterSave();
    expect(plan.logoUrl).toBe('https://example.com/logo.png');
    expect(deps.fetchImage).not.toHaveBeenCalled();
    expect(deps.upload).not.toHaveBeenCalled();
    expect(deps.remove).not.toHaveBeenCalled();
  });

  test('re-saving the stored copy does not download again', async () => {
    const deps = makeDeps();
    const stored = `${BUCKET}${PREFIX}/linked/abc.png`;
    const plan = await prepareLogoForSave({ incoming: stored, current: stored, keyPrefix: PREFIX, deps });
    expect(plan.logoUrl).toBe(stored);
    expect(deps.fetchImage).not.toHaveBeenCalled();
  });

  test('new pasted link is copied into our bucket under a server-chosen key', async () => {
    const deps = makeDeps();
    const plan = await prepareLogoForSave({
      incoming: 'https://example.com/../../etc/passwd.png?x=1',
      current: '',
      keyPrefix: PREFIX,
      deps,
    });
    expect(plan.rehosted).toBe(true);
    expect(plan.logoUrl).toBe(`${BUCKET}${PREFIX}/linked/new-1.png`);
    expect(deps.upload.mock.calls[0][0].keyPrefix).toBe(PREFIX);
  });

  test('replacing a previous linked copy deletes the old copy after save', async () => {
    const deps = makeDeps();
    const old = `${BUCKET}${PREFIX}/linked/old.png`;
    const plan = await prepareLogoForSave({ incoming: 'https://example.com/new.png', current: old, keyPrefix: PREFIX, deps });
    expect(deps.remove).not.toHaveBeenCalled(); // not before the DB update
    await plan.afterSave();
    expect(deps.remove).toHaveBeenCalledWith(`${PREFIX}/linked/old.png`);
  });

  test('an uploaded logo (not a linked copy) is never deleted', async () => {
    const deps = makeDeps();
    const uploaded = `${BUCKET}${PREFIX}/uuid-company.png`;
    const plan = await prepareLogoForSave({ incoming: 'https://example.com/new.png', current: uploaded, keyPrefix: PREFIX, deps });
    await plan.afterSave();
    expect(deps.remove).not.toHaveBeenCalled();
  });

  test("another account's linked copy is never deleted", async () => {
    const deps = makeDeps();
    const foreign = `${BUCKET}employers/someone-else/logo/linked/x.png`;
    const plan = await prepareLogoForSave({ incoming: '', current: foreign, keyPrefix: PREFIX, deps });
    await plan.afterSave();
    expect(deps.remove).not.toHaveBeenCalled();
  });

  test('clearing the logo removes our old linked copy', async () => {
    const deps = makeDeps();
    const old = `${BUCKET}${PREFIX}/linked/old.png`;
    const plan = await prepareLogoForSave({ incoming: '', current: old, keyPrefix: PREFIX, deps });
    expect(plan.logoUrl).toBe('');
    await plan.afterSave();
    expect(deps.remove).toHaveBeenCalledWith(`${PREFIX}/linked/old.png`);
  });

  test('site paths and our own bucket URLs are kept without fetching', async () => {
    const deps = makeDeps();
    const a = await prepareLogoForSave({ incoming: '/logos/x.png', current: '', keyPrefix: PREFIX, deps });
    const b = await prepareLogoForSave({ incoming: `${BUCKET}${PREFIX}/up.png`, current: '', keyPrefix: PREFIX, deps });
    expect(a.logoUrl).toBe('/logos/x.png');
    expect(b.logoUrl).toBe(`${BUCKET}${PREFIX}/up.png`);
    expect(deps.fetchImage).not.toHaveBeenCalled();
  });

  test('failed DB save: discard removes the new copy (no orphan)', async () => {
    const deps = makeDeps();
    const plan = await prepareLogoForSave({ incoming: 'https://example.com/new.png', current: '', keyPrefix: PREFIX, deps });
    await plan.discard();
    expect(deps.remove).toHaveBeenCalledWith(`${PREFIX}/linked/new-1.png`);
  });

  test('a cleanup failure never breaks the save', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const deps = makeDeps({ remove: jest.fn(async () => { throw new Error('AccessDenied'); }) });
    const plan = await prepareLogoForSave({
      incoming: 'https://example.com/new.png',
      current: `${BUCKET}${PREFIX}/linked/old.png`,
      keyPrefix: PREFIX,
      deps,
    });
    await expect(plan.afterSave()).resolves.toBeUndefined();
    spy.mockRestore();
  });

  test('a bad link surfaces a safe RemoteImageError and stores nothing', async () => {
    const deps = makeDeps({
      fetchImage: jest.fn(async () => {
        throw new RemoteImageError('That logo link points to a private address.', 'blocked_address');
      }),
    });
    await expect(
      prepareLogoForSave({ incoming: 'https://169.254.169.254/', current: '', keyPrefix: PREFIX, deps }),
    ).rejects.toBeInstanceOf(RemoteImageError);
    expect(deps.upload).not.toHaveBeenCalled();
  });
});

describe('linkedLogoKey', () => {
  test('only matches copies under this prefix /linked/', () => {
    expect(linkedLogoKey(`${BUCKET}${PREFIX}/linked/a.png`, PREFIX, keyFromUrl)).toBe(`${PREFIX}/linked/a.png`);
    expect(linkedLogoKey(`${BUCKET}${PREFIX}/a.png`, PREFIX, keyFromUrl)).toBeNull();
    expect(linkedLogoKey('https://example.com/a.png', PREFIX, keyFromUrl)).toBeNull();
  });
});
