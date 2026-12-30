import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';

export const DEFAULT_TIMER_LIMIT_MINUTES = 120;

export function elapsedMinutes(startedAt: Date, now: Date, limitMinutes?: number | null): number {
  const raw = Math.ceil((now.getTime() - startedAt.getTime()) / 60_000);
  const capped = limitMinutes ? Math.min(raw, limitMinutes) : raw;
  return Math.max(1, capped);
}

@Injectable()
export class TimeService implements OnModuleDestroy {
  private readonly logger = new Logger(TimeService.name);
  private handle: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    this.handle = setInterval(() => {
      void this.stopExpiredTimers();
    }, 60_000);
    this.handle.unref?.();
  }

  onModuleDestroy(): void {
    if (this.handle) clearInterval(this.handle);
  }

  async stopExpiredTimers(): Promise<number> {
    const now = new Date();

    const running = await this.prisma.issue.findMany({
      where: { timerStartedAt: { not: null }, deletedAt: null },
      select: {
        id: true,
        assigneeId: true,
        timerStartedAt: true,
        timerLimitMinutes: true,
      },
    });

    let stopped = 0;

    for (const issue of running) {
      if (!issue.timerStartedAt) continue;
      const limit = issue.timerLimitMinutes ?? DEFAULT_TIMER_LIMIT_MINUTES;
      const due = issue.timerStartedAt.getTime() + limit * 60_000;
      if (now.getTime() < due) continue;

      try {
        await this.prisma.$transaction([
          this.prisma.issue.update({
            where: { id: issue.id },
            data: { timerStartedAt: null, timerLimitMinutes: null },
          }),
          this.prisma.timeLog.create({
            data: {
              issueId: issue.id,
              userId: issue.assigneeId ?? (await this.reporterOf(issue.id)),
              minutes: elapsedMinutes(issue.timerStartedAt, now, limit),
              spentOn: new Date(now.toISOString().slice(0, 10)),
              note: 'Work timer (auto-stopped)',
            },
          }),
        ]);
        stopped += 1;
      } catch (error) {
        this.logger.warn(`Could not auto-stop the timer on issue ${issue.id}: ${String(error)}`);
      }
    }

    return stopped;
  }

  async listLogs(issueId: bigint) {
    const rows = await this.prisma.timeLog.findMany({
      where: { issueId },
      orderBy: [{ spentOn: 'desc' }, { id: 'desc' }],
      include: { user: { select: { id: true, fullName: true } } },
    });

    return rows.map((row) => ({
      id: row.id.toString(),
      minutes: row.minutes,
      spentOn: row.spentOn.toISOString().slice(0, 10),
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      user: { id: row.user.id.toString(), fullName: row.user.fullName },
    }));
  }

  async addLog(
    issueId: bigint,
    userId: bigint,
    input: { minutes: number; spentOn?: string; note?: string },
  ) {
    const spentOn = input.spentOn ? new Date(input.spentOn) : new Date();
    const row = await this.prisma.timeLog.create({
      data: {
        issueId,
        userId,
        minutes: input.minutes,
        spentOn: new Date(spentOn.toISOString().slice(0, 10)),
        note: input.note?.trim() ?? '',
      },
      include: { user: { select: { id: true, fullName: true } } },
    });

    return {
      id: row.id.toString(),
      minutes: row.minutes,
      spentOn: row.spentOn.toISOString().slice(0, 10),
      note: row.note,
      createdAt: row.createdAt.toISOString(),
      user: { id: row.user.id.toString(), fullName: row.user.fullName },
    };
  }

  async removeLog(issueId: bigint, logId: string, actorId: bigint, isPm: boolean) {
    if (!/^\d+$/.test(logId)) throw problems.notFound('No time log with that id.');

    const row = await this.prisma.timeLog.findFirst({
      where: { id: BigInt(logId), issueId },
      select: { id: true, userId: true },
    });
    if (!row) throw problems.notFound('No time log with that id.');
    if (row.userId !== actorId && !isPm) {
      throw problems.forbiddenRole('You can only delete your own time log.');
    }

    await this.prisma.timeLog.delete({ where: { id: row.id } });
  }

  private async reporterOf(issueId: bigint): Promise<bigint> {
    const issue = await this.prisma.issue.findUniqueOrThrow({
      where: { id: issueId },
      select: { reporterId: true },
    });
    return issue.reporterId;
  }
}
