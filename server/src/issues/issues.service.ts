import { Injectable } from '@nestjs/common';
import { IssueStatus, Prisma } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsService } from '../projects/projects.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';
import type {
  CreateIssueDto,
  RankIssueDto,
  SearchIssuesQueryDto,
  UpdateIssueDto,
} from './dto/issue.dto';
import {
  buildIssueListQuery,
  toIssueResponse,
  type IssueListRow,
} from './issue-list.query';

const ALLOWED_POINTS = [1, 2, 3, 5, 8, 13, 21];
const RANK_GAP = 1000;

const TRANSITIONS: Record<IssueStatus, IssueStatus[]> = {
  TO_DO: [IssueStatus.IN_PROGRESS],
  IN_PROGRESS: [IssueStatus.TO_DO, IssueStatus.IN_REVIEW],
  IN_REVIEW: [IssueStatus.IN_PROGRESS, IssueStatus.DONE],
  DONE: [IssueStatus.IN_PROGRESS],
};

type ProjectWithMembers = Awaited<ReturnType<ProjectsService['requireMembership']>>;

@Injectable()
export class IssuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
  ) {}


  async create(projectKey: string, actor: AuthenticatedUser, dto: CreateIssueDto) {
    const project = await this.projects.requirePermission(
      projectKey,
      actor,
      'ISSUE_CREATE',
      'Your role does not allow creating issues.',
    );

    if (project.isArchived) throw problems.projectArchived();

    const title = dto.title?.trim() ?? '';
    if (title.length === 0) {
      throw problems.unprocessable('The title is required.', {
        field: 'title',
        errors: { title: 'must not be blank' },
      });
    }

    if (dto.type === 'BUG' && !dto.bugDetails) {
      throw problems.unprocessable('A bug requires environment, steps, expected, actual and severity.', {
        field: 'bugDetails',
        errors: { bugDetails: 'is required when type is BUG' },
      });
    }

    const assigneeId = await this.resolveAssignee(project, dto.assigneeId, actor);
    this.assertPoints(dto.storyPoints);

    const issue = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ next_issue_number: number }[]>`
        UPDATE projects
        SET next_issue_number = next_issue_number + 1
        WHERE id = ${project.id}
        RETURNING next_issue_number - 1 AS next_issue_number
      `;
      const number = Number(rows[0].next_issue_number);

      const created = await tx.issue.create({
        data: {
          projectId: project.id,
          number,
          type: dto.type,
          title,
          description: dto.description?.trim() ?? '',
          priority: dto.priority ?? 'MEDIUM',
          storyPoints: dto.storyPoints ?? null,
          assigneeId,
          reporterId: actor.id,
          backlogRank: new Prisma.Decimal(number * RANK_GAP),
        },
      });

      if (dto.bugDetails) {
        await tx.bugDetails.create({
          data: { issueId: created.id, ...this.bugDetailsData(dto.bugDetails) },
        });
      }

      await tx.activity.create({
        data: {
          projectId: project.id,
          entityType: 'ISSUE',
          entityId: created.id,
          actorId: actor.id,
          action: 'CREATED',
        },
      });

      return created;
    });

    return this.load(project.key, issue.number, actor);
  }


  async detail(key: string, actor: AuthenticatedUser) {
    const { projectKey, number } = this.parseKey(key);
    return this.load(projectKey, number, actor);
  }

  async search(actor: AuthenticatedUser, query: SearchIssuesQueryDto) {
    const search = query.q?.trim();
    const { rowsSql, params } = buildIssueListQuery(
      {
        userId: actor.id,
        projectKey: query.project?.trim().toUpperCase(),
        types: query.type,
        statuses: query.status,
        priorities: query.priority,
        assigneeId: query.assignee ? this.parseId(query.assignee, 'assignee') : undefined,
        unassigned: query.unassigned,
        search,
      },
      { page: query.page, size: query.size, orderBy: search ? 'key' : 'backlog' },
    );

    const rows = await this.prisma.$queryRawUnsafe<IssueListRow[]>(rowsSql, ...params);
    const total = Number(rows[0]?.total_count ?? 0);

    return {
      items: rows.map(toIssueResponse),
      page: query.page,
      size: query.size,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.size)),
    };
  }

  async backlog(projectKey: string, actor: AuthenticatedUser, page: number, size: number) {
    await this.projects.requireMembership(projectKey, actor);

    const { rowsSql, params } = buildIssueListQuery(
      {
        userId: actor.id,
        projectKey: projectKey.trim().toUpperCase(),
        excludeSprintMembers: true,
      },
      { page, size, orderBy: 'backlog' },
    );

    const rows = await this.prisma.$queryRawUnsafe<IssueListRow[]>(rowsSql, ...params);
    const total = Number(rows[0]?.total_count ?? 0);

    return {
      items: rows.map(toIssueResponse),
      page,
      size,
      total,
      totalPages: Math.max(1, Math.ceil(total / size)),
    };
  }


  async update(key: string, actor: AuthenticatedUser, dto: UpdateIssueDto, ifMatch: string | undefined) {
    const { projectKey, number } = this.parseKey(key);
    const project = await this.projects.requirePermission(
      projectKey,
      actor,
      'ISSUE_EDIT',
      'Your role does not allow editing issues.',
    );
    const issue = await this.requireIssue(project, number);

    if (project.isArchived) throw problems.projectArchived();

    if (ifMatch === undefined || ifMatch.trim() === '') throw problems.preconditionRequired();
    const expected = Number(ifMatch.replace(/"/g, '').trim());
    if (!Number.isInteger(expected)) {
      throw problems.preconditionRequired('The If-Match header must contain the issue version.');
    }

    if (dto.type !== undefined && dto.type !== issue.type) {
      throw problems.fieldImmutable('type');
    }

    const changes: Prisma.IssueUncheckedUpdateInput = {};
    const activity: Prisma.ActivityCreateManyInput[] = [];

    if (dto.title !== undefined) {
      const title = dto.title.trim();
      if (title.length === 0) {
        throw problems.unprocessable('The title is required.', { field: 'title' });
      }
      if (title !== issue.title) {
        changes.title = title;
        activity.push(this.change(project, issue.id, actor, 'title', issue.title, title));
      }
    }

    if (dto.description !== undefined && dto.description.trim() !== issue.description) {
      changes.description = dto.description.trim();
      activity.push(this.change(project, issue.id, actor, 'description', issue.description, dto.description.trim()));
    }

    if (dto.priority !== undefined && dto.priority !== issue.priority) {
      changes.priority = dto.priority;
      activity.push(this.change(project, issue.id, actor, 'priority', issue.priority, dto.priority));
    }

    if (dto.storyPoints !== undefined && dto.storyPoints !== issue.storyPoints) {
      if (dto.storyPoints !== null) this.assertPoints(dto.storyPoints);
      changes.storyPoints = dto.storyPoints;
      activity.push(
        this.change(project, issue.id, actor, 'story_points', String(issue.storyPoints), String(dto.storyPoints)),
      );
    }

    if (dto.assigneeId !== undefined) {
      const next = dto.assigneeId === null ? null : await this.resolveAssignee(project, dto.assigneeId, actor);
      if (next !== issue.assigneeId) {
        changes.assigneeId = next;
        activity.push(
          this.change(project, issue.id, actor, 'assignee', String(issue.assigneeId), String(next)),
        );
      }
    }

    if (dto.status !== undefined && dto.status !== issue.status) {
      await this.assertTransition(issue.status, dto.status, actor, project);
      changes.status = dto.status;
      changes.doneAt = dto.status === IssueStatus.DONE ? new Date() : null;
      activity.push(this.change(project, issue.id, actor, 'status', issue.status, dto.status));
    }

    const now = new Date();
    changes.updatedAt = now;

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.issue.updateMany({
        where: { id: issue.id, version: expected },
        data: { ...changes, version: { increment: 1 } },
      });

      if (result.count === 0) {
        const current = await tx.issue.findUniqueOrThrow({
          where: { id: issue.id },
          include: this.include(),
        });

        const currentValues: Record<string, unknown> = {
          title: current.title,
          description: current.description,
          status: current.status,
          priority: current.priority,
          storyPoints: current.storyPoints,
          assigneeId: current.assigneeId?.toString() ?? null,
        };
        const changedSince = Object.entries(currentValues)
          .filter(([field, value]) => {
            const requested = (dto as Record<string, unknown>)[field];
            return requested !== undefined && requested !== value;
          })
          .map(([field]) => field);

        throw problems.versionConflict(this.toResponse(current), changedSince);
      }

      if (dto.bugDetails) {
        await tx.bugDetails.upsert({
          where: { issueId: issue.id },
          create: { issueId: issue.id, ...this.bugDetailsData(dto.bugDetails) },
          update: this.bugDetailsData(dto.bugDetails),
        });
      }

      if (activity.length > 0) {
        await tx.activity.createMany({ data: activity });
      }

      return tx.issue.findUniqueOrThrow({ where: { id: issue.id }, include: this.include() });
    });

    return this.toResponse(updated);
  }

  async transition(key: string, actor: AuthenticatedUser, to: IssueStatus, ifMatch: string | undefined) {
    return this.update(key, actor, { status: to }, ifMatch);
  }


  async rank(projectKey: string, actor: AuthenticatedUser, dto: RankIssueDto) {
    const project = await this.projects.requirePermission(
      projectKey,
      actor,
      'ISSUE_RANK',
      'Only a project manager or an administrator may reorder the backlog.',
    );

    if (project.isArchived) throw problems.projectArchived();

    const moved = await this.requireIssueByKey(project, dto.issueKey);
    if (!dto.beforeKey && !dto.afterKey) {
      throw problems.unprocessable('Provide beforeKey or afterKey.', { field: 'beforeKey' });
    }
    if (dto.beforeKey && dto.afterKey) {
      throw problems.unprocessable('Provide either beforeKey or afterKey, not both.', { field: 'beforeKey' });
    }

    const anchorKey = (dto.beforeKey ?? dto.afterKey)!;
    const anchor = await this.requireIssueByKey(project, anchorKey);
    if (anchor.id === moved.id) {
      throw problems.unprocessable('An issue cannot be ranked relative to itself.', { field: 'issueKey' });
    }



    const [before, after] = dto.beforeKey
      ? [
          await this.prisma.issue.findFirst({
            where: { projectId: project.id, backlogRank: { lt: anchor.backlogRank }, id: { not: moved.id } },
            orderBy: { backlogRank: 'desc' },
          }),
          anchor,
        ]
      : [
          anchor,
          await this.prisma.issue.findFirst({
            where: { projectId: project.id, backlogRank: { gt: anchor.backlogRank }, id: { not: moved.id } },
            orderBy: { backlogRank: 'asc' },
          }),
        ];

    const next = this.midpoint(before?.backlogRank ?? null, after?.backlogRank ?? null);

    await this.prisma.$transaction([
      this.prisma.issue.update({
        where: { id: moved.id },
        data: { backlogRank: next, updatedAt: new Date() },
      }),
      this.prisma.activity.create({
        data: {
          projectId: project.id,
          entityType: 'ISSUE',
          entityId: moved.id,
          actorId: actor.id,
          action: 'FIELD_CHANGED',
          field: 'backlog_rank',
          oldValue: moved.backlogRank.toString(),
          newValue: next.toString(),
        },
      }),
    ]);

    return this.load(project.key, moved.number, actor);
  }


  private midpoint(before: Prisma.Decimal | null, after: Prisma.Decimal | null): Prisma.Decimal {
    if (before === null && after === null) return new Prisma.Decimal(RANK_GAP);
    if (before === null) return new Prisma.Decimal(after!.toNumber() - RANK_GAP);
    if (after === null) return new Prisma.Decimal(before.toNumber() + RANK_GAP);
    return new Prisma.Decimal((before.toNumber() + after.toNumber()) / 2);
  }

  private async assertTransition(
    from: IssueStatus,
    to: IssueStatus,
    actor: AuthenticatedUser,
    project: ProjectWithMembers,
  ): Promise<void> {
    if (!TRANSITIONS[from].includes(to)) {
      throw problems.invalidTransition(from, to);
    }

    if (from === IssueStatus.DONE) {
      this.projects.assertPermission(
        project,
        actor,
        'ISSUE_REOPEN',
        'Only a project manager or an administrator may reopen a Done issue.',
      );
    }

    if (from === IssueStatus.IN_REVIEW) {
      this.projects.assertPermission(
        project,
        actor,
        'ISSUE_VERIFY',
        'Only a QA member may send an issue back from In Review or verify it as Done.',
      );
    }
  }

  private assertPoints(points: number | null | undefined): void {
    if (points === null || points === undefined) return;
    if (!ALLOWED_POINTS.includes(points)) throw problems.invalidPoints(points);
  }


  private async resolveAssignee(
    project: ProjectWithMembers,
    assigneeId: string | undefined,
    actor: AuthenticatedUser,
  ): Promise<bigint | null> {
    if (assigneeId === undefined || assigneeId === null) return null;
    const userId = this.parseId(assigneeId, 'assigneeId');

    const member = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: project.id, userId } },
    });
    if (!member) throw problems.assigneeNotMember();

    if (userId !== actor.id) {
      this.projects.assertPermission(
        project,
        actor,
        'ISSUE_ASSIGN',
        'A team member may only assign issues to themselves.',
      );
    }

    return userId;
  }

  private bugDetailsData(dto: {
    environment: string;
    stepsToReproduce: string;
    expectedResult: string;
    actualResult: string;
    severity: string;
  }) {
    return {
      environment: dto.environment.trim(),
      stepsToReproduce: dto.stepsToReproduce.trim(),
      expectedResult: dto.expectedResult.trim(),
      actualResult: dto.actualResult.trim(),
      severity: dto.severity as Prisma.BugDetailsUncheckedCreateInput['severity'],
    };
  }

  private change(
    project: { id: bigint },
    issueId: bigint,
    actor: AuthenticatedUser,
    field: string,
    oldValue: string | null,
    newValue: string | null,
  ): Prisma.ActivityCreateManyInput {
    return {
      projectId: project.id,
      entityType: 'ISSUE',
      entityId: issueId,
      actorId: actor.id,
      action: 'FIELD_CHANGED',
      field,
      oldValue,
      newValue,
    };
  }

  private parseKey(key: string): { projectKey: string; number: number } {
    const match = /^([A-Za-z]{2,10})-(\d+)$/.exec(key.trim());
    if (!match) throw problems.notFound(`No issue with the key ${key}.`);
    return { projectKey: match[1].toUpperCase(), number: Number(match[2]) };
  }

  private parseId(raw: string, field: string): bigint {
    if (!/^\d+$/.test(raw)) {
      throw problems.unprocessable(`${field} must be a numeric id.`, { field });
    }
    return BigInt(raw);
  }

  private async requireIssue(project: ProjectWithMembers, number: number) {
    const issue = await this.prisma.issue.findUnique({
      where: { projectId_number: { projectId: project.id, number } },
      include: this.include(),
    });
    if (!issue) throw problems.notFound(`No issue ${project.key}-${number}.`);
    return issue;
  }

  private async requireIssueByKey(project: ProjectWithMembers, key: string) {
    const { projectKey, number } = this.parseKey(key);
    if (projectKey !== project.key) {
      throw problems.notFound(`No issue with the key ${key}.`);
    }
    return this.requireIssue(project, number);
  }

  private async load(projectKey: string, number: number, actor: AuthenticatedUser) {
    const project = await this.projects.requireMembership(projectKey, actor);
    const issue = await this.requireIssue(project, number);
    return this.toResponse(issue);
  }

  private include() {
    return {
      project: { select: { key: true } },
      assignee: { select: { id: true, email: true, fullName: true } },
      reporter: { select: { id: true, email: true, fullName: true } },
      bugDetails: true,
      sprintLinks: {
        where: { isOpen: true, removedAt: null },
        include: { sprint: { select: { id: true, name: true } } },
        take: 1,
      },
    };
  }

  private toResponse(issue: {
    id: bigint;
    number: number;
    type: string;
    title: string;
    description: string;
    status: string;
    priority: string;
    storyPoints: number | null;
    backlogRank: Prisma.Decimal;
    version: number;
    createdAt: Date;
    updatedAt: Date;
    doneAt: Date | null;
    project: { key: string };
    assignee: { id: bigint; email: string; fullName: string } | null;
    reporter: { id: bigint; email: string; fullName: string } | null;
    bugDetails: {
      environment: string;
      stepsToReproduce: string;
      expectedResult: string;
      actualResult: string;
      severity: string;
    } | null;
    sprintLinks: { sprint: { id: bigint; name: string } }[];
  }) {
    const sprint = issue.sprintLinks[0]?.sprint ?? null;

    return {
      id: issue.id.toString(),
      key: `${issue.project.key}-${issue.number}`,
      projectKey: issue.project.key,
      number: issue.number,
      type: issue.type,
      title: issue.title,
      description: issue.description,
      status: issue.status,
      priority: issue.priority,
      storyPoints: issue.storyPoints,
      assignee: issue.assignee
        ? { id: issue.assignee.id.toString(), email: issue.assignee.email, fullName: issue.assignee.fullName }
        : null,
      reporter: issue.reporter
        ? { id: issue.reporter.id.toString(), email: issue.reporter.email, fullName: issue.reporter.fullName }
        : { id: '', email: '', fullName: 'Unknown' },
      backlogRank: issue.backlogRank.toString(),
      version: issue.version,
      sprint: sprint ? { id: sprint.id.toString(), name: sprint.name } : null,
      bugDetails: issue.bugDetails
        ? {
            environment: issue.bugDetails.environment,
            stepsToReproduce: issue.bugDetails.stepsToReproduce,
            expectedResult: issue.bugDetails.expectedResult,
            actualResult: issue.bugDetails.actualResult,
            severity: issue.bugDetails.severity,
          }
        : null,
      createdAt: issue.createdAt.toISOString(),
      updatedAt: issue.updatedAt.toISOString(),
      doneAt: issue.doneAt ? issue.doneAt.toISOString() : null,
    };
  }
}
