/**
 * Server-only: download an image from a URL a user pasted (logo links), safely.
 *
 * Guards (SSRF + resource limits):
 * - https only, port 443 only, no user:pass@ in the URL
 * - every hostname is resolved first and EVERY resolved address must be public
 *   (no loopback, private, link-local / cloud metadata, CGNAT, multicast, reserved)
 * - the connection is pinned to the address we checked (no DNS-rebinding swap)
 * - redirects are followed by hand, re-checked on every hop, max 3
 * - 5 s total timeout, 2 MB hard cap while streaming
 * - the response Content-Type is ignored; the real bytes must be PNG, JPEG, WebP or GIF
 *   (SVG is never accepted)
 * - at most 4 fetches at once per server process
 */
import https from 'node:https';
import net from 'node:net';
import dns from 'node:dns';
import { sniffFileKind, contentTypeFromKind } from '@/lib/fileMagicBytes';

export const REMOTE_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const REMOTE_IMAGE_TIMEOUT_MS = 5000;
export const REMOTE_IMAGE_MAX_REDIRECTS = 3;
const MAX_CONCURRENT = 4;
const ALLOWED_KINDS = new Set(['png', 'jpeg', 'gif', 'webp']);

/** Error whose message is safe to show to the person saving the logo. */
export class RemoteImageError extends Error {
  constructor(message, code = 'remote_image_failed') {
    super(message);
    this.name = 'RemoteImageError';
    this.code = code;
    this.userMessage = message;
  }
}

const UPLOAD_HINT = 'Use the upload button to add the image file instead.';

const blockList = new net.BlockList();
[
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, incl. cloud metadata 169.254.169.254
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // 6to4 relay
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved + broadcast
].forEach(([addr, prefix]) => blockList.addSubnet(addr, prefix, 'ipv4'));
[
  ['::', 128], // unspecified
  ['::1', 128], // loopback
  ['64:ff9b::', 96], // NAT64 (can map to internal IPv4)
  ['64:ff9b:1::', 48], // local-use NAT64
  ['100::', 64], // discard
  ['2001::', 32], // Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4 (embeds IPv4)
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['fec0::', 10], // old site-local
  ['ff00::', 8], // multicast
].forEach(([addr, prefix]) => blockList.addSubnet(addr, prefix, 'ipv6'));

/**
 * True when an IP address must never be fetched (anything not on the public internet).
 * Unknown / unparsable input counts as blocked.
 * @param {string} ip
 */
export function isBlockedIp(ip) {
  const raw = String(ip || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
  const family = net.isIP(raw);
  if (family === 4) return blockList.check(raw, 'ipv4');
  if (family === 6) {
    // IPv4-mapped / compatible forms (::ffff:127.0.0.1, ::ffff:7f00:1) → check the IPv4 inside.
    const mappedDotted = raw.match(/^(?:0*:)*(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/);
    if (mappedDotted) return isBlockedIp(mappedDotted[1]);
    const mappedHex = raw.match(/^(?:0*:)*ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      return isBlockedIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return blockList.check(raw, 'ipv6');
  }
  return true;
}

/**
 * Check the shape of a URL before any network access.
 * @param {string} rawUrl
 * @returns {URL}
 */
export function parseAllowedImageUrl(rawUrl) {
  let url;
  try {
    url = new URL(String(rawUrl || '').trim());
  } catch {
    throw new RemoteImageError('That logo link is not a valid web address.', 'invalid_url');
  }
  if (url.protocol !== 'https:') {
    throw new RemoteImageError(`Logo links must start with https://. ${UPLOAD_HINT}`, 'not_https');
  }
  if (url.username || url.password) {
    throw new RemoteImageError('Logo links cannot contain a username or password.', 'credentials_in_url');
  }
  if (url.port && url.port !== '443') {
    throw new RemoteImageError(`That logo link uses a port we do not allow. ${UPLOAD_HINT}`, 'port_not_allowed');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new RemoteImageError(`That logo link points to a private address. ${UPLOAD_HINT}`, 'blocked_host');
  }
  if (net.isIP(host) && isBlockedIp(host)) {
    throw new RemoteImageError(`That logo link points to a private address. ${UPLOAD_HINT}`, 'blocked_address');
  }
  return url;
}

/** Default resolver: every address the name resolves to. */
async function defaultResolveAll(hostname) {
  const rows = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  return rows.map((r) => ({ address: r.address, family: r.family }));
}

/**
 * Resolve a hostname and return one address to connect to. Refuses if ANY address is non-public,
 * so a name with one public and one internal record cannot be used.
 */
export async function resolvePublicAddress(hostname, resolveAll = defaultResolveAll) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isBlockedIp(host)) {
      throw new RemoteImageError(`That logo link points to a private address. ${UPLOAD_HINT}`, 'blocked_address');
    }
    return { address: host, family: net.isIP(host) };
  }
  let rows;
  try {
    rows = await resolveAll(host);
  } catch {
    throw new RemoteImageError(`We could not reach that logo link. ${UPLOAD_HINT}`, 'dns_failed');
  }
  if (!rows?.length) {
    throw new RemoteImageError(`We could not reach that logo link. ${UPLOAD_HINT}`, 'dns_failed');
  }
  if (rows.some((r) => isBlockedIp(r.address))) {
    throw new RemoteImageError(`That logo link points to a private address. ${UPLOAD_HINT}`, 'blocked_address');
  }
  return rows[0];
}

