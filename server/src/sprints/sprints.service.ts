import { Injectable } from '@nestjs/common';
import { IssueStatus, Prisma, SprintStatus } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsService } from '../projects/projects.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';
import type { BoardQueryDto, CreateSprintDto } from './dto/sprint.dto';

const DAY = 24 * 60 * 60 * 1000;
const SPRINT_DAYS = 13;
const RANK_GAP = 1000;

const COLUMN_ORDER: IssueStatus[] = [
  IssueStatus.TO_DO,
  IssueStatus.IN_PROGRESS,
  IssueStatus.IN_REVIEW,
  IssueStatus.DONE,
];

const COLUMN_LABELS: Record<string, string> = {
  TO_DO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done',
};

@Injectable()
export class SprintsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
  ) {}

  // --- Plan -----------------------------------------------------------------

  async list(projectKey: string, actor: AuthenticatedUser, status?: SprintStatus, page = 1, size = 50) {
    const project = await this.projects.requireMembership(projectKey, actor);

    const where: Prisma.SprintWhereInput = {
      projectId: project.id,
      ...(status ? { status } : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.sprint.findMany({
        where,
        orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * size,
        take: size,
        include: this.includeIssues(),
      }),
      this.prisma.sprint.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toResponse(row, project.key)),
      page,
      size,
      total,
      totalPages: Math.max(1, Math.ceil(total / size)),
    };
  }

  async detail(sprintId: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor);
    return this.toResponse(sprint, sprint.project.key);
  }

  async create(projectKey: string, actor: AuthenticatedUser, dto: CreateSprintDto) {
    const project = await this.projects.requireManager(projectKey, actor);

    if (project.isArchived) throw problems.projectArchived();

    const startDate = new Date(dto.startDate);
    const endDate = new Date(startDate.getTime() + SPRINT_DAYS * DAY);

    const sprint = await this.prisma.sprint.create({
      data: {
        projectId: project.id,
        name: dto.name.trim(),
        goal: dto.goal?.trim() ?? '',
        startDate,
        endDate,
      },
      include: this.includeIssues(),
    });

    return this.toResponse(sprint, project.key);
  }

  // --- Content --------------------------------------------------------------

  async addIssue(sprintId: string, issueKey: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor);
    this.projects.requireManager(sprint.project.key, actor);

    if (sprint.status === SprintStatus.CLOSED) throw problems.sprintClosed();

    const issue = await this.prisma.issue.findUnique({
      where: { projectId_number: { projectId: sprint.projectId, number: this.parseNumber(issueKey, sprint.project.key) } },
    });
    if (!issue) throw problems.notFound(`No issue with the key ${issueKey}.`);

    const alreadyHere = await this.prisma.sprintIssue.findUnique({
      where: { sprintId_issueId: { sprintId: sprint.id, issueId: issue.id } },
    });

    if (alreadyHere && alreadyHere.isOpen && alreadyHere.removedAt === null) {
      return this.toResponse(sprint, sprint.project.key);
    }

    const openElsewhere = await this.prisma.sprintIssue.findFirst({
      where: { issueId: issue.id, isOpen: true, removedAt: null, sprintId: { not: sprint.id } },
    });
    if (openElsewhere) throw problems.issueAlreadyInSprint();

    const addedAfterStart = sprint.status === SprintStatus.ACTIVE;

    await this.prisma.$transaction([
      this.prisma.sprintIssue.upsert({
        where: { sprintId_issueId: { sprintId: sprint.id, issueId: issue.id } },
        create: {
          sprintId: sprint.id,
          issueId: issue.id,
          isOpen: true,
          addedAfterStart,
        },
        update: {
          isOpen: true,
          removedAt: null,
          addedAfterStart,
          addedAt: new Date(),
        },
      }),
      this.prisma.activity.create({
        data: {
          projectId: sprint.projectId,
          entityType: 'SPRINT',
          entityId: sprint.id,
          actorId: actor.id,
          action: addedAfterStart ? 'SCOPE_ADDED' : 'SPRINT_PLANNED',
          field: 'sprint',
          newValue: issueKey,
        },
      }),
    ]);

    const updated = await this.requireSprint(sprintId, actor);
    return this.toResponse(updated, updated.project.key);
  }

  async removeIssue(sprintId: string, issueKey: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor);
    this.projects.requireManager(sprint.project.key, actor);

    if (sprint.status === SprintStatus.CLOSED) throw problems.sprintClosed();

    const issue = await this.prisma.issue.findUnique({
      where: { projectId_number: { projectId: sprint.projectId, number: this.parseNumber(issueKey, sprint.project.key) } },
    });
    if (!issue) throw problems.notFound(`No issue with the key ${issueKey}.`);

    const link = await this.prisma.sprintIssue.findUnique({
      where: { sprintId_issueId: { sprintId: sprint.id, issueId: issue.id } },
    });
    if (!link || !link.isOpen) throw problems.notFound('That issue is not in this sprint.');

    await this.prisma.$transaction([
      this.prisma.sprintIssue.update({
        where: { sprintId_issueId: { sprintId: sprint.id, issueId: issue.id } },
        data: { isOpen: false, removedAt: new Date() },
      }),
      this.prisma.activity.create({
        data: {
          projectId: sprint.projectId,
          entityType: 'SPRINT',
          entityId: sprint.id,
          actorId: actor.id,
          action: 'SCOPE_REMOVED',
          field: 'sprint',
          oldValue: issueKey,
        },
      }),
    ]);

    const updated = await this.requireSprint(sprintId, actor);
    return this.toResponse(updated, updated.project.key);
  }

  // --- Lifecycle ------------------------------------------------------------

  /**
   * Starting freezes the commitment and claims the one-active-sprint slot. The claim
   * is a conditional UPDATE guarded by the partial unique index, so when two managers
   * start different sprints at the same moment exactly one wins and the other gets
   * 409 — a read-then-write would let both believe they succeeded.
   */
  async start(sprintId: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor);
    this.projects.requireManager(sprint.project.key, actor);

    if (sprint.status === SprintStatus.ACTIVE) return this.toResponse(sprint, sprint.project.key);
    if (sprint.status === SprintStatus.CLOSED) throw problems.sprintClosed();

    const openIssues = sprint.issues.filter((link) => link.removedAt === null);
    if (openIssues.length === 0) throw problems.sprintEmpty();

    const committedPoints = openIssues.reduce(
      (total, link) => total + (link.issue.storyPoints ?? 0),
      0,
    );

    try {
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.sprint.updateMany({
          where: { id: sprint.id, status: SprintStatus.PLANNED },
          data: {
            status: SprintStatus.ACTIVE,
            committedPoints,
            startedAt: new Date(),
          },
        });

        if (claimed.count === 0) {
          // Lost the race, or someone else already started it.
          throw problems.activeSprintExists();
        }

        await tx.activity.create({
          data: {
            projectId: sprint.projectId,
            entityType: 'SPRINT',
            entityId: sprint.id,
            actorId: actor.id,
            action: 'SPRINT_STARTED',
            newValue: String(committedPoints),
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw problems.activeSprintExists();
      }
      throw error;
    }

    const started = await this.requireSprint(sprintId, actor);
    return this.toResponse(started, started.project.key);
  }

  /**
   * Closing freezes the completed figure, keeps Done issues in the sprint for history,
   * and returns everything else to the top of the backlog keeping its status.
   */
  async close(sprintId: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor);
    this.projects.requireManager(sprint.project.key, actor);

    if (sprint.status === SprintStatus.CLOSED) throw problems.sprintClosed();
    if (sprint.status !== SprintStatus.ACTIVE) {
      throw problems.sprintNotActive('Only an active sprint can be closed.');
    }

    const openIssues = sprint.issues.filter((link) => link.removedAt === null);
    const completedPoints = openIssues
      .filter((link) => link.issue.status === IssueStatus.DONE)
      .reduce((total, link) => total + (link.issue.storyPoints ?? 0), 0);

    const unfinished = openIssues.filter((link) => link.issue.status !== IssueStatus.DONE);
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const top = await tx.issue.findFirst({
        where: {
          projectId: sprint.projectId,
          sprintLinks: { none: { isOpen: true, removedAt: null } },
        },
        orderBy: { backlogRank: 'asc' },
      });

      await tx.sprint.update({
        where: { id: sprint.id },
        data: { status: SprintStatus.CLOSED, completedPoints, closedAt: now },
      });

      for (const link of openIssues) {
        await tx.sprintIssue.update({
          where: { sprintId_issueId: { sprintId: sprint.id, issueId: link.issueId } },
          data: { isOpen: false, removedAt: link.issue.status === IssueStatus.DONE ? null : now },
        });
      }

      // Unfinished work returns above everything already in the backlog, keeping its
      // relative order. Spacing is sized so the block cannot collide with existing
      // ranks, which are spread a fixed gap apart.
      const ordered = [...unfinished].sort((a, b) =>
        a.issue.backlogRank.toNumber() - b.issue.backlogRank.toNumber(),
      );

      const lowestInBacklog = await tx.issue.findFirst({
        where: { projectId: sprint.projectId, sprintLinks: { none: { isOpen: true, removedAt: null } } },
        orderBy: { backlogRank: 'asc' },
      });
      const ceiling = top ? top.backlogRank.toNumber() : lowestInBacklog ? lowestInBacklog.backlogRank.toNumber() : 0;
      const step = RANK_GAP / (ordered.length + 1);

      for (let i = 0; i < ordered.length; i += 1) {
        await tx.issue.update({
          where: { id: ordered[i].issueId },
          data: { backlogRank: new Prisma.Decimal(ceiling - (ordered.length - i) * step) },
        });
      }

      await tx.activity.create({
        data: {
          projectId: sprint.projectId,
          entityType: 'SPRINT',
          entityId: sprint.id,
          actorId: actor.id,
          action: 'SPRINT_CLOSED',
          newValue: String(completedPoints),
        },
      });
    });

    const closed = await this.requireSprint(sprintId, actor);
    return this.toResponse(closed, closed.project.key);
  }

  // --- Board ----------------------------------------------------------------

  async board(projectKey: string, actor: AuthenticatedUser, query: BoardQueryDto) {
    const project = await this.projects.requireMembership(projectKey, actor);

    const sprint = await this.prisma.sprint.findFirst({
      where: { projectId: project.id, status: SprintStatus.ACTIVE },
      include: this.includeIssues(),
    });

    if (!sprint) return { sprint: null, columns: [] };

    const assigneeFilter =
      query.assignee === 'me' ? actor.id : query.assignee ? this.parseId(query.assignee) : null;

    const cards = sprint.issues
      .filter((link) => link.removedAt === null)
      .map((link) => link.issue)
      .filter((issue) => {
        if (query.unassigned) return issue.assigneeId === null;
        if (assigneeFilter !== null && issue.assigneeId !== assigneeFilter) return false;
        if (query.type?.length && !query.type.includes(issue.type)) return false;
        return true;
      })
      .sort((a, b) => a.backlogRank.toNumber() - b.backlogRank.toNumber());

    const columns = COLUMN_ORDER.map((status) => ({
      status,
      label: COLUMN_LABELS[status],
      cards: cards
        .filter((issue) => issue.status === status)
        .map((issue) => ({
          id: issue.id.toString(),
          key: `${project.key}-${issue.number}`,
          title: issue.title,
          type: issue.type,
          priority: issue.priority,
          storyPoints: issue.storyPoints,
          assignee: issue.assignee
            ? { id: issue.assignee.id.toString(), fullName: issue.assignee.fullName }
            : null,
          version: issue.version,
        })),
    }));

    return { sprint: this.toResponse(sprint, project.key), columns };
  }

  // --- Helpers --------------------------------------------------------------

  private async requireSprint(sprintId: string, actor: AuthenticatedUser) {
    const id = this.parseId(sprintId);

    const sprint = await this.prisma.sprint.findUnique({
      where: { id },
      include: { ...this.includeIssues(), project: { select: { key: true } } },
    });

    if (!sprint) throw problems.notFound('No sprint with that id.');

    // Membership is checked through the owning project, so a non-member cannot
    // distinguish "no such sprint" from "not a member".
    await this.projects.requireMembership(sprint.project.key, actor);
    return sprint;
  }

  private includeIssues() {
    return {
      issues: {
        include: {
          issue: {
            include: {
              assignee: { select: { id: true, fullName: true } },
            },
          },
        },
        orderBy: { addedAt: 'asc' as const },
      },
    };
  }

  private parseId(raw: string): bigint {
    if (!/^\d+$/.test(raw)) throw problems.notFound('No sprint with that id.');
    return BigInt(raw);
  }

  private parseNumber(issueKey: string, projectKey: string): number {
    const match = new RegExp(`^${projectKey}-(\\d+)$`, 'i').exec(issueKey.trim());
    if (!match) throw problems.notFound(`No issue with the key ${issueKey}.`);
    return Number(match[1]);
  }

  private toResponse(
    sprint: {
      id: bigint;
      projectId: bigint;
      name: string;
      goal: string;
      startDate: Date;
      endDate: Date;
      status: SprintStatus;
      committedPoints: number | null;
      completedPoints: number | null;
      startedAt: Date | null;
      closedAt: Date | null;
      issues: {
        issueId: bigint;
        isOpen: boolean;
        removedAt: Date | null;
        addedAfterStart: boolean;
        issue: {
          number: number;
          title: string;
          status: string;
          storyPoints: number | null;
          backlogRank: Prisma.Decimal;
          assigneeId: bigint | null;
        };
      }[];
    },
    projectKey: string,
  ) {
    const members = sprint.issues.filter((link) => link.removedAt === null);

    return {
      id: sprint.id.toString(),
      projectKey,
      name: sprint.name,
      goal: sprint.goal,
      startDate: sprint.startDate.toISOString().slice(0, 10),
      endDate: sprint.endDate.toISOString().slice(0, 10),
      status: sprint.status,
      committedPoints: sprint.committedPoints,
      completedPoints: sprint.completedPoints,
      scopeAddedPoints: members
        .filter((link) => link.addedAfterStart)
        .reduce((total, link) => total + (link.issue.storyPoints ?? 0), 0),
      issueCount: members.length,
      unestimatedCount: members.filter((link) => link.issue.storyPoints === null).length,
      issues: members.map((link) => ({
        key: `${projectKey}-${link.issue.number}`,
        title: link.issue.title,
        status: link.issue.status,
        storyPoints: link.issue.storyPoints,
        addedAfterStart: link.addedAfterStart,
      })),
      startedAt: sprint.startedAt ? sprint.startedAt.toISOString() : null,
      closedAt: sprint.closedAt ? sprint.closedAt.toISOString() : null,
    };
  }
}
