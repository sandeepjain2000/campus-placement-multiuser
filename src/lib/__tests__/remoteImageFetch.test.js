import {
  isBlockedIp,
  parseAllowedImageUrl,
  resolvePublicAddress,
  fetchRemoteImage,
  RemoteImageError,
} from '@/lib/remoteImageFetch';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const PUBLIC = [{ address: '93.184.216.34', family: 4 }];
const resolvePublic = async () => PUBLIC;

async function expectCode(promise, code) {
  await expect(promise).rejects.toBeInstanceOf(RemoteImageError);
  await expect(promise).rejects.toMatchObject({ code });
}

describe('isBlockedIp', () => {
  test.each([
    '127.0.0.1',
    '127.255.255.254',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.10',
    '169.254.169.254', // AWS metadata
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fd00::1',
    'fc00::abcd',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:7f00:1',
    '64:ff9b::a9fe:a9fe',
    '2002:7f00:1::',
    'not-an-ip',
    '',
  ])('blocks %s', (ip) => {
    expect(isBlockedIp(ip)).toBe(true);
  });

  test.each(['93.184.216.34', '8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '172.32.0.1', '11.0.0.1'])(
    'allows public %s',
    (ip) => {
      expect(isBlockedIp(ip)).toBe(false);
    },
  );
});

describe('parseAllowedImageUrl', () => {
  test.each([
    ['http://example.com/logo.png', 'not_https'],
    ['ftp://example.com/logo.png', 'not_https'],
    ['file:///etc/passwd', 'not_https'],
    ['https://user:pass@example.com/logo.png', 'credentials_in_url'],
    ['https://example.com:8443/logo.png', 'port_not_allowed'],
    ['https://localhost/logo.png', 'blocked_host'],
    ['https://app.localhost/logo.png', 'blocked_host'],
    ['https://127.0.0.1/logo.png', 'blocked_address'],
    ['https://169.254.169.254/latest/meta-data/', 'blocked_address'],
    ['https://[::1]/logo.png', 'blocked_address'],
    ['https://2130706433/logo.png', 'blocked_address'], // decimal form of 127.0.0.1
    ['https://0x7f.0.0.1/logo.png', 'blocked_address'], // hex form of 127.0.0.1
    ['not a url', 'invalid_url'],
  ])('refuses %s', (url, code) => {
    expect(() => parseAllowedImageUrl(url)).toThrow(RemoteImageError);
    try {
      parseAllowedImageUrl(url);
    } catch (e) {
      expect(e.code).toBe(code);
    }
  });

  test('accepts a normal https image link', () => {
    expect(parseAllowedImageUrl('https://example.com/logo.png').hostname).toBe('example.com');
  });
});

describe('resolvePublicAddress (DNS checked, not just the name)', () => {
  test('refuses a public-looking name that resolves to the metadata address', async () => {
    await expectCode(
      resolvePublicAddress('logo.attacker.test', async () => [{ address: '169.254.169.254', family: 4 }]),
      'blocked_address',
    );
  });

  test('refuses when ANY record is internal (mixed public + private)', async () => {
    await expectCode(
      resolvePublicAddress('mixed.test', async () => [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.5', family: 4 },
      ]),
      'blocked_address',
    );
  });

  test('refuses a name resolving to IPv6 loopback', async () => {
    await expectCode(resolvePublicAddress('v6.test', async () => [{ address: '::1', family: 6 }]), 'blocked_address');
  });

  test('returns the checked public address', async () => {
    await expect(resolvePublicAddress('ok.test', resolvePublic)).resolves.toEqual(PUBLIC[0]);
  });

  test('DNS failure is a clean error', async () => {
    await expectCode(
      resolvePublicAddress('nx.test', async () => {
        throw new Error('ENOTFOUND');
      }),
      'dns_failed',
    );
  });
});

describe('fetchRemoteImage', () => {
  test('downloads a real PNG and pins the connection to the checked address', async () => {
    const seen = [];
    const out = await fetchRemoteImage('https://cdn.example.com/logo.png', {
      resolveAll: resolvePublic,
      transport: async (req) => {
        seen.push(req);
        return { status: 200, body: PNG };
      },
    });
    expect(out.contentType).toBe('image/png');
    expect(out.extension).toBe('png');
    expect(seen[0].address).toBe('93.184.216.34');
  });

  test('a redirect to the metadata address is refused (every hop re-checked)', async () => {
    const transport = jest.fn(async () => ({ status: 302, location: 'https://169.254.169.254/latest/meta-data/' }));
    await expectCode(
      fetchRemoteImage('https://cdn.example.com/logo.png', { resolveAll: resolvePublic, transport }),
      'blocked_address',
    );
    expect(transport).toHaveBeenCalledTimes(1);
  });

  test('a redirect to a name that resolves internally is refused', async () => {
    const resolveAll = async (host) => (host === 'internal.example.com' ? [{ address: '10.0.0.7', family: 4 }] : PUBLIC);
    const transport = jest.fn(async () => ({ status: 301, location: 'https://internal.example.com/x.png' }));
    await expectCode(fetchRemoteImage('https://cdn.example.com/logo.png', { resolveAll, transport }), 'blocked_address');
    expect(transport).toHaveBeenCalledTimes(1);
  });

  test('a redirect down to http is refused', async () => {
    const transport = async () => ({ status: 302, location: 'http://cdn.example.com/logo.png' });
    await expectCode(fetchRemoteImage('https://cdn.example.com/logo.png', { resolveAll: resolvePublic, transport }), 'not_https');
  });

  test('too many redirects are refused', async () => {
    let n = 0;
    const transport = async () => {
      n += 1;
      return { status: 302, location: `https://cdn.example.com/hop${n}.png` };
    };
    await expectCode(
      fetchRemoteImage('https://cdn.example.com/logo.png', { resolveAll: resolvePublic, transport }),
      'too_many_redirects',
    );
    expect(n).toBe(4); // first request + 3 redirects
  });

  test('SVG is refused even when it claims to be an image', async () => {
    await expectCode(
      fetchRemoteImage('https://cdn.example.com/logo.svg', {
        resolveAll: resolvePublic,
        transport: async () => ({ status: 200, body: SVG }),
      }),
      'not_an_image',
    );
  });

  test('HTML pretending to be a PNG is refused', async () => {
    await expectCode(
      fetchRemoteImage('https://cdn.example.com/logo.png', {
        resolveAll: resolvePublic,
        transport: async () => ({ status: 200, body: Buffer.from('<html>not an image</html>') }),
      }),
      'not_an_image',
    );
  });

  test('oversized body is refused', async () => {
    await expectCode(
      fetchRemoteImage('https://cdn.example.com/logo.png', {
        resolveAll: resolvePublic,
        maxBytes: 16,
        transport: async () => ({ status: 200, body: PNG }),
      }),
      'too_large',
    );
  });

  test('HTTP errors are reported cleanly', async () => {
    await expectCode(
      fetchRemoteImage('https://cdn.example.com/missing.png', {
        resolveAll: resolvePublic,
        transport: async () => ({ status: 404 }),
      }),
      'http_error',
    );
  });

  test('a hanging site times out', async () => {
    const transport = ({ signal }) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    await expectCode(
      fetchRemoteImage('https://slow.example.com/logo.png', { resolveAll: resolvePublic, transport, timeoutMs: 50 }),
      'timeout',
    );
  });
});
