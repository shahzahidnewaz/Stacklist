import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface Attempt {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number | null;
}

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

  retryAfterSeconds(key: string, now = Date.now()): number {
    const attempt = this.attempts.get(key);
    if (!attempt?.lockedUntil) return 0;

    if (attempt.lockedUntil <= now) {
      this.attempts.delete(key);
      return 0;
    }
    return Math.ceil((attempt.lockedUntil - now) / 1000);
  }

  recordFailure(key: string, now = Date.now()): number {
    const existing = this.attempts.get(key);
    const expired = !existing || now - existing.firstFailureAt > this.windowMs;

    const attempt: Attempt = expired
      ? { failures: 1, firstFailureAt: now, lockedUntil: null }
      : { ...existing, failures: existing.failures + 1 };

    if (attempt.failures >= this.maxFailures) {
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
