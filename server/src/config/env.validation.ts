import { plainToInstance } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export class EnvConfig {
  @IsString()
  NODE_ENV = 'development';

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsString()
  @IsNotEmpty()
  DIRECT_DATABASE_URL!: string;

  @IsString()
  @IsNotEmpty()
  CORS_ORIGIN = 'http://localhost:5173';

  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @MinLength(32)
  JWT_REFRESH_SECRET!: string;

  @IsString()
  JWT_ACCESS_TTL = '15m';

  @IsInt()
  @Min(1)
  @Max(90)
  JWT_REFRESH_TTL_DAYS = 7;

  @IsInt()
  @Min(19456)
  ARGON2_MEMORY_KIB = 19456;

  @IsInt()
  @Min(2)
  ARGON2_ITERATIONS = 2;

  @IsInt()
  @Min(1)
  ARGON2_PARALLELISM = 1;

  @IsInt()
  @Min(1)
  LOGIN_MAX_FAILURES = 5;

  @IsInt()
  @Min(1)
  LOGIN_WINDOW_MINUTES = 15;

  @IsInt()
  @Min(1)
  LOGIN_IP_MAX_REQUESTS = 10;

  @IsInt()
  @Min(1)
  LOGIN_IP_WINDOW_SECONDS = 60;

  @IsBoolean()
  COOKIE_SECURE = false;
}

export function validateEnv(raw: Record<string, unknown>): EnvConfig {
  const parsed = plainToInstance(EnvConfig, {
    ...raw,
    PORT: toInt(raw.PORT, 3000),
    JWT_REFRESH_TTL_DAYS: toInt(raw.JWT_REFRESH_TTL_DAYS, 7),
    ARGON2_MEMORY_KIB: toInt(raw.ARGON2_MEMORY_KIB, 19456),
    ARGON2_ITERATIONS: toInt(raw.ARGON2_ITERATIONS, 2),
    ARGON2_PARALLELISM: toInt(raw.ARGON2_PARALLELISM, 1),
    LOGIN_MAX_FAILURES: toInt(raw.LOGIN_MAX_FAILURES, 5),
    LOGIN_WINDOW_MINUTES: toInt(raw.LOGIN_WINDOW_MINUTES, 15),
    LOGIN_IP_MAX_REQUESTS: toInt(raw.LOGIN_IP_MAX_REQUESTS, 10),
    LOGIN_IP_WINDOW_SECONDS: toInt(raw.LOGIN_IP_WINDOW_SECONDS, 60),
    COOKIE_SECURE: toBool(raw.COOKIE_SECURE, false),
  });

  const errors = validateSync(parsed, { skipMissingProperties: false });
  if (errors.length > 0) {
    const detail = errors.map((e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`).join('; ');
    throw new Error(`Invalid environment configuration — ${detail}`);
  }

  return parsed;
}

function toInt(value: unknown, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : Number.NaN;
}

function toBool(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return value === 'true' || value === true;
}
