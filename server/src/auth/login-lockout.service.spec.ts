import { ConfigService } from '@nestjs/config';
import { LoginLockoutService } from './login-lockout.service';

describe('LoginLockoutService (FR-AUTH-04)', () => {
  const config = new ConfigService({
    LOGIN_MAX_FAILURES: 5,
    LOGIN_WINDOW_MINUTES: 15,
  });
  const WINDOW = 15 * 60 * 1000;
  let service: LoginLockoutService;

  beforeEach(() => {
    service = new LoginLockoutService(config);
  });

  it('does not lock before the 5th failure', () => {
    const now = 1_000_000;
    for (let i = 0; i < 4; i += 1) {
      expect(service.recordFailure('a@b.c', now)).toBe(0);
    }
    expect(service.retryAfterSeconds('a@b.c', now)).toBe(0);
  });

  it('locks on the 5th failure and reports the remaining seconds', () => {
    const now = 1_000_000;
    for (let i = 0; i < 4; i += 1) {
      service.recordFailure('a@b.c', now);
    }

    const lockedFor = service.recordFailure('a@b.c', now);
    expect(lockedFor).toBe(WINDOW / 1000);
    expect(service.retryAfterSeconds('a@b.c', now)).toBe(900);
  });

  it('counts only failures inside the window', () => {
    const now = 1_000_000;
    // Four failures, then a gap longer than the window.
    for (let i = 0; i < 4; i += 1) service.recordFailure('a@b.c', now);
    expect(service.recordFailure('a@b.c', now + WINDOW + 1)).toBe(0);
    expect(service.retryAfterSeconds('a@b.c', now + WINDOW + 1)).toBe(0);
  });

  it('releases the lock once the window passes', () => {
    const now = 1_000_000;
    for (let i = 0; i < 5; i += 1) service.recordFailure('a@b.c', now);
    expect(service.retryAfterSeconds('a@b.c', now)).toBeGreaterThan(0);

    expect(service.retryAfterSeconds('a@b.c', now + WINDOW + 1)).toBe(0);
  });

  it('clears the counter on a successful login', () => {
    const now = 1_000_000;
    for (let i = 0; i < 4; i += 1) service.recordFailure('a@b.c', now);

    service.recordSuccess('a@b.c');

    // Would have been the 5th failure; after success it starts over.
    expect(service.recordFailure('a@b.c', now)).toBe(0);
  });

  it('tracks accounts independently', () => {
    const now = 1_000_000;
    for (let i = 0; i < 5; i += 1) service.recordFailure('a@b.c', now);

    expect(service.retryAfterSeconds('a@b.c', now)).toBeGreaterThan(0);
    expect(service.retryAfterSeconds('other@b.c', now)).toBe(0);
  });
});