/**
 * One HTTPS GET pinned to an already-checked address. Resolves { status, location, body }.
 * Body is collected only for 2xx and never beyond maxBytes.
 */
function defaultTransport({ url, address, family, maxBytes, signal }) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: 'GET',
        // Pin the socket to the address we validated; TLS still checks the real hostname.
        lookup: (_host, options, cb) => {
          if (options && options.all) cb(null, [{ address, family }]);
          else cb(null, address, family);
        },
        headers: {
          'User-Agent': 'PlacementHub-LogoFetcher/1.0',
          Accept: 'image/png,image/jpeg,image/webp,image/gif',
        },
        signal,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, location: res.headers.location || '' });
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          resolve({ status });
          return;
        }
        const declared = Number(res.headers['content-length'] || 0);
        if (declared > maxBytes) {
          res.destroy();
          reject(new RemoteImageError('That logo image is larger than 2 MB.', 'too_large'));
          return;
        }
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            res.destroy();
            reject(new RemoteImageError('That logo image is larger than 2 MB.', 'too_large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve({ status, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.end();
  });
}

let active = 0;

/**
 * Download and verify an image from a pasted https link.
 * @param {string} rawUrl
 * @param {{ resolveAll?: Function, transport?: Function, maxBytes?: number, timeoutMs?: number, maxRedirects?: number }} [opts]
 *   resolveAll / transport are for tests only.
 * @returns {Promise<{ body: Buffer, contentType: string, extension: string, finalUrl: string }>}
 */
export async function fetchRemoteImage(rawUrl, opts = {}) {
  const maxBytes = opts.maxBytes ?? REMOTE_IMAGE_MAX_BYTES;
  const timeoutMs = opts.timeoutMs ?? REMOTE_IMAGE_TIMEOUT_MS;
  const maxRedirects = opts.maxRedirects ?? REMOTE_IMAGE_MAX_REDIRECTS;
  const resolveAll = opts.resolveAll ?? defaultResolveAll;
  const transport = opts.transport ?? defaultTransport;

  if (active >= MAX_CONCURRENT) {
    throw new RemoteImageError('The server is busy fetching other logos. Try again in a moment.', 'busy');
  }
  active += 1;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let url = parseAllowedImageUrl(rawUrl);
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const { address, family } = await resolvePublicAddress(url.hostname, resolveAll);
      let res;
      try {
        res = await transport({ url: url.href, address, family, maxBytes, signal: controller.signal });
      } catch (e) {
        if (e instanceof RemoteImageError) throw e;
        if (controller.signal.aborted) {
          throw new RemoteImageError(`That logo link took too long to respond. ${UPLOAD_HINT}`, 'timeout');
        }
        throw new RemoteImageError(`We could not download that logo link. ${UPLOAD_HINT}`, 'network_error');
      }

      if (res.status >= 300 && res.status < 400) {
        if (!res.location) {
          throw new RemoteImageError(`We could not download that logo link. ${UPLOAD_HINT}`, 'bad_redirect');
        }
        if (hop === maxRedirects) {
          throw new RemoteImageError(`That logo link redirects too many times. ${UPLOAD_HINT}`, 'too_many_redirects');
        }
        // Re-check the next hop exactly like the first one.
        url = parseAllowedImageUrl(new URL(res.location, url).href);
        continue;
      }
      if (res.status < 200 || res.status >= 300 || !res.body) {
        throw new RemoteImageError(
          `That logo link returned an error (HTTP ${res.status}). ${UPLOAD_HINT}`,
          'http_error',
        );
      }
      if (res.body.length > maxBytes) {
        throw new RemoteImageError('That logo image is larger than 2 MB.', 'too_large');
      }
      const kind = sniffFileKind(res.body);
      if (!kind || !ALLOWED_KINDS.has(kind)) {
        throw new RemoteImageError(
          `That logo link is not a PNG, JPEG, WebP or GIF image. ${UPLOAD_HINT}`,
          'not_an_image',
        );
      }
      return {
        body: res.body,
        contentType: contentTypeFromKind(kind),
        extension: kind === 'jpeg' ? 'jpg' : kind,
        finalUrl: url.href,
      };
    }
    throw new RemoteImageError(`That logo link redirects too many times. ${UPLOAD_HINT}`, 'too_many_redirects');
  } finally {
    clearTimeout(timer);
    active -= 1;
  }
}
