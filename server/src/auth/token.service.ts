import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { SystemRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.module';
import type { AccessTokenPayload } from './jwt.strategy';

export interface IssuedTokens {
  accessToken: string;

  refreshToken: string;
  expiresIn: number;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async issue(userId: bigint, email: string, role: SystemRole): Promise<IssuedTokens> {
    const payload: AccessTokenPayload = { sub: userId.toString(), email, role };
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.config.get<string>('JWT_ACCESS_TTL', '15m') as `${number}m`,
    });

    const refreshToken = randomBytes(48).toString('base64url');

    const ttlDays = Number(this.config.get<string | number>('JWT_REFRESH_TTL_DAYS', 7)) || 7;

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hash(refreshToken),
        expiresAt: new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000),
      },
    });

    return { accessToken, refreshToken, expiresIn: this.accessTtlSeconds() };
  }

  async rotate(presented: string): Promise<{ tokens: IssuedTokens; userId: bigint } | null> {
    const tokenHash = this.hash(presented);

    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { id: true, email: true, role: true, isActive: true } } },
    });

    if (!stored) return null;

    if (stored.revokedAt) {
      // A token revoked by logout or deactivation is simply dead; treating that as
      // compromise would sign a legitimate user out of every device they own.
      if (!stored.replacedBy) return null;

      // The token was rotated. If its replacement is still live, this is a duplicate
      // submission from a second tab or a retry, not a theft — refuse it without
      // destroying the session. Only once the replacement has itself been consumed
      // does reuse prove the token was stolen.
      const successor = await this.prisma.refreshToken.findUnique({
        where: { tokenHash: stored.replacedBy },
        select: { revokedAt: true },
      });

      // No successor row yet means the winning refresh has not recorded its
      // replacement, which is a race rather than a theft.
      if (!successor || !successor.revokedAt) return null;

      await this.revokeAllForUser(stored.userId);
      return null;
    }

    if (stored.expiresAt.getTime() <= Date.now()) return null;
    if (!stored.user.isActive) return null;

    // Claim the token before issuing its replacement. Without this, two concurrent
    // refreshes both read the token as live, both rotate it, and the loser's token
    // looks like reuse on its next use — signing the user out everywhere.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (claimed.count === 0) return null;

    const tokens = await this.issue(stored.user.id, stored.user.email, stored.user.role);

    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { replacedBy: this.hash(tokens.refreshToken) },
    });

    return { tokens, userId: stored.userId };
  }

  async revoke(presented: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: this.hash(presented), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllForUser(userId: bigint): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  accessTtlSeconds(): number {
    const ttl = this.config.get<string>('JWT_ACCESS_TTL', '15m');
    const match = /^(\d+)([smhd])$/.exec(ttl);
    if (!match) return 900;
    const value = Number(match[1]);
    const unit = { s: 1, m: 60, h: 3600, d: 86400 }[match[2] as 's' | 'm' | 'h' | 'd'];
    return value * unit;
  }

  private hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
