import { createRateLimiter, getSharedRateLimiter, __resetSharedRateLimiterForTests } from '@/lib/aiSearch/rateLimiter';

describe('createRateLimiter', () => {
  it('allows exactly `limit` calls per minute and then refuses with a retry time', () => {
    const rl = createRateLimiter({ limit: 10 });
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i += 1) expect(rl.check('u1', t0 + i).allowed).toBe(true);
    const blocked = rl.check('u1', t0 + 10);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
    expect(blocked.retryAfterSec).toBeLessThanOrEqual(60);
  });

  it('the window slides: a slot frees up 60 seconds after the oldest call', () => {
    const rl = createRateLimiter({ limit: 2 });
    expect(rl.check('u', 0).allowed).toBe(true);
    expect(rl.check('u', 1000).allowed).toBe(true);
    expect(rl.check('u', 30_000).allowed).toBe(false);
    expect(rl.check('u', 59_999).allowed).toBe(false);
    expect(rl.check('u', 60_000).allowed).toBe(true); // the first call just expired
    expect(rl.check('u', 60_500).allowed).toBe(false);
  });

  it('keeps users independent', () => {
    const rl = createRateLimiter({ limit: 1 });
    expect(rl.check('a', 0).allowed).toBe(true);
    expect(rl.check('a', 1).allowed).toBe(false);
    expect(rl.check('b', 1).allowed).toBe(true);
  });

  it('a refused check does not extend the block (no self-perpetuating lockout)', () => {
    const rl = createRateLimiter({ limit: 1 });
    rl.check('u', 0);
    for (let t = 1; t < 50_000; t += 5000) expect(rl.check('u', t).allowed).toBe(false);
    expect(rl.check('u', 60_000).allowed).toBe(true);
  });

  it('remaining counts down', () => {
    const rl = createRateLimiter({ limit: 3 });
    expect(rl.check('u', 0).remaining).toBe(2);
    expect(rl.check('u', 1).remaining).toBe(1);
    expect(rl.check('u', 2).remaining).toBe(0);
  });

  it('prunes expired keys and caps the number of tracked keys', () => {
    const rl = createRateLimiter({ limit: 5, maxKeys: 50 });
    for (let i = 0; i < 200; i += 1) rl.check(`k${i}`, i);
    expect(rl.size()).toBeLessThanOrEqual(50);
    // after the window, old keys disappear on the next sweep
    const rl2 = createRateLimiter({ limit: 5, maxKeys: 10 });
    for (let i = 0; i < 10; i += 1) rl2.check(`k${i}`, 0);
    rl2.check('later', 120_000);
    rl2.check('later2', 120_001);
    for (let i = 0; i < 12; i += 1) rl2.check(`z${i}`, 120_002);
    expect(rl2.size()).toBeLessThanOrEqual(12);
  });
});

describe('getSharedRateLimiter', () => {
  beforeEach(() => __resetSharedRateLimiterForTests());
  it('is one limiter per process and is rebuilt when the configured limit changes', () => {
    const a = getSharedRateLimiter(10);
    expect(getSharedRateLimiter(10)).toBe(a);
    a.check('u', 0);
    const b = getSharedRateLimiter(5);
    expect(b).not.toBe(a);
    expect(b.limit).toBe(5);
  });
});