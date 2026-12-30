import { Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { NotificationsService } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

const PERSON = { select: { id: true, fullName: true, email: true } } as const;

@Injectable()
export class ProblemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(projectKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);

    const rows = await this.prisma.problem.findMany({
      where: { projectId: project.id },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        reporter: PERSON,
        assignee: PERSON,
        issue: { select: { key: true, deletedAt: true } },
      },
    });

    return rows.map((row) => this.toResponse(row));
  }

  async create(
    projectKey: string,
    actor: AuthenticatedUser,
    input: { title: string; details?: string; assigneeId?: string; issueKey?: string },
  ) {
    const project = await this.access.requireMember(projectKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const title = input.title?.trim() ?? '';
    if (!title) throw problems.unprocessable('A title is required.', { field: 'title' });
    if (title.length > 200) {
      throw problems.unprocessable('The title may be at most 200 characters.', { field: 'title' });
    }

    const assigneeId = input.assigneeId ? this.parseId(input.assigneeId) : project.managerId;

    const member = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId: assigneeId } },
      select: { userId: true },
    });
    if (!member) throw problems.assigneeNotMember();

    let issueId: bigint | null = null;
    if (input.issueKey) {
      const issue = await this.prisma.issue.findFirst({
        where: { projectId: project.id, key: input.issueKey.trim().toUpperCase(), deletedAt: null },
        select: { id: true },
      });
      if (!issue) throw problems.notFound(`No issue with the key ${input.issueKey}.`);
      issueId = issue.id;
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.problem.create({
        data: {
          projectId: project.id,
          title,
          details: input.details?.trim() ?? '',
          reporterId: actor.id,
          assigneeId,
          issueId,
        },
        include: { reporter: PERSON, assignee: PERSON, issue: { select: { key: true, deletedAt: true } } },
      });

      await this.notifications.notify(tx, {
        userId: assigneeId,
        type: 'PROBLEM_ASSIGNED',
        issueId: null,
        projectId: project.id,
        actorId: actor.id,
        message: `asked you to look at a problem: ${title}`,
        link: `/projects/${project.key}/board`,
      });

      return row;
    });

    return this.toResponse(created);
  }

  async resolve(projectKey: string, actor: AuthenticatedUser, id: string, resolution: string) {
    const project = await this.access.requireMember(projectKey, actor);

    const problemId = this.parseId(id);
    const existing = await this.prisma.problem.findFirst({
      where: { id: problemId, projectId: project.id },
      include: { reporter: PERSON, assignee: PERSON, issue: { select: { key: true, deletedAt: true } } },
    });
    if (!existing) throw problems.notFound('No problem with that id.');
    if (existing.status === 'RESOLVED') return this.toResponse(existing);

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.problem.update({
        where: { id: existing.id },
        data: {
          status: 'RESOLVED',
          resolution: resolution?.trim() ?? '',
          resolvedAt: new Date(),
          resolvedById: actor.id,
        },
        include: { reporter: PERSON, assignee: PERSON, issue: { select: { key: true, deletedAt: true } } },
      });

      await this.notifications.notify(tx, {
        userId: existing.reporterId,
        type: 'PROBLEM_RESOLVED',
        issueId: null,
        projectId: project.id,
        actorId: actor.id,
        message: `resolved a problem you reported: ${existing.title}`,
        link: `/projects/${project.key}/board`,
      });

      return row;
    });

    return this.toResponse(updated);
  }

  private parseId(raw: string): bigint {
    if (!/^\d+$/.test(raw)) throw problems.notFound('No problem with that id.');
    return BigInt(raw);
  }

  private toResponse(row: {
    id: bigint;
    title: string;
    details: string;
    status: string;
    resolution: string;
    createdAt: Date;
    resolvedAt: Date | null;
    reporter: { id: bigint; fullName: string; email: string };
    assignee: { id: bigint; fullName: string; email: string };
    issue: { key: string; deletedAt: Date | null } | null;
  }) {
    return {
      id: row.id.toString(),
      title: row.title,
      details: row.details,
      status: row.status,
      resolution: row.resolution,
      createdAt: row.createdAt.toISOString(),
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
      reporter: {
        id: row.reporter.id.toString(),
        fullName: row.reporter.fullName,
        email: row.reporter.email,
      },
      assignee: {
        id: row.assignee.id.toString(),
        fullName: row.assignee.fullName,
        email: row.assignee.email,
      },
      issueKey: row.issue && !row.issue.deletedAt ? row.issue.key : null,
    };
  }
}
