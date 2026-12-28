import { ConfigService } from '@nestjs/config';
import { PasswordService } from './password.service';

describe('PasswordService (NFR-SEC-01)', () => {
  const service = new PasswordService(
    new ConfigService({
      ARGON2_MEMORY_KIB: 19456,
      ARGON2_ITERATIONS: 2,
      ARGON2_PARALLELISM: 1,
    }),
  );

  it('accepts a password with a letter and a digit', () => {
    expect(() => service.assertMeetsPolicy('Devtrack2026')).not.toThrow();
  });

  it('rejects a password shorter than 8 characters', () => {
    expect(() => service.assertMeetsPolicy('Ab1')).toThrow(/8-64/);
  });

  it('rejects a password longer than 64 characters', () => {
    expect(() => service.assertMeetsPolicy(`${'a1'.repeat(33)}`)).toThrow(/8-64/);
  });

  it('rejects a password with no digit', () => {
    expect(() => service.assertMeetsPolicy('onlyletters')).toThrow(/letter and one digit/);
  });

  it('rejects a password with no letter', () => {
    expect(() => service.assertMeetsPolicy('12345678')).toThrow(/letter and one digit/);
  });

  it('hashes with Argon2id at the configured cost', async () => {
    const hash = await service.hash('Devtrack2026');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).toContain('m=19456');
    expect(hash).toContain('t=2');
  });

  it('produces a different hash each time', async () => {
    const [a, b] = await Promise.all([service.hash('Devtrack2026'), service.hash('Devtrack2026')]);
    expect(a).not.toBe(b);
  });

  it('verifies the correct password and rejects a wrong one', async () => {
    const hash = await service.hash('Devtrack2026');
    await expect(service.verify(hash, 'Devtrack2026')).resolves.toBe(true);
    await expect(service.verify(hash, 'WrongPass123')).resolves.toBe(false);
  });

  it('returns false rather than throwing for a malformed hash', async () => {
    await expect(service.verify('not-a-hash', 'Devtrack2026')).resolves.toBe(false);
  });

  it('flags a hash made with weaker parameters for rehashing', () => {
    // m=8192 is below the 19 MiB policy.
    const weak = '$argon2id$v=19$m=8192,t=2,p=1$c3RhY2tsaXN0LXNhbHQ$Yl5c1kS0Xr0h4dQ0hZ2b0o7Q0e1c3b0a9d6f5e4d3c2b1a0';
    expect(service.needsRehash(weak)).toBe(true);
  });

  it('does not flag a hash made at the current policy', async () => {
    const hash = await service.hash('Devtrack2026');
    expect(service.needsRehash(hash)).toBe(false);
  });

  it('treats an unparseable hash as needing a rehash', () => {
    expect(service.needsRehash('garbage')).toBe(true);
  });
});
