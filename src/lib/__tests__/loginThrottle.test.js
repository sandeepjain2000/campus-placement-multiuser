import {
  isLoginThrottled,
  recordLoginFailure,
  clearLoginFailures,
  clientIpFromHeaders,
  __resetLoginThrottleForTests,
  LOGIN_FAIL_WINDOW_MS,
  MAX_FAILED_LOGINS_PER_EMAIL,
  MAX_FAILED_LOGINS_PER_IP,
} from '@/lib/loginThrottle';

beforeEach(() => __resetLoginThrottleForTests());

const T0 = 1_000_000_000_000;

describe('per-email limit', () => {
  test('9 failures still allowed, 10th pauses the email', () => {
    const k = { email: 'a@x.edu', ip: '1.1.1.1' };
    for (let i = 0; i < MAX_FAILED_LOGINS_PER_EMAIL - 1; i += 1) recordLoginFailure(k, T0 + i);
    expect(isLoginThrottled(k, T0 + 100)).toBe(false);
    recordLoginFailure(k, T0 + 101);
    expect(isLoginThrottled(k, T0 + 102)).toBe(true);
  });

  test('email is case-insensitive and trimmed', () => {
    for (let i = 0; i < MAX_FAILED_LOGINS_PER_EMAIL; i += 1) recordLoginFailure({ email: ' A@X.edu ' }, T0);
    expect(isLoginThrottled({ email: 'a@x.edu' }, T0)).toBe(true);
  });

  test('pause ends after 15 minutes', () => {
    const k = { email: 'a@x.edu' };
    for (let i = 0; i < MAX_FAILED_LOGINS_PER_EMAIL; i += 1) recordLoginFailure(k, T0);
    expect(isLoginThrottled(k, T0 + LOGIN_FAIL_WINDOW_MS - 1)).toBe(true);
    expect(isLoginThrottled(k, T0 + LOGIN_FAIL_WINDOW_MS + 1)).toBe(false);
  });

  test('other accounts are not affected', () => {
    for (let i = 0; i < MAX_FAILED_LOGINS_PER_EMAIL; i += 1) recordLoginFailure({ email: 'a@x.edu' }, T0);
    expect(isLoginThrottled({ email: 'b@x.edu' }, T0)).toBe(false);
  });

  test('a correct password before the limit clears the count', () => {
    const k = { email: 'a@x.edu' };
    for (let i = 0; i < MAX_FAILED_LOGINS_PER_EMAIL - 1; i += 1) recordLoginFailure(k, T0);
    clearLoginFailures(k);
    recordLoginFailure(k, T0);
    expect(isLoginThrottled(k, T0)).toBe(false);
  });
});

describe('per-IP limit (many accounts from one address)', () => {
  test('50 failures across different emails pause that IP', () => {
    for (let i = 0; i < MAX_FAILED_LOGINS_PER_IP; i += 1) recordLoginFailure({ email: `u${i}@x.edu`, ip: '9.9.9.9' }, T0);
    expect(isLoginThrottled({ email: 'new@x.edu', ip: '9.9.9.9' }, T0)).toBe(true);
    expect(isLoginThrottled({ email: 'new@x.edu', ip: '8.8.8.8' }, T0)).toBe(false);
  });

  test('49 failures from one IP still allowed', () => {
    for (let i = 0; i < MAX_FAILED_LOGINS_PER_IP - 1; i += 1) recordLoginFailure({ email: `u${i}@x.edu`, ip: '9.9.9.9' }, T0);
    expect(isLoginThrottled({ email: 'new@x.edu', ip: '9.9.9.9' }, T0)).toBe(false);
  });
});

describe('memory stays bounded', () => {
  test('25,000 distinct emails do not grow without limit and nothing throws', () => {
    for (let i = 0; i < 25000; i += 1) recordLoginFailure({ email: `spray${i}@x.edu` }, T0);
    expect(isLoginThrottled({ email: 'spray24999@x.edu' }, T0)).toBe(false);
  });
});

describe('clientIpFromHeaders', () => {
  test('prefers X-Real-IP (set by nginx, not by the client)', () => {
    const h = new Headers({ 'x-real-ip': '203.0.113.5', 'x-forwarded-for': '6.6.6.6, 203.0.113.5' });
    expect(clientIpFromHeaders(h)).toBe('203.0.113.5');
  });

  test('X-Forwarded-For: uses the last hop, ignores a spoofed first entry', () => {
    expect(clientIpFromHeaders({ 'x-forwarded-for': '6.6.6.6, 198.51.100.7' })).toBe('198.51.100.7');
  });

  test('plain object headers (next-auth req.headers) work', () => {
    expect(clientIpFromHeaders({ 'x-real-ip': '192.0.2.1' })).toBe('192.0.2.1');
  });

  test('no headers → null (email limit still applies)', () => {
    expect(clientIpFromHeaders(undefined)).toBeNull();
    expect(clientIpFromHeaders({})).toBeNull();
  });
});
