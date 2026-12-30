import { Injectable } from '@nestjs/common';
import type { NotificationType, Prisma } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';

type Tx = Prisma.TransactionClient;

export interface NotifyEntry {
  userId: bigint;
  type: NotificationType;
  issueId: bigint | null;
  actorId: bigint;
  message: string;
  link?: string;
  projectId?: bigint;
}

const CHAT_TYPES: NotificationType[] = ['CHAT_MENTION', 'CHAT_REPLY'];

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async notify(tx: Tx, ...entries: NotifyEntry[]): Promise<void> {
    const wanted = entries.filter((entry) => entry.userId !== entry.actorId);
    if (wanted.length === 0) return;

    const issueIds = [
      ...new Set(wanted.filter((e) => !e.projectId && e.issueId).map((e) => e.issueId as bigint)),
    ];

    const owners = new Map<string, bigint>();
    if (issueIds.length > 0) {
      const rows = await tx.issue.findMany({
        where: { id: { in: issueIds } },
        select: { id: true, projectId: true },
      });
      for (const row of rows) owners.set(row.id.toString(), row.projectId);
    }

    const data = wanted
      .map((entry) => {
        const projectId = entry.projectId ?? (entry.issueId ? owners.get(entry.issueId.toString()) : undefined);
        if (!projectId) return null;
        return {
          userId: entry.userId,
          type: entry.type,
          issueId: entry.issueId,
          actorId: entry.actorId,
          message: entry.message,
          link: entry.link ?? null,
          projectId,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    if (data.length > 0) await tx.notification.createMany({ data });
  }

  async list(userId: bigint, limit = 50, projectId?: bigint) {
    const rows = await this.prisma.notification.findMany({
      where: { userId, ...(projectId ? { projectId } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: limit,
      include: {
        actor: { select: { fullName: true } },
        issue: { select: { key: true, deletedAt: true } },
        project: { select: { key: true, name: true } },
      },
    });

    return rows.map((row) => ({
      id: row.id.toString(),
      type: row.type,
      message: row.message,
      actorName: row.actor?.fullName ?? null,
      issueKey: row.issue && !row.issue.deletedAt ? row.issue.key : null,
      link: row.link,
      projectKey: row.project?.key ?? null,
      read: row.readAt !== null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async countUnread(userId: bigint, projectId?: bigint): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, readAt: null, ...(projectId ? { projectId } : {}) },
    });
  }

  async countUnreadChat(userId: bigint, projectId: bigint): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, projectId, readAt: null, type: { in: CHAT_TYPES } },
    });
  }

  async unreadByProject(userId: bigint): Promise<Record<string, number>> {
    const rows = await this.prisma.notification.groupBy({
      by: ['projectId'],
      where: { userId, readAt: null, projectId: { not: null } },
      _count: { _all: true },
    });

    const out: Record<string, number> = {};
    for (const row of rows) {
      if (row.projectId !== null) out[row.projectId.toString()] = row._count._all;
    }
    return out;
  }

  async markAllRead(userId: bigint, projectId?: bigint): Promise<number> {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, readAt: null, ...(projectId ? { projectId } : {}) },
      data: { readAt: new Date() },
    });
    return count;
  }

  async takeUnreadChat(userId: bigint, projectId: bigint): Promise<Date | null> {
    const where = { userId, projectId, readAt: null, type: { in: CHAT_TYPES } };

    const oldest = await this.prisma.notification.findFirst({
      where,
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });

    if (oldest) {
      await this.prisma.notification.updateMany({ where, data: { readAt: new Date() } });
    }
    return oldest?.createdAt ?? null;
  }

  async remove(actorUserId: bigint, id: string): Promise<void> {
    const numeric = /^\d+$/.test(id) ? BigInt(id) : null;
    if (numeric === null) throw problems.notFound('No notification with that id.');

    const row = await this.prisma.notification.findFirst({
      where: { id: numeric, userId: actorUserId },
      select: { id: true },
    });
    if (!row) throw problems.notFound('No notification with that id.');

    await this.prisma.notification.delete({ where: { id: row.id } });
  }
}

export const assignedMessage = (key: string, title: string) => `assigned you ${key}: ${title}`;
export const reviewMessage = (key: string, title: string) => `sent ${key} to review: ${title}`;
export const returnedMessage = (key: string, title: string) =>
  `sent ${key} back from review: ${title}`;
export const mentionedMessage = (key: string, title: string) => `mentioned you in ${key}: ${title}`;
