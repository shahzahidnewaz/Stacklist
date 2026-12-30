import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { ActivityService } from '../activity/activity.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { ISSUE_INCLUDE } from '../issues/issue-list.query';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

const DAY = 86_400_000;
const day = (value: Date) => value.toISOString().slice(0, 10);
const addDays = (value: string, days: number) =>
  new Date(new Date(`${value}T00:00:00Z`).getTime() + days * DAY).toISOString().slice(0, 10);

const SCOPE = {
  OR: [{ removedAt: null }, { removalReason: 'SPRINT_COMPLETED' as const }],
  issue: { deletedAt: null },
};

type ScopeRow = {
  removedAt: Date | null;
  issue: { status: string; storyPoints: number | null };
};

export function nextSprintDates(oldEnd: string, today: string): { startDate: string; endDate: string } {
  const dayOfWeek = new Date(`${today}T00:00:00Z`).getUTCDay();
  const sunday = addDays(today, -dayOfWeek);
  const startDate = sunday > oldEnd ? sunday : addDays(oldEnd, 1);
  return { startDate, endDate: addDays(startDate, 6 - new Date(`${startDate}T00:00:00Z`).getUTCDay()) };
}

@Injectable()
export class SprintsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async list(projectKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);

    const sprints = await this.prisma.sprint.findMany({
      where: { projectId: project.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      include: {
        epic: { select: { number: true, name: true } },
        issues: {
          where: SCOPE,
          include: { issue: { select: { status: true, storyPoints: true } } },
        },
      },
    });

    return sprints.map((sprint) => ({
      ...this.toResponse(sprint),
      ...this.totals(sprint.status, sprint.issues),
      epic: sprint.epic ? { number: sprint.epic.number, name: sprint.epic.name } : null,
    }));
  }

  async detail(sprintId: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor);

    const rows = await this.prisma.sprintIssue.findMany({
      where: { sprintId: sprint.id, ...SCOPE },
      include: { issue: { include: ISSUE_INCLUDE } },
      orderBy: { addedAt: 'asc' },
    });

    const issues = rows.map((row) => ({
      membership: {
        addedAt: row.addedAt.toISOString(),
        addedAfterStart: row.addedAfterStart,
        removedAt: row.removedAt ? row.removedAt.toISOString() : null,
        removalReason: row.removalReason,
        pointsAtStart: row.pointsAtStart,
      },
      issue: this.toIssueResponse(row.issue),
    }));

    return {
      ...this.toResponse(sprint),
      ...this.totals(sprint.status, rows),
      issues,
    };
  }

  async create(
    projectKey: string,
    actor: AuthenticatedUser,
    input: { name: string; startDate?: string; endDate?: string; goal?: string; epicNumber?: number },
  ) {
    const project = await this.access.requirePm(projectKey, actor);
    if (project.isArchived) throw problems.projectArchived();

    const name = input.name?.trim() ?? '';
    if (!name) throw problems.unprocessable('A sprint name is required.', { field: 'name' });
    if (name.length > 80) {
      throw problems.unprocessable('The name may be at most 80 characters.', { field: 'name' });
    }

    const startDate = input.startDate ? new Date(input.startDate) : new Date(day(new Date()));
    const endDate = input.endDate
      ? new Date(input.endDate)
      : new Date(startDate.getTime() + 13 * DAY);

    if (endDate.getTime() < startDate.getTime()) {
      throw problems.unprocessable('The end date must not be before the start date.', {
        field: 'endDate',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      let epicId: bigint | null = null;
      if (input.epicNumber !== undefined) {
        const epic = await tx.epic.findUnique({
          where: { projectId_number: { projectId: project.id, number: input.epicNumber } },
          select: { id: true },
        });
        if (!epic) throw problems.notFound(`No epic number ${input.epicNumber} in this project.`);
        epicId = epic.id;
      }

      const created = await tx.sprint.create({
        data: {
          projectId: project.id,
          name,
          goal: input.goal?.trim() ?? '',
          startDate,
          endDate,
          epicId,
        },
      });

      if (epicId) {
        const waiting = await tx.issue.findMany({
          where: {
            projectId: project.id,
            epicId,
            deletedAt: null,
            sprintId: null,
            status: { not: 'DONE' },
          },
          select: { id: true },
        });

        if (waiting.length > 0) {
          const ids = waiting.map((row) => row.id);
          await tx.sprintIssue.createMany({
            data: ids.map((issueId) => ({ sprintId: created.id, issueId })),
            skipDuplicates: true,
          });
          await tx.issue.updateMany({
            where: { id: { in: ids } },
            data: { sprintId: created.id, version: { increment: 1 } },
          });
        }
      }

      return this.toResponse(created);
    });
  }

  async updateNotes(
    sprintId: string,
    actor: AuthenticatedUser,
    input: {
      name?: string;
      startDate?: string;
      endDate?: string;
      goal?: string;
      retroWell?: string;
      retroImprove?: string;
    },
  ) {
    const sprint = await this.requireSprint(sprintId, actor);
    await this.access.requirePm(sprint.project.key, actor);

    const edited = input.name !== undefined || input.startDate !== undefined || input.endDate !== undefined;

    if (edited && sprint.status === 'COMPLETED') {
      throw problems.sprintCompleted('A finished sprint can only get notes; its name and dates are fixed.');
    }

    const start = input.startDate ?? day(sprint.startDate);
    const end = input.endDate ?? day(sprint.endDate);
    if (end < start) {
      throw problems.unprocessable('The end date must not be before the start date.', {
        field: 'endDate',
      });
    }

    const data: Prisma.SprintUncheckedUpdateInput = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw problems.unprocessable('A sprint name is required.', { field: 'name' });
      if (name.length > 80) {
        throw problems.unprocessable('The name may be at most 80 characters.', { field: 'name' });
      }
      data.name = name;
    }
    if (input.startDate !== undefined) data.startDate = new Date(input.startDate);
    if (input.endDate !== undefined) data.endDate = new Date(input.endDate);
    if (input.goal !== undefined) data.goal = input.goal.trim();
    if (input.retroWell !== undefined) data.retroWell = input.retroWell.trim();
    if (input.retroImprove !== undefined) data.retroImprove = input.retroImprove.trim();

    const updated = await this.prisma.sprint.update({ where: { id: sprint.id }, data });
    return this.toResponse(updated);
  }

  async start(sprintId: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor);
    await this.access.requirePm(sprint.project.key, actor);

    await this.prisma.$transaction(async (tx) => {
      await this.doStart(tx, sprint.id, sprint.projectId, false);
      await tx.activity.create({
        data: ActivityService.entry({
          projectId: sprint.projectId,
          entityType: 'SPRINT',
          entityId: sprint.id,
          actorId: actor.id,
          action: 'SPRINT_STARTED',
        }),
      });
    });

    const reloaded = await this.prisma.sprint.findUniqueOrThrow({ where: { id: sprint.id } });
    return this.toResponse(reloaded);
  }

  async complete(sprintId: string, actor: AuthenticatedUser, autoStart = false) {
    const sprint = await this.requireSprint(sprintId, actor);
    await this.access.requirePm(sprint.project.key, actor);

    return this.prisma.$transaction((tx) =>
      this.doComplete(tx, sprint.id, sprint.projectId, actor.id, autoStart),
    );
  }

  async rolloverIfDue(projectKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);
    const today = day(new Date());

    const ended = await this.prisma.sprint.findFirst({
      where: { projectId: project.id, status: 'ACTIVE', endDate: { lt: new Date(today) } },
      select: { id: true },
    });

    if (ended) {
      await this.prisma.$transaction((tx) =>
        this.doComplete(tx, ended.id, project.id, actor.id, true),
      );
      return { rolled: true };
    }

    const running = await this.prisma.sprint.findFirst({
      where: { projectId: project.id, status: 'ACTIVE' },
      select: { id: true },
    });
    if (running) return { rolled: false };

    const planned = await this.prisma.sprint.findFirst({
      where: { projectId: project.id, status: 'PLANNED', startDate: { lte: new Date(today) } },
      orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
      select: { id: true },
    });

    if (planned) {
      await this.prisma.$transaction((tx) => this.doStart(tx, planned.id, project.id, true));
      return { rolled: true };
    }

    return { rolled: false };
  }

  private async doStart(
    tx: Prisma.TransactionClient,
    sprintId: bigint,
    projectId: bigint,
    allowEmpty: boolean,
  ): Promise<void> {
    const sprint = await tx.sprint.findUniqueOrThrow({ where: { id: sprintId } });

    if (sprint.status === 'COMPLETED') throw problems.sprintCompleted();
    if (sprint.status === 'ACTIVE') return;

    const other = await tx.sprint.findFirst({
      where: { projectId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (other) throw problems.activeSprintExists();

    const rows = await tx.sprintIssue.findMany({
      where: { sprintId, removedAt: null, issue: { deletedAt: null } },
      include: { issue: { select: { storyPoints: true } } },
    });

    if (rows.length === 0 && !allowEmpty) throw problems.sprintEmpty();

    for (const row of rows) {
      await tx.sprintIssue.update({
        where: { sprintId_issueId: { sprintId, issueId: row.issueId } },
        data: { pointsAtStart: row.issue.storyPoints ?? 0 },
      });
    }

    await tx.sprint.update({
      where: { id: sprintId },
      data: { status: 'ACTIVE', startedAt: new Date() },
    });
  }

  private async doComplete(
    tx: Prisma.TransactionClient,
    sprintId: bigint,
    projectId: bigint,
    actorId: bigint,
    autoStart: boolean,
  ) {
    const sprint = await tx.sprint.findUniqueOrThrow({ where: { id: sprintId } });
    if (sprint.status !== 'ACTIVE') throw problems.sprintNotActive();

    const today = day(new Date());

    const open = await tx.sprintIssue.findMany({
      where: {
        sprintId,
        removedAt: null,
        issue: { OR: [{ status: { not: 'DONE' } }, { deletedAt: { not: null } }] },
      },
      select: { issueId: true, issue: { select: { deletedAt: true } } },
    });

    const ids = open.map((row) => row.issueId);
    const carry = open.filter((row) => row.issue.deletedAt === null).map((row) => row.issueId);

    await tx.sprintIssue.updateMany({
      where: { sprintId, issueId: { in: ids } },
      data: { removedAt: new Date(), removalReason: 'SPRINT_COMPLETED' },
    });

    const completed = await tx.sprint.update({
      where: { id: sprintId },
      data: { status: 'COMPLETED', completedAt: new Date() },
    });

    let next = await tx.sprint.findFirst({
      where: { projectId, status: 'PLANNED' },
      orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
    });

    if (!next) {
      const dates = nextSprintDates(day(sprint.endDate), today);
      const count = await tx.sprint.count({ where: { projectId } });
      next = await tx.sprint.create({
        data: {
          projectId,
          name: `Sprint ${count + 1}`,
          startDate: new Date(dates.startDate),
          endDate: new Date(dates.endDate),
        },
      });
    }

    if (carry.length > 0) {
      await tx.sprintIssue.createMany({
        data: carry.map((issueId) => ({ sprintId: next!.id, issueId })),
        skipDuplicates: true,
      });
      await tx.sprintIssue.updateMany({
        where: { sprintId: next.id, issueId: { in: carry } },
        data: { removedAt: null, removalReason: null },
      });
      await tx.issue.updateMany({
        where: { id: { in: carry }, sprintId },
        data: { sprintId: next.id, version: { increment: 1 } },
      });
    }

    await tx.issue.updateMany({
      where: { id: { in: ids }, sprintId },
      data: { sprintId: null, version: { increment: 1 } },
    });

    if (carry.length > 0) {
      await tx.activity.createMany({
        data: carry.map((issueId) =>
          ActivityService.entry({
            projectId,
            issueId,
            entityType: 'ISSUE',
            entityId: issueId,
            actorId,
            action: 'SPRINT_CHANGED',
            field: 'sprintId',
            oldValue: sprint.id.toString(),
            newValue: next!.id.toString(),
          }),
        ),
      });
    }

    await tx.activity.create({
      data: ActivityService.entry({
        projectId,
        entityType: 'SPRINT',
        entityId: sprint.id,
        actorId,
        action: 'SPRINT_COMPLETED',
      }),
    });

    let started = false;
    if (autoStart && day(next.startDate) <= today) {
      await this.doStart(tx, next.id, projectId, true);
      started = true;
    }

    return {
      ...this.toResponse(completed),
      carriedCount: carry.length,
      nextSprint: { id: next.id.toString(), name: next.name, started },
    };
  }

  private totals(sprintStatus: string, rows: ScopeRow[]) {
    const done = rows.filter(
      (row) =>
        row.removedAt === null && (sprintStatus === 'COMPLETED' || row.issue.status === 'DONE'),
    );
    const points = (list: ScopeRow[]) =>
      list.reduce((sum, row) => sum + (row.issue.storyPoints ?? 0), 0);

    return {
      issueCount: rows.length,
      doneCount: done.length,
      totalPoints: points(rows),
      donePoints: points(done),
      unestimatedCount: rows.filter((row) => row.issue.storyPoints === null).length,
    };
  }

  private async requireSprint(sprintId: string, actor: AuthenticatedUser) {
    if (!/^\d+$/.test(sprintId)) throw problems.notFound('No sprint with that id.');

    const sprint = await this.prisma.sprint.findUnique({
      where: { id: BigInt(sprintId) },
      include: { project: { select: { id: true, key: true, isArchived: true } } },
    });
    if (!sprint) throw problems.notFound('No sprint with that id.');

    await this.access.requireMember(sprint.project.key, actor);
    return sprint;
  }

  private toResponse(sprint: {
    id: bigint;
    name: string;
    status: string;
    goal: string;
    retroWell: string;
    retroImprove: string;
    startDate: Date;
    endDate: Date;
    epicId: bigint | null;
  }) {
    return {
      id: sprint.id.toString(),
      name: sprint.name,
      status: sprint.status,
      goal: sprint.goal,
      retroWell: sprint.retroWell,
      retroImprove: sprint.retroImprove,
      startDate: day(sprint.startDate),
      endDate: day(sprint.endDate),
      dayCount: Math.round((sprint.endDate.getTime() - sprint.startDate.getTime()) / DAY) + 1,
      epicId: sprint.epicId ? sprint.epicId.toString() : null,
    };
  }

  private toIssueResponse(issue: Prisma.IssueGetPayload<{ include: typeof ISSUE_INCLUDE }>) {
    return {
      id: issue.id.toString(),
      key: issue.key,
      projectKey: issue.project.key,
      number: issue.number,
      type: issue.type,
      title: issue.title,
      description: issue.description,
      status: issue.status,
      priority: issue.priority,
      storyPoints: issue.storyPoints,
      estimateMinutes: issue.estimateMinutes,
      dueDate: issue.dueDate ? day(issue.dueDate) : null,
      labels: issue.labels,
      assignee: issue.assignee
        ? { id: issue.assignee.id.toString(), email: issue.assignee.email, fullName: issue.assignee.fullName }
        : null,
      reporter: {
        id: issue.reporter.id.toString(),
        email: issue.reporter.email,
        fullName: issue.reporter.fullName,
      },
      version: issue.version,
      sprint: issue.sprint ? { id: issue.sprint.id.toString(), name: issue.sprint.name } : null,
      epic: issue.epic ? { number: issue.epic.number, name: issue.epic.name } : null,
      parentKey: issue.parent?.key ?? null,
      reviewNote: issue.reviewNote,
      sideColumn: issue.sideColumn,
      createdAt: issue.createdAt.toISOString(),
      updatedAt: issue.updatedAt.toISOString(),
      doneAt: issue.doneAt ? issue.doneAt.toISOString() : null,
    };
  }
}
