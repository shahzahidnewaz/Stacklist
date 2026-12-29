import { ConfigService } from '@nestjs/config';
import { LoginRateLimitService } from './login-rate-limit.service';

describe('LoginRateLimitService', () => {
  const config = new ConfigService({
    LOGIN_IP_MAX_REQUESTS: 10,
    LOGIN_IP_WINDOW_SECONDS: 60,
  });
  const WINDOW = 60_000;
  let service: LoginRateLimitService;

  beforeEach(() => {
    service = new LoginRateLimitService(config);
  });

  it('allows requests up to the limit', () => {
    const now = 1_000_000;
    for (let i = 0; i < 10; i += 1) {
      expect(service.consume('1.2.3.4', now).allowed).toBe(true);
    }
  });

  it('refuses the request after the limit and reports a wait', () => {
    const now = 1_000_000;
    for (let i = 0; i < 10; i += 1) service.consume('1.2.3.4', now);

    const result = service.consume('1.2.3.4', now);
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
    expect(result.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it('allows again once the window has passed', () => {
    const now = 1_000_000;
    for (let i = 0; i < 10; i += 1) service.consume('1.2.3.4', now);
    expect(service.consume('1.2.3.4', now).allowed).toBe(false);

    expect(service.consume('1.2.3.4', now + WINDOW + 1).allowed).toBe(true);
  });

  it('slides rather than resetting on a boundary', () => {
    const now = 1_000_000;
    // Nine requests, then one more halfway through the window.
    for (let i = 0; i < 9; i += 1) service.consume('1.2.3.4', now);
    expect(service.consume('1.2.3.4', now + WINDOW / 2).allowed).toBe(true);

    // The tenth is refused because the first nine are still inside the window.
    expect(service.consume('1.2.3.4', now + WINDOW / 2).allowed).toBe(false);

    // Once the earliest requests age out, capacity returns.
    expect(service.consume('1.2.3.4', now + WINDOW + 1).allowed).toBe(true);
  });

  it('counts each address separately', () => {
    const now = 1_000_000;
    for (let i = 0; i < 10; i += 1) service.consume('1.2.3.4', now);

    expect(service.consume('1.2.3.4', now).allowed).toBe(false);
    expect(service.consume('5.6.7.8', now).allowed).toBe(true);
  });

  it('does not accumulate timestamps outside the window', () => {
    const now = 1_000_000;
    for (let i = 0; i < 10; i += 1) service.consume('1.2.3.4', now);

    for (let i = 0; i < 10; i += 1) {
      expect(service.consume('1.2.3.4', now + WINDOW * (i + 1) + 1).allowed).toBe(true);
    }
  });

  it('clears all state', () => {
    const now = 1_000_000;
    for (let i = 0; i < 10; i += 1) service.consume('1.2.3.4', now);
    expect(service.consume('1.2.3.4', now).allowed).toBe(false);

    service.clear();
    expect(service.consume('1.2.3.4', now).allowed).toBe(true);
  });
});
