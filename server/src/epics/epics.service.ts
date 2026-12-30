import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsService } from '../projects/projects.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';
import type { CreateEpicDto, UpdateEpicDto } from './dto/epic.dto';

@Injectable()
export class EpicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
  ) {}

  async list(projectKey: string, actor: AuthenticatedUser) {
    const project = await this.projects.requireMembership(projectKey, actor);

    const epics = await this.prisma.epic.findMany({
      where: { projectId: project.id },
      orderBy: { number: 'asc' },
      include: {
        issues: { select: { status: true, storyPoints: true } },
      },
    });

    return epics.map((epic) => this.toResponse(epic, project.key));
  }

  async detail(projectKey: string, epicNumber: number, actor: AuthenticatedUser) {
    const project = await this.projects.requireMembership(projectKey, actor);
    const epic = await this.requireEpicByNumber(project.id, epicNumber);

    const issues = await this.prisma.issue.findMany({
      where: { epicId: epic.id },
      orderBy: { backlogRank: 'asc' },
      include: {
        assignee: { select: { id: true, email: true, fullName: true } },
        reporter: { select: { id: true, email: true, fullName: true } },
        sprintLinks: {
          where: { isOpen: true, removedAt: null },
          include: { sprint: { select: { id: true, name: true } } },
          take: 1,
        },
      },
    });

    return {
      ...this.toResponse({ ...epic, issues: issues.map((i) => ({ status: i.status, storyPoints: i.storyPoints })) }, project.key),
      issues: issues.map((issue) => ({
        id: issue.id.toString(),
        key: `${project.key}-${issue.number}`,
        title: issue.title,
        type: issue.type,
        status: issue.status,
        priority: issue.priority,
        storyPoints: issue.storyPoints,
        assignee: issue.assignee
          ? { id: issue.assignee.id.toString(), email: issue.assignee.email, fullName: issue.assignee.fullName }
          : null,
        sprint: issue.sprintLinks[0]
          ? { id: issue.sprintLinks[0].sprint.id.toString(), name: issue.sprintLinks[0].sprint.name }
          : null,
      })),
    };
  }

  async create(projectKey: string, actor: AuthenticatedUser, dto: CreateEpicDto) {
    const project = await this.projects.requirePermission(
      projectKey,
      actor,
      'EPIC_MANAGE',
      'Your role does not allow managing epics.',
    );
    if (project.isArchived) throw problems.projectArchived();

    const name = dto.name?.trim() ?? '';
    if (name.length === 0) {
      throw problems.unprocessable('The epic name is required.', {
        field: 'name',
        errors: { name: 'must not be blank' },
      });
    }

    const epic = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ next_epic_number: number }[]>`
        UPDATE projects
        SET next_epic_number = next_epic_number + 1
        WHERE id = ${project.id}
        RETURNING next_epic_number - 1 AS next_epic_number
      `;
      const number = Number(rows[0].next_epic_number);

      const created = await tx.epic.create({
        data: {
          projectId: project.id,
          number,
          name,
          description: dto.description?.trim() ?? '',
        },
        include: { issues: { select: { status: true, storyPoints: true } } },
      });

      await tx.activity.create({
        data: {
          projectId: project.id,
          entityType: 'EPIC',
          entityId: created.id,
          actorId: actor.id,
          action: 'CREATED',
          newValue: name,
        },
      });

      return created;
    });

    return this.toResponse(epic, project.key);
  }

  async update(projectKey: string, epicKey: string, actor: AuthenticatedUser, dto: UpdateEpicDto) {
    const project = await this.projects.requirePermission(
      projectKey,
      actor,
      'EPIC_MANAGE',
      'Your role does not allow managing epics.',
    );
    if (project.isArchived) throw problems.projectArchived();

    const epic = await this.requireEpic(project.id, project.key, epicKey);

    const data: Prisma.EpicUpdateInput = { updatedAt: new Date() };
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (name.length === 0) {
        throw problems.unprocessable('The epic name must not be blank.', { field: 'name' });
      }
      data.name = name;
    }
    if (dto.description !== undefined) data.description = dto.description.trim();

    const updated = await this.prisma.epic.update({
      where: { id: epic.id },
      data,
      include: { issues: { select: { status: true, storyPoints: true } } },
    });

    return this.toResponse(updated, project.key);
  }

  async remove(projectKey: string, epicKey: string, actor: AuthenticatedUser): Promise<void> {
    const project = await this.projects.requirePermission(
      projectKey,
      actor,
      'EPIC_MANAGE',
      'Your role does not allow managing epics.',
    );
    if (project.isArchived) throw problems.projectArchived();

    const epic = await this.requireEpic(project.id, project.key, epicKey);

    await this.prisma.$transaction(async (tx) => {
      await tx.issue.updateMany({ where: { epicId: epic.id }, data: { epicId: null } });
      await tx.epic.delete({ where: { id: epic.id } });
      await tx.activity.create({
        data: {
          projectId: project.id,
          entityType: 'EPIC',
          entityId: epic.id,
          actorId: actor.id,
          action: 'DELETED',
          oldValue: epic.name,
        },
      });
    });
  }

  async assignIssue(projectKey: string, epicKey: string, issueKey: string, actor: AuthenticatedUser) {
    const project = await this.projects.requirePermission(
      projectKey,
      actor,
      'EPIC_MANAGE',
      'Your role does not allow managing epics.',
    );
    if (project.isArchived) throw problems.projectArchived();

    const epic = await this.requireEpic(project.id, project.key, epicKey);

    const match = /^([A-Za-z]{2,10})-(\d+)$/.exec(issueKey.trim());
    if (!match || match[1].toUpperCase() !== project.key) {
      throw problems.notFound(`No issue with the key ${issueKey}.`);
    }

    const issue = await this.prisma.issue.findUnique({
      where: { projectId_number: { projectId: project.id, number: Number(match[2]) } },
    });
    if (!issue) throw problems.notFound(`No issue with the key ${issueKey}.`);

    await this.prisma.$transaction([
      this.prisma.issue.update({ where: { id: issue.id }, data: { epicId: epic.id } }),
      this.prisma.activity.create({
        data: {
          projectId: project.id,
          entityType: 'ISSUE',
          entityId: issue.id,
          actorId: actor.id,
          action: 'UPDATED',
          field: 'epic',
          newValue: epic.name,
        },
      }),
    ]);

    return { issueKey: `${project.key}-${issue.number}`, epicKey: `${project.key}-E${epic.number}` };
  }

  async unassignIssue(projectKey: string, issueKey: string, actor: AuthenticatedUser) {
    const project = await this.projects.requirePermission(
      projectKey,
      actor,
      'EPIC_MANAGE',
      'Your role does not allow managing epics.',
    );
    if (project.isArchived) throw problems.projectArchived();

    const match = /^([A-Za-z]{2,10})-(\d+)$/.exec(issueKey.trim());
    if (!match || match[1].toUpperCase() !== project.key) {
      throw problems.notFound(`No issue with the key ${issueKey}.`);
    }

    const issue = await this.prisma.issue.findUnique({
      where: { projectId_number: { projectId: project.id, number: Number(match[2]) } },
    });
    if (!issue) throw problems.notFound(`No issue with the key ${issueKey}.`);

    await this.prisma.issue.update({ where: { id: issue.id }, data: { epicId: null } });

    return { issueKey: `${project.key}-${issue.number}`, epicKey: null };
  }

  async assignIssues(
    projectKey: string,
    actor: AuthenticatedUser,
    issueKeys: string[],
    epicNumber: number | null | undefined,
  ) {
    const project = await this.projects.requirePermission(
      projectKey,
      actor,
      'EPIC_MANAGE',
      'Your role does not allow managing epics.',
    );
    if (project.isArchived) throw problems.projectArchived();

    const numbers: number[] = [];
    for (const raw of issueKeys) {
      const match = /^([A-Za-z]{2,10})-(\d+)$/.exec(raw.trim());
      if (!match || match[1].toUpperCase() !== project.key) {
        throw problems.validation(`No issue with the key ${raw}.`, { field: 'issueKeys' });
      }
      numbers.push(Number(match[2]));
    }

    let epicId: bigint | null = null;
    let epicLabel: string | null = null;
    if (epicNumber !== null && epicNumber !== undefined) {
      const epic = await this.prisma.epic.findUnique({
        where: { projectId_number: { projectId: project.id, number: epicNumber } },
      });
      if (!epic) throw problems.notFound(`No epic numbered ${epicNumber}.`);
      epicId = epic.id;
      epicLabel = epic.name;
    }

    const result = await this.prisma.issue.updateMany({
      where: { projectId: project.id, number: { in: numbers } },
      data: { epicId },
    });

    return { updated: result.count, epicNumber: epicNumber ?? null, epicName: epicLabel };
  }

  private async requireEpicByNumber(projectId: bigint, number: number) {
    const epic = await this.prisma.epic.findUnique({
      where: { projectId_number: { projectId, number } },
      include: { issues: { select: { status: true, storyPoints: true } } },
    });
    if (!epic) throw problems.notFound(`No epic numbered ${number}.`);
    return epic;
  }

  private async requireEpic(projectId: bigint, projectKey: string, epicKey: string) {
    const match = /^([A-Za-z]{2,10})-E(\d+)$/.exec(epicKey.trim());
    if (!match || match[1].toUpperCase() !== projectKey) {
      throw problems.notFound(`No epic with the key ${epicKey}.`);
    }

    const epic = await this.prisma.epic.findUnique({
      where: { projectId_number: { projectId, number: Number(match[2]) } },
      include: { issues: { select: { status: true, storyPoints: true } } },
    });
    if (!epic) throw problems.notFound(`No epic with the key ${epicKey}.`);

    return epic;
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
    const done = epic.issues.filter((issue) => issue.status === 'DONE').length;
    const totalPoints = epic.issues.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0);
    const donePoints = epic.issues
      .filter((issue) => issue.status === 'DONE')
      .reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0);

    const byStatus: Record<string, number> = { TO_DO: 0, IN_PROGRESS: 0, IN_REVIEW: 0, DONE: 0 };
    for (const issue of epic.issues) byStatus[issue.status] = (byStatus[issue.status] ?? 0) + 1;

    return {
      id: epic.id.toString(),
      key: `${projectKey}-E${epic.number}`,
      label: `Epic ${epic.number}`,
      number: epic.number,
      name: epic.name,
      description: epic.description,
      issueCount: total,
      doneCount: done,
      totalPoints,
      donePoints,
      completionPercent: total === 0 ? 0 : Math.round((done / total) * 100),
      byStatus,
      createdAt: epic.createdAt.toISOString(),
      updatedAt: epic.updatedAt.toISOString(),
    };
  }
}
