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


      if (!stored.replacedBy) return null;





      const successor = await this.prisma.refreshToken.findUnique({
        where: { tokenHash: stored.replacedBy },
        select: { revokedAt: true },
      });



      if (!successor || !successor.revokedAt) return null;

      await this.revokeChain(stored.id);
      return null;
    }

    if (stored.expiresAt.getTime() <= Date.now()) return null;
    if (!stored.user.isActive) return null;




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


  async revokeChain(fromTokenId: bigint): Promise<void> {
    const chain = await this.prisma.refreshToken.findMany({
      select: { id: true, tokenHash: true, replacedBy: true },
    });

    const byHash = new Map(chain.map((row) => [row.tokenHash, row]));
    const ids: bigint[] = [];
    let cursor = chain.find((row) => row.id === fromTokenId);

    while (cursor) {
      ids.push(cursor.id);
      cursor = cursor.replacedBy ? byHash.get(cursor.replacedBy) : undefined;
    }

    if (ids.length === 0) return;

    await this.prisma.refreshToken.updateMany({
      where: { id: { in: ids }, revokedAt: null },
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
