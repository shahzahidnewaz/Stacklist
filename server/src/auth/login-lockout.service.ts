import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface Attempt {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number | null;
}

/**
 * FR-AUTH-04: 5 failed logins for one account within 15 minutes lock it; the 6th
 * attempt returns 429 TEMPORARILY_LOCKED with a Retry-After header.
 *
 * In-process by design: the SRS deploys a single API instance, and a shared store
 * would need Redis, which is not in the stack. If the API is ever scaled
 * horizontally this must move to a shared backend — see docs/DECISIONS.md.
 */
@Injectable()
export class LoginLockoutService {
  private readonly attempts = new Map<string, Attempt>();

  constructor(private readonly config: ConfigService) {}

  private get maxFailures(): number {
    return this.config.get<number>('LOGIN_MAX_FAILURES', 5);
  }

  private get windowMs(): number {
    return this.config.get<number>('LOGIN_WINDOW_MINUTES', 15) * 60 * 1000;
  }

  /** Seconds the caller must wait, or 0 when the account is not locked. */
  retryAfterSeconds(key: string, now = Date.now()): number {
    const attempt = this.attempts.get(key);
    if (!attempt?.lockedUntil) return 0;

    if (attempt.lockedUntil <= now) {
      this.attempts.delete(key);
      return 0;
    }
    return Math.ceil((attempt.lockedUntil - now) / 1000);
  }

  /** Returns the lock duration in seconds when this failure causes a lockout. */
  recordFailure(key: string, now = Date.now()): number {
    const existing = this.attempts.get(key);
    const expired = !existing || now - existing.firstFailureAt > this.windowMs;

    const attempt: Attempt = expired
      ? { failures: 1, firstFailureAt: now, lockedUntil: null }
      : { ...existing, failures: existing.failures + 1 };

    if (attempt.failures >= this.maxFailures) {
      // Lock for the remainder of the window, so a 6th attempt inside it is refused.
      attempt.lockedUntil = attempt.firstFailureAt + this.windowMs;
    }

    this.attempts.set(key, attempt);
    return attempt.lockedUntil ? Math.ceil((attempt.lockedUntil - now) / 1000) : 0;
  }

  recordSuccess(key: string): void {
    this.attempts.delete(key);
  }

  clear(): void {
    this.attempts.clear();
  }
}
