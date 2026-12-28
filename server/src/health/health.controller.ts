import { Controller, Get, HttpStatus, Res, SetMetadata } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.module';
import { IS_PUBLIC_KEY } from '../auth/jwt-auth.guard';

const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** NFR-OPS-02: /health and /ready, monitored every minute by Uptime Kuma. */
@ApiTags('health')
@Controller()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Liveness: the process is up. Must not depend on anything external. */
  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Liveness probe' })
  health() {
    return { status: 'ok', uptimeSeconds: Math.floor(process.uptime()) };
  }

  /**
   * Readiness: the process can serve traffic, i.e. it can reach PostgreSQL.
   * Returns 503 when the database is unreachable so the load balancer takes the
   * instance out of rotation instead of sending it traffic it cannot serve.
   */
  @Public()
  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe — 503 when PostgreSQL is unreachable' })
  async ready(@Res({ passthrough: true }) res: Response) {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', database: 'up' };
    } catch {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: 'error', database: 'down' };
    }
  }
}
