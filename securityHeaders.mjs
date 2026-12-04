/**
 * Shared HTTP security headers + CSP builders for PlacementHub.
 * Used by next.config.mjs (static asset baseline) and src/middleware.js (per-request nonces).
 */

/**
 * HTTPS-only headers belong on the public site, not on localhost.
 * NEXTAUTH_URL / NEXT_PUBLIC_APP_URL names the public origin. The request
 * host has to match it. A direct hit on localhost:3001 stays plain HTTP,
 * which is what InternSafar already does (no upgrade-insecure-requests).
 * @param {{ isProd?: boolean, appOrigin?: string, host?: string }} opts
 */
export function shouldForceHttps(opts = {}) {
  const isProd = opts.isProd ?? process.env.NODE_ENV === 'production';
  if (!isProd) return false;
  let originUrl;
  try {
    originUrl = new URL(String(opts.appOrigin || ''));
  } catch {
    return false;
  }
  if (originUrl.protocol !== 'https:') return false;
  const configured = originUrl.hostname.toLowerCase();
  if (configured === 'localhost' || configured === '127.0.0.1' || configured === '::1') return false;
  const seen = requestHostname(opts.host);
  if (!seen || seen === 'localhost' || seen === '127.0.0.1' || seen === '::1') return false;
  return seen === configured;
}

function requestHostname(hostHeader) {
  const raw = String(hostHeader || '').trim().toLowerCase();
  if (!raw) return '';
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']');
    return end === -1 ? '' : raw.slice(1, end);
  }
  return raw.split(':')[0];
}

/**
 * The only external origin the browser talks to is our own S3 bucket (presigned uploads,
 * logos, photos). Names the bucket host and the regional path-style host instead of all of https:.
 * Returns [] when storage is not configured, so the policy falls back to 'self' only.
 * @param {{ bucket?: string, region?: string }} [opts]
 * @returns {string[]}
 */
export function storageSources(opts = {}) {
  const bucket = String(opts.bucket ?? process.env.S3_BUCKET_NAME ?? '').trim().toLowerCase();
  const region = String(opts.region ?? process.env.AWS_REGION ?? '').trim().toLowerCase();
  const safe = /^[a-z0-9][a-z0-9.-]*$/;
  if (!bucket || !region || !safe.test(bucket) || !safe.test(region)) return [];
  return [`https://${bucket}.s3.${region}.amazonaws.com`, `https://s3.${region}.amazonaws.com`];
}

/**
 * @param {{ nonce?: string, isDev?: boolean, upgradeInsecureRequests?: boolean, storage?: string[] }} [opts]
 * @returns {string}
 */
export function buildContentSecurityPolicy(opts = {}) {
  const isDev = opts.isDev ?? process.env.NODE_ENV !== 'production';
  const nonce = opts.nonce ? String(opts.nonce) : '';
  const upgradeInsecureRequests = opts.upgradeInsecureRequests === true;

  const scriptSrc = nonce
    ? [
        "'self'",
        `'nonce-${nonce}'`,
        "'strict-dynamic'",
        ...(isDev ? ["'unsafe-eval'"] : []),
      ].join(' ')
    : // Static / asset responses (no per-request nonce): no unsafe-inline / unsafe-eval.
      ["'self'", ...(isDev ? ["'unsafe-eval'"] : [])].join(' ');

  // Chrome checks React's style={{…}} (CSSOM) against style-src, not style-src-attr.
  // A nonce in style-src makes 'unsafe-inline' ignored, so those styles were blocked.
  // Keep the nonce on style elements only. Scripts stay nonce-only.
  const styleSrc = "'self' 'unsafe-inline'";
  const styleSrcElem = nonce
    ? `'self' 'nonce-${nonce}'`
    : "'self'";

  const storage = (opts.storage ?? storageSources()).join(' ');
  const withStorage = (base) => (storage ? `${base} ${storage}` : base);
  // Dev server hot reload uses a websocket back to the dev host.
  const connectBase = isDev ? "'self' ws: wss:" : "'self'";

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    `style-src-elem ${styleSrcElem}`,
    // HTML style attributes. React also sets styles through CSSOM, covered by style-src above.
    "style-src-attr 'unsafe-inline'",
    withStorage("img-src 'self' data: blob:"),
    "font-src 'self' data:",
    withStorage(`connect-src ${connectBase}`),
    withStorage("media-src 'self' blob:"),
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    ...(upgradeInsecureRequests ? ['upgrade-insecure-requests'] : []),
  ];

  return directives.join('; ');
}

/**
 * Non-CSP security headers (safe on HTML and static assets).
 * @param {{ isProd?: boolean, appOrigin?: string, includeHsts?: boolean }} [opts]
 * @returns {{ key: string, value: string }[]}
 */
export function buildSecurityHeaderList(opts = {}) {
  const isProd = opts.isProd ?? process.env.NODE_ENV === 'production';
  const appOrigin = opts.appOrigin || '';
  const includeHsts = opts.includeHsts ?? isProd;

  /** @type {{ key: string, value: string }[]} */
  const headers = [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value:
        'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
    // COEP omitted: require-corp breaks common HTTPS media (S3/Supabase) without CORP on those origins.
  ];

  if (includeHsts) {
    headers.push({
      key: 'Strict-Transport-Security',
      value: 'max-age=31536000; includeSubDomains; preload',
    });
  }

  if (appOrigin) {
    headers.push({ key: 'Access-Control-Allow-Origin', value: appOrigin });
  }

  return headers;
}

/**
 * Apply security headers onto a NextResponse (mutates and returns it).
 * @param {import('next/server').NextResponse} response
 * @param {{ nonce?: string, isDev?: boolean, isProd?: boolean, appOrigin?: string, host?: string, upgradeInsecureRequests?: boolean, includeHsts?: boolean }} [opts]
 */
export function applySecurityHeaders(response, opts = {}) {
  const list = buildSecurityHeaderList(opts);
  for (const { key, value } of list) {
    response.headers.set(key, value);
  }
  response.headers.set(
    'Content-Security-Policy',
    buildContentSecurityPolicy({
      nonce: opts.nonce,
      isDev: opts.isDev,
      upgradeInsecureRequests: opts.upgradeInsecureRequests,
    }),
  );
  return response;
}
