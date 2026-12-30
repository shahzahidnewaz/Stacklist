import { Injectable } from '@nestjs/common';
import { AccessService } from '../access/access.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';
import type { CreateEpicDto, UpdateEpicDto } from './dto/epic.dto';

@Injectable()
export class EpicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async list(projectKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);

    const epics = await this.prisma.epic.findMany({
      where: { projectId: project.id },
      orderBy: { number: 'asc' },
      include: {
        issues: { where: { deletedAt: null }, select: { status: true, storyPoints: true } },
      },
    });

    return epics.map((epic) => this.toResponse(epic, project.key));
  }

  async detail(projectKey: string, epicNumber: number, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);
    const epic = await this.requireEpicByNumber(project.id, epicNumber);

    const issues = await this.prisma.issue.findMany({
      where: { epicId: epic.id, deletedAt: null },
      orderBy: [{ rank: 'asc' }, { id: 'asc' }],
      include: {
        assignee: { select: { id: true, email: true, fullName: true } },
        sprint: { select: { id: true, name: true } },
      },
    });

    return {
      ...this.toResponse(
        { ...epic, issues: issues.map((i) => ({ status: i.status, storyPoints: i.storyPoints })) },
        project.key,
      ),
      issues: issues.map((issue) => ({
        id: issue.id.toString(),
        key: issue.key,
        title: issue.title,
        type: issue.type,
        status: issue.status,
        priority: issue.priority,
        storyPoints: issue.storyPoints,
        assignee: issue.assignee
          ? {
              id: issue.assignee.id.toString(),
              email: issue.assignee.email,
              fullName: issue.assignee.fullName,
            }
          : null,
        sprint: issue.sprint ? { id: issue.sprint.id.toString(), name: issue.sprint.name } : null,
      })),
    };
  }

  async create(projectKey: string, actor: AuthenticatedUser, dto: CreateEpicDto) {
    const project = await this.access.requireMember(projectKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    return this.prisma.$transaction(async (tx) => {
      const bumped = await tx.project.update({
        where: { id: project.id },
        data: { nextEpicNumber: { increment: 1 } },
        select: { nextEpicNumber: true },
      });

      const created = await tx.epic.create({
        data: {
          projectId: project.id,
          number: bumped.nextEpicNumber - 1,
          name: dto.name.trim(),
          description: dto.description?.trim() ?? '',
        },
        include: { issues: { where: { deletedAt: null }, select: { status: true, storyPoints: true } } },
      });

      return this.toResponse(created, project.key);
    });
  }

  async update(projectKey: string, epicNumber: number, actor: AuthenticatedUser, dto: UpdateEpicDto) {
    const project = await this.access.requireMember(projectKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const epic = await this.requireEpicByNumber(project.id, epicNumber);

    const updated = await this.prisma.epic.update({
      where: { id: epic.id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        updatedAt: new Date(),
      },
      include: { issues: { where: { deletedAt: null }, select: { status: true, storyPoints: true } } },
    });

    return this.toResponse(updated, project.key);
  }

  async remove(projectKey: string, epicNumber: number, actor: AuthenticatedUser) {
    const project = await this.access.requirePm(projectKey, actor);
    const epic = await this.requireEpicByNumber(project.id, epicNumber);

    await this.prisma.$transaction([
      this.prisma.issue.updateMany({ where: { epicId: epic.id }, data: { epicId: null } }),
      this.prisma.sprint.updateMany({ where: { epicId: epic.id }, data: { epicId: null } }),
      this.prisma.epic.delete({ where: { id: epic.id } }),
    ]);
  }

  async assignIssue(projectKey: string, epicNumber: number, issueKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const epic = await this.requireEpicByNumber(project.id, epicNumber);
    const issue = await this.requireIssueByKey(project.id, issueKey);

    await this.prisma.issue.update({
      where: { id: issue.id },
      data: { epic: { connect: { id: epic.id } }, version: { increment: 1 } },
    });

    return this.detail(projectKey, epicNumber, actor);
  }

  async unassignIssue(projectKey: string, epicNumber: number, issueKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const epic = await this.requireEpicByNumber(project.id, epicNumber);
    const issue = await this.requireIssueByKey(project.id, issueKey);

    if (issue.epicId !== epic.id) {
      throw problems.notFound('That issue is not in this epic.');
    }

    await this.prisma.issue.update({
      where: { id: issue.id },
      data: { epic: { disconnect: true }, version: { increment: 1 } },
    });

    return this.detail(projectKey, epicNumber, actor);
  }

  async assignIssues(
    projectKey: string,
    actor: AuthenticatedUser,
    issueKeys: string[],
    epicNumber: number | null,
  ) {
    const project = await this.access.requireMember(projectKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const epic =
      epicNumber === null || epicNumber === undefined
        ? null
        : await this.requireEpicByNumber(project.id, epicNumber);

    const issues = await this.prisma.issue.findMany({
      where: {
        projectId: project.id,
        key: { in: issueKeys.map((k) => k.trim().toUpperCase()) },
        deletedAt: null,
      },
      select: { id: true, key: true },
    });

    const found = new Set(issues.map((row) => row.key));
    const missing = issueKeys.filter((key) => !found.has(key.trim().toUpperCase()));
    if (missing.length > 0) {
      throw problems.notFound(`No issue with the key ${missing[0]}.`);
    }

    await this.prisma.issue.updateMany({
      where: { id: { in: issues.map((row) => row.id) } },
      data: { epicId: epic?.id ?? null, version: { increment: 1 } },
    });

    return { updated: issues.length, epicNumber: epic ? epic.number : null };
  }

  private async requireEpicByNumber(projectId: bigint, epicNumber: number) {
    const epic = await this.prisma.epic.findUnique({
      where: { projectId_number: { projectId, number: epicNumber } },
    });
    if (!epic) throw problems.notFound(`No epic number ${epicNumber} in this project.`);
    return epic;
  }

  private async requireIssueByKey(projectId: bigint, issueKey: string) {
    const issue = await this.prisma.issue.findFirst({
      where: { projectId, key: issueKey.trim().toUpperCase(), deletedAt: null },
      select: { id: true, key: true, epicId: true },
    });
    if (!issue) throw problems.notFound(`No issue with the key ${issueKey}.`);
    return issue;
  }

  private toResponse(
    epic: {
      id: bigint;
      number: number;
      name: string;
      description: string;
      createdAt: Date;
      updatedAt: Date;
      issues: { status: string; storyPoints: number | null }[];
    },
    projectKey: string,
  ) {
    const total = epic.issues.length;
    const done = epic.issues.filter((issue) => issue.status === 'DONE');
    const points = (rows: { storyPoints: number | null }[]) =>
      rows.reduce((sum, row) => sum + (row.storyPoints ?? 0), 0);

    return {
      id: epic.id.toString(),
      key: `${projectKey}-EPIC-${epic.number}`,
      label: `Epic ${epic.number}`,
      number: epic.number,
      name: epic.name,
      description: epic.description,
      issueCount: total,
      doneCount: done.length,
      totalPoints: points(epic.issues),
      donePoints: points(done),
      completionPercent: total === 0 ? 0 : Math.round((done.length / total) * 100),
      byStatus: {
        TODO: epic.issues.filter((i) => i.status === 'TODO').length,
        IN_PROGRESS: epic.issues.filter((i) => i.status === 'IN_PROGRESS').length,
        IN_REVIEW: epic.issues.filter((i) => i.status === 'IN_REVIEW').length,
        DONE: done.length,
      },
      createdAt: epic.createdAt.toISOString(),
      updatedAt: epic.updatedAt.toISOString(),
    };
  }
}
