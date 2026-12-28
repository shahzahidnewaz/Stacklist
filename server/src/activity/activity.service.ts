import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsService } from '../projects/projects.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

@Injectable()
export class ActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
  ) {}

  async forIssue(issueKey: string, actor: AuthenticatedUser) {
    const match = /^([A-Za-z]{2,10})-(\d+)$/.exec(issueKey.trim());
    if (!match) throw problems.notFound(`No issue with the key ${issueKey}.`);

    const project = await this.projects.requireMembership(match[1].toUpperCase(), actor);
    const issue = await this.prisma.issue.findUnique({
      where: { projectId_number: { projectId: project.id, number: Number(match[2]) } },
    });
    if (!issue) throw problems.notFound(`No issue with the key ${issueKey}.`);

    const rows = await this.prisma.activity.findMany({
      where: { entityType: 'ISSUE', entityId: issue.id },
      orderBy: { createdAt: 'asc' },
      include: { actor: { select: { id: true, fullName: true } } },
    });

    return rows.map((row) => this.toResponse(row));
  }

  async forProject(projectKey: string, actor: AuthenticatedUser, limit = 100) {
    const project = await this.projects.requireMembership(projectKey, actor);

    const rows = await this.prisma.activity.findMany({
      where: { projectId: project.id },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 200),
      include: { actor: { select: { id: true, fullName: true } } },
    });

    return rows.map((row) => this.toResponse(row));
  }

  /**
   * History is append-only. There is no update or delete path anywhere, and the
   * database refuses both for the application role, so this is the explicit answer
   * for a caller that tries.
   */
  mutate(): never {
    throw problems.methodNotAllowed();
  }

  private toResponse(row: {
    id: bigint;
    entityType: string;
    entityId: bigint;
    action: string;
    field: string | null;
    oldValue: string | null;
    newValue: string | null;
    createdAt: Date;
    actor: { id: bigint; fullName: string };
  }) {
    return {
      id: row.id.toString(),
      entityType: row.entityType,
      entityId: row.entityId.toString(),
      action: row.action,
      field: row.field,
      oldValue: row.oldValue,
      newValue: row.newValue,
      createdAt: row.createdAt.toISOString(),
      actor: { id: row.actor.id.toString(), fullName: row.actor.fullName },
    };
  }
}

export type ActivityWithActor = Prisma.ActivityGetPayload<{
  include: { actor: { select: { id: true; fullName: true } } };
}>;
