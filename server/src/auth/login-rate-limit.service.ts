import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface Result {
  allowed: boolean;
  retryAfterSeconds: number;
}

@Injectable()
export class LoginRateLimitService {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly config: ConfigService) {}

  private get maxRequests(): number {
    const value = Number(this.config.get<string | number>('LOGIN_IP_MAX_REQUESTS', 10));
    return Number.isFinite(value) && value > 0 ? value : 10;
  }

  private get windowMs(): number {
    const value = Number(this.config.get<string | number>('LOGIN_IP_WINDOW_SECONDS', 60));
    return (Number.isFinite(value) && value > 0 ? value : 60) * 1000;
  }

  /**
   * Sliding window rather than a fixed one, so a burst cannot straddle a boundary and
   * briefly allow twice the limit. Only timestamps inside the window are kept, which
   * bounds memory per address to the limit itself.
   */
  consume(ip: string, now = Date.now()): Result {
    const limit = this.maxRequests;
    const window = this.windowMs;
    const cutoff = now - window;

    const recent = (this.hits.get(ip) ?? []).filter((at) => at > cutoff);

    if (recent.length >= limit) {
      this.hits.set(ip, recent);
      const oldest = recent[0];
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + window - now) / 1000)) };
    }

    recent.push(now);
    this.hits.set(ip, recent);

    if (this.hits.size > 5000) this.prune(cutoff);

    return { allowed: true, retryAfterSeconds: 0 };
  }

  clear(): void {
    this.hits.clear();
  }

  private prune(cutoff: number): void {
    for (const [ip, timestamps] of this.hits) {
      if (timestamps.every((at) => at <= cutoff)) this.hits.delete(ip);
    }
  }
}
