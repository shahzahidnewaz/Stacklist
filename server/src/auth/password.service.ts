import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hash, parseOptions, verify } from '@node-rs/argon2';
import { problems } from '../common/problem-details.exception';

const MIN_LENGTH = 8;
const MAX_LENGTH = 64;

@Injectable()
export class PasswordService {
  constructor(private readonly config: ConfigService) {}

  private numeric(key: string, fallback: number): number {
    const value = Number(this.config.get<string | number>(key, fallback));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  }

  async hash(password: string): Promise<string> {
    this.assertMeetsPolicy(password);
    return hash(password, {
      algorithm: 2,
      memoryCost: this.numeric('ARGON2_MEMORY_KIB', 19456),
      timeCost: this.numeric('ARGON2_ITERATIONS', 2),
      parallelism: this.numeric('ARGON2_PARALLELISM', 1),
    });
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  needsRehash(passwordHash: string): boolean {
    try {
      const stored = parseOptions(passwordHash);
      return (
        stored.memoryCost < this.numeric('ARGON2_MEMORY_KIB', 19456) ||
        stored.timeCost < this.numeric('ARGON2_ITERATIONS', 2)
      );
    } catch {
      return true;
    }
  }

  assertMeetsPolicy(password: string): void {
    if (password.length < MIN_LENGTH || password.length > MAX_LENGTH) {
      throw problems.validation(`Password must be ${MIN_LENGTH}-${MAX_LENGTH} characters long.`, {
        field: 'password',
      });
    }
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      throw problems.validation('Password must contain at least one letter and one digit.', {
        field: 'password',
      });
    }
  }
}
