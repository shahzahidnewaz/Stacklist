import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PasswordService } from './password.service';

/** Reads the RFC 9457 body out of a ProblemException. */
function problemOf(fn: () => void): { code: string; detail: string } {
  try {
    fn();
  } catch (error) {
    if (error instanceof HttpException) {
      return error.getResponse() as { code: string; detail: string };
    }
    throw error;
  }
  throw new Error('Expected the password policy to reject this value');
}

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
    const problem = problemOf(() => service.assertMeetsPolicy('Ab1'));
    expect(problem.code).toBe('VALIDATION_FAILED');
    expect(problem.detail).toMatch(/8-64/);
  });

  it('rejects a password longer than 64 characters', () => {
    const problem = problemOf(() => service.assertMeetsPolicy('a1'.repeat(33)));
    expect(problem.code).toBe('VALIDATION_FAILED');
    expect(problem.detail).toMatch(/8-64/);
  });

  it('rejects a password with no digit', () => {
    const problem = problemOf(() => service.assertMeetsPolicy('onlyletters'));
    expect(problem.code).toBe('VALIDATION_FAILED');
    expect(problem.detail).toMatch(/letter and one digit/);
  });

  it('rejects a password with no letter', () => {
    const problem = problemOf(() => service.assertMeetsPolicy('12345678'));
    expect(problem.code).toBe('VALIDATION_FAILED');
    expect(problem.detail).toMatch(/letter and one digit/);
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
