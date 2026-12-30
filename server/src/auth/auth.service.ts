import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import type { ChangePasswordDto, CreateUserDto, LoginDto, RegisterDto, UpdateProfileDto, UpdateUserDto } from './dto/auth.dto';
import { LoginLockoutService } from './login-lockout.service';
import { PasswordService } from './password.service';
import { TokenService, type IssuedTokens } from './token.service';

export interface AuthResult extends IssuedTokens {
  user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
    isActive: boolean;
    mustResetPw: boolean;
    createdAt: string;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly lockout: LoginLockoutService,
  ) {}

  async login(dto: LoginDto): Promise<AuthResult> {
    const key = dto.email.trim().toLowerCase();

    const lockedFor = this.lockout.retryAfterSeconds(key);
    if (lockedFor > 0) throw problems.temporarilyLocked(lockedFor);

    const user = await this.prisma.user.findUnique({ where: { email: key } });

    if (!user) {
      await this.passwords.verify(DUMMY_HASH, dto.password);
      this.lockout.recordFailure(key);
      throw problems.invalidCredentials();
    }

    const ok = await this.passwords.verify(user.passwordHash, dto.password);
    if (!ok || !user.isActive) {
      const locked = this.lockout.recordFailure(key);
      if (locked > 0) throw problems.temporarilyLocked(locked);
      throw problems.invalidCredentials();
    }

    this.lockout.recordSuccess(key);

    if (this.passwords.needsRehash(user.passwordHash)) {
      const upgraded = await this.passwords.hash(dto.password);
      await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: upgraded } });
    }

    const tokens = await this.tokens.issue(user.id, user.email, user.role);
    return { ...tokens, user: toUserResponse(user) };
  }

  async refresh(presented: string): Promise<AuthResult> {
    const rotated = await this.tokens.rotate(presented);
    if (!rotated) {
      throw problems.unauthenticated('The refresh token is invalid or has expired.');
    }

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: rotated.userId } });
    return { ...rotated.tokens, user: toUserResponse(user) };
  }

  async logout(presented: string | undefined): Promise<void> {
    if (presented) await this.tokens.revoke(presented);
  }

  async me(userId: bigint) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return toUserResponse(user);
  }

  async updateProfile(userId: bigint, dto: UpdateProfileDto) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { fullName: dto.fullName.trim() },
    });
    return toUserResponse(user);
  }

  async changePassword(userId: bigint, dto: ChangePasswordDto): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });

    const ok = await this.passwords.verify(user.passwordHash, dto.currentPassword);
    if (!ok) throw problems.currentPasswordWrong();

    if (dto.currentPassword === dto.newPassword) {
      throw problems.validation('The new password must differ from the current one.', {
        field: 'newPassword',
      });
    }

    const passwordHash = await this.passwords.hash(dto.newPassword);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash, mustResetPw: false },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  async listUsers(page: number, size: number) {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        orderBy: { id: 'asc' },
        skip: (page - 1) * size,
        take: size,
      }),
      this.prisma.user.count(),
    ]);

    return {
      items: rows.map(toUserResponse),
      page,
      size,
      total,
      totalPages: Math.max(1, Math.ceil(total / size)),
    };
  }

  async getUser(id: bigint) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw problems.notFound('No user with that id.');
    return toUserResponse(user);
  }

  async createUser(dto: CreateUserDto) {
    const email = dto.email.trim().toLowerCase();

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw problems.validation('That email is already registered.', { field: 'email' });
    }

    const passwordHash = await this.passwords.hash(dto.temporaryPassword);

    const user = await this.prisma.user.create({
      data: {
        email,
        fullName: dto.fullName.trim(),
        passwordHash,
        role: dto.role,
        mustResetPw: true,
      },
    });

    return toUserResponse(user);
  }

  async register(dto: RegisterDto): Promise<AuthResult> {
    const email = dto.email.trim().toLowerCase();

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw problems.validation('That email is already registered.', { field: 'email' });
    }

    const passwordHash = await this.passwords.hash(dto.password);

    const user = await this.prisma.user.create({
      data: {
        email,
        fullName: dto.fullName.trim(),
        passwordHash,
        role: 'MEMBER',
        mustResetPw: false,
      },
    });

    const tokens = await this.tokens.issue(user.id, user.email, user.role);
    return { ...tokens, user: toUserResponse(user) };
  }

  async saveAvatar(userId: bigint, file: { mimetype: string; buffer: Buffer } | undefined) {
    if (!file) throw problems.validation('An image file is required.', { field: 'file' });
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.mimetype)) {
      throw problems.validation('The avatar must be a PNG, JPEG, GIF or WebP image.', {
        field: 'file',
      });
    }
    if (file.buffer.byteLength > 2 * 1024 * 1024) {
      throw problems.validation('The avatar may not exceed 2 MB.', { field: 'file' });
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { avatar: file.buffer, avatarType: file.mimetype },
    });
    return { ok: true };
  }

  async readAvatar(userId: bigint) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { avatar: true, avatarType: true },
    });
    if (!user?.avatar || !user.avatarType) return null;
    return { data: user.avatar, mimeType: user.avatarType };
  }

  async clearAvatar(userId: bigint) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { avatar: null, avatarType: null },
    });
  }

  async updateUser(id: bigint, dto: UpdateUserDto, actingUserId: bigint) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw problems.notFound('No user with that id.');

    if (id === actingUserId && dto.isActive === false) {
      throw problems.validation('You cannot deactivate your own account.', { field: 'isActive' });
    }
    if (id === actingUserId && dto.role && dto.role !== target.role) {
      throw problems.validation('You cannot change your own role.', { field: 'role' });
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    const user = await this.prisma.user.update({ where: { id }, data });

    if (dto.isActive === false) await this.tokens.revokeAllForUser(id);

    return toUserResponse(user);
  }
}

const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$mYxQHcZegL4So4xO3MeSzQ$AtkOJEgp1VYTPiqh6PcDTZZrBFbo5YGYxhT/gstM86o';

function toUserResponse(user: {
  id: bigint;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  mustResetPw: boolean;
  createdAt: Date;
}) {
  return {
    id: user.id.toString(),
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    mustResetPw: user.mustResetPw,
    createdAt: user.createdAt.toISOString(),
  };
}
