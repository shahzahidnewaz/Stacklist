import { Injectable } from '@nestjs/common';
import type { FeedbackKind } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { NotificationsService } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(projectKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);

    const rows = await this.prisma.feedback.findMany({
      where: { projectId: project.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { author: { select: { id: true, fullName: true } } },
    });

    return rows.map((row) => ({
      id: row.id.toString(),
      kind: row.kind,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      author: { id: row.author.id.toString(), fullName: row.author.fullName },
    }));
  }

  async create(projectKey: string, actor: AuthenticatedUser, input: { kind: FeedbackKind; body: string }) {
    const project = await this.access.requireMember(projectKey, actor);

    const body = input.body?.trim() ?? '';
    if (!body) throw problems.unprocessable('The message is required.', { field: 'body' });
    if (body.length > 2000) {
      throw problems.unprocessable('The message may be at most 2000 characters.', { field: 'body' });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.feedback.create({
        data: { projectId: project.id, authorId: actor.id, kind: input.kind, body },
        include: { author: { select: { id: true, fullName: true } } },
      });

      const managers = await tx.projectMember.findMany({
        where: { projectId: project.id, role: 'PM' },
        select: { userId: true },
      });

      await this.notifications.notify(
        tx,
        ...managers.map((manager) => ({
          userId: manager.userId,
          type: 'FEEDBACK' as const,
          issueId: null,
          projectId: project.id,
          actorId: actor.id,
          message: `left feedback: ${body.slice(0, 120)}`,
          link: `/projects/${project.key}/board`,
        })),
      );

      return row;
    });

    return {
      id: created.id.toString(),
      kind: created.kind,
      body: created.body,
      createdAt: created.createdAt.toISOString(),
      author: { id: created.author.id.toString(), fullName: created.author.fullName },
    };
  }
}
