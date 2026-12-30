import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

export interface ActivityInput {
  projectId: bigint;
  issueId?: bigint | null;
  entityType: 'ISSUE' | 'SPRINT' | 'PROJECT' | 'EPIC';
  entityId: bigint;
  actorId: bigint;
  action: string;
  field?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  createdAt?: Date;
}

@Injectable()
export class ActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  static entry(input: ActivityInput): Prisma.ActivityUncheckedCreateInput {
    return {
      projectId: input.projectId,
      issueId: input.issueId ?? null,
      entityType: input.entityType,
      entityId: input.entityId,
      actorId: input.actorId,
      action: input.action,
      field: input.field ?? null,
      oldValue: input.oldValue ?? null,
      newValue: input.newValue ?? null,
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    };
  }

  async forIssue(issueKey: string, actor: AuthenticatedUser) {
    const { issueId } = await this.access.requireIssueProject(issueKey, actor);

    const rows = await this.prisma.activity.findMany({
      where: { issueId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { actor: { select: { id: true, fullName: true } } },
    });

    return rows.map((row) => this.toResponse(row));
  }

  async forProject(projectKey: string, actor: AuthenticatedUser, limit = 100) {
    const project = await this.access.requireMember(projectKey, actor);

    const rows = await this.prisma.activity.findMany({
      where: { projectId: project.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: Math.min(Math.max(limit, 1), 200),
      include: { actor: { select: { id: true, fullName: true } } },
    });

    return rows.map((row) => this.toResponse(row));
  }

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
