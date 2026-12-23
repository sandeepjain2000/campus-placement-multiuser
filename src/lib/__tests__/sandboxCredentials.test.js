/** @jest-environment node */

const bcrypt = require('bcryptjs');

describe('sandboxCredentials (starting password for app-created accounts, from env)', () => {
  const original = process.env.SANDBOX_DEFAULT_PASSWORD;
  afterEach(() => {
    if (original === undefined) delete process.env.SANDBOX_DEFAULT_PASSWORD;
    else process.env.SANDBOX_DEFAULT_PASSWORD = original;
    jest.resetModules();
  });

  it('refuses to create accounts when the env value is missing (no hard-coded fallback)', () => {
    delete process.env.SANDBOX_DEFAULT_PASSWORD;
    const { getSandboxDefaultPassword, getSandboxPasswordHash } = require('@/lib/sandboxCredentials');
    expect(() => getSandboxDefaultPassword()).toThrow(/SANDBOX_DEFAULT_PASSWORD is not set/);
    expect(() => getSandboxPasswordHash()).toThrow(/SANDBOX_DEFAULT_PASSWORD is not set/);
  });

  it('returns the env password and a bcrypt hash that verifies against it, computed once', () => {
    process.env.SANDBOX_DEFAULT_PASSWORD = 'Example-Start-1';
    const { getSandboxDefaultPassword, getSandboxPasswordHash } = require('@/lib/sandboxCredentials');
    expect(getSandboxDefaultPassword()).toBe('Example-Start-1');
    const hash = getSandboxPasswordHash();
    expect(bcrypt.compareSync('Example-Start-1', hash)).toBe(true);
    expect(getSandboxPasswordHash()).toBe(hash);
  });

  it('re-hashes if the env value changes', () => {
    process.env.SANDBOX_DEFAULT_PASSWORD = 'Example-Start-1';
    const { getSandboxPasswordHash } = require('@/lib/sandboxCredentials');
    const first = getSandboxPasswordHash();
    process.env.SANDBOX_DEFAULT_PASSWORD = 'Example-Start-2';
    const second = getSandboxPasswordHash();
    expect(second).not.toBe(first);
    expect(bcrypt.compareSync('Example-Start-2', second)).toBe(true);
  });
});
