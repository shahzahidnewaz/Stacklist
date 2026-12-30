import { Injectable } from '@nestjs/common';
import type { IssueStatus, Prisma } from '@prisma/client';
import { AccessService, type ProjectAccess } from '../access/access.service';
import { ActivityService } from '../activity/activity.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import {
  assignedMessage,
  NotificationsService,
  returnedMessage,
  reviewMessage,
} from '../notifications/notifications.service';
import { DEFAULT_TIMER_LIMIT_MINUTES, elapsedMinutes } from '../time/time.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';
import type {
  CreateIssueDto,
  CreateLinkDto,
  MoveIssueDto,
  RankIssueDto,
  SearchIssuesQueryDto,
  StartTimerDto,
  TransitionIssueDto,
  UpdateIssueDto,
} from './dto/issue.dto';
import {
  ALLOWED_POINTS,
  buildIssueWhere,
  ISSUE_INCLUDE,
  type IssueWithRelations,
} from './issue-list.query';

const RANK_GAP = 1000;

@Injectable()
export class IssuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly notifications: NotificationsService,
  ) {}

  async search(actor: AuthenticatedUser, query: SearchIssuesQueryDto) {
    let projectId: bigint | undefined;
    let projectIds: bigint[] | undefined;

    if (query.project) {
      projectId = (await this.access.requireMember(query.project, actor)).id;
    } else {
      const memberships = await this.prisma.projectMember.findMany({
        where: { userId: actor.id },
        select: { projectId: true },
      });
      projectIds = memberships.map((row) => row.projectId);
    }

    const where = buildIssueWhere({
      projectId,
      projectIds,
      q: query.q,
      type: query.type,
      status: query.status,
      priority: query.priority,
      assigneeId: query.assignee ? this.parseId(query.assignee) : undefined,
      unassigned: query.unassigned,
      epicId: query.epic !== undefined ? await this.epicIdFor(query.epic, projectId) : undefined,
      noEpic: query.noEpic,
      sprintId: query.sprint ? this.parseId(query.sprint) : undefined,
      backlog: query.backlog,
      overdue: query.overdue,
    });

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.issue.findMany({
        where,
        orderBy: [{ rank: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.size,
        take: query.size,
        include: ISSUE_INCLUDE,
      }),
      this.prisma.issue.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toResponse(row)),
      page: query.page,
      size: query.size,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.size)),
    };
  }

  async backlog(projectKey: string, actor: AuthenticatedUser, query: SearchIssuesQueryDto) {
    const project = await this.access.requireMember(projectKey, actor);

    const where = buildIssueWhere({
      projectId: project.id,
      backlog: true,
      q: query.q,
      type: query.type,
      status: query.status,
      priority: query.priority,
      epicId: query.epic !== undefined ? await this.epicIdFor(query.epic, project.id) : undefined,
      noEpic: query.noEpic,
    });

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.issue.findMany({
        where,
        orderBy: [{ rank: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.size,
        take: query.size,
        include: ISSUE_INCLUDE,
      }),
      this.prisma.issue.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toResponse(row)),
      page: query.page,
      size: query.size,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.size)),
    };
  }

  async detail(issueKey: string, actor: AuthenticatedUser) {
    const { issueId } = await this.access.requireIssueProject(issueKey, actor);
    const row = await this.prisma.issue.findUniqueOrThrow({
      where: { id: issueId },
      include: ISSUE_INCLUDE,
    });
    return this.toResponse(row);
  }

  async create(projectKey: string, actor: AuthenticatedUser, dto: CreateIssueDto) {
    const project = await this.access.requireMember(projectKey, actor);
    this.assertWritable(project);

    const assigneeId = dto.assigneeId ? this.parseId(dto.assigneeId) : null;
    const epicId = dto.epicNumber !== undefined ? await this.requireEpic(project.id, dto.epicNumber) : null;
    const parentId = dto.parentKey ? await this.resolveProjectIssue(project.id, dto.parentKey) : null;

    if (dto.storyPoints !== undefined && !ALLOWED_POINTS.includes(dto.storyPoints)) {
      throw problems.invalidPoints(dto.storyPoints);
    }

    return this.prisma.$transaction(async (tx) => {
      const bumped = await tx.project.update({
        where: { id: project.id },
        data: { nextIssueNumber: { increment: 1 } },
        select: { key: true, nextIssueNumber: true },
      });

      const number = bumped.nextIssueNumber - 1;

      if (assigneeId) await this.requireAssigneeIsMember(tx, project.id, assigneeId);

      const lowest = await tx.issue.aggregate({
        where: { projectId: project.id, deletedAt: null, sprintId: null },
        _max: { rank: true },
      });
      const rank = (lowest._max.rank ?? 0) + RANK_GAP;

      const created = await tx.issue.create({
        data: {
          projectId: project.id,
          number,
          key: `${bumped.key}-${number}`,
          rank,
          type: dto.type,
          title: dto.title.trim(),
          description: dto.description?.trim() ?? '',
          priority: dto.priority ?? 'MEDIUM',
          storyPoints: dto.storyPoints ?? null,
          estimateMinutes: dto.estimateMinutes ?? null,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          labels: dto.labels ?? [],
          assigneeId,
          reporterId: actor.id,
          epicId,
          parentId,
        },
      });

      if (dto.bugDetails && dto.type === 'BUG') {
        await tx.bugDetails.create({
          data: {
            issueId: created.id,
            environment: dto.bugDetails.environment.trim(),
            stepsToReproduce: dto.bugDetails.stepsToReproduce.trim(),
            expectedResult: dto.bugDetails.expectedResult.trim(),
            actualResult: dto.bugDetails.actualResult.trim(),
            severity: dto.bugDetails.severity,
          },
        });
      }

      await tx.activity.createMany({
        data: [
          ActivityService.entry({
            projectId: project.id,
            issueId: created.id,
            entityType: 'ISSUE',
            entityId: created.id,
            actorId: actor.id,
            action: 'CREATED',
            newValue: created.key,
          }),
          ...(assigneeId
            ? [
                ActivityService.entry({
                  projectId: project.id,
                  issueId: created.id,
                  entityType: 'ISSUE',
                  entityId: created.id,
                  actorId: actor.id,
                  action: 'ASSIGNEE_CHANGED',
                  field: 'assigneeId',
                  newValue: assigneeId.toString(),
                }),
              ]
            : []),
        ],
      });

      if (assigneeId) {
        await this.notifications.notify(tx, {
          userId: assigneeId,
          type: 'ASSIGNED',
          issueId: created.id,
          actorId: actor.id,
          message: assignedMessage(created.key, created.title),
        });
      }

      const reloaded = await tx.issue.findUniqueOrThrow({
        where: { id: created.id },
        include: ISSUE_INCLUDE,
      });
      return this.toResponse(reloaded);
    });
  }

  async update(
    issueKey: string,
    actor: AuthenticatedUser,
    dto: UpdateIssueDto,
    ifMatch: string | undefined,
  ) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    this.assertWritable(project);

    const issue = await this.prisma.issue.findUniqueOrThrow({
      where: { id: issueId },
      include: ISSUE_INCLUDE,
    });

    const version = this.requireVersion(ifMatch, issue.version);

    if (dto.type !== undefined && dto.type !== issue.type) {
      throw problems.fieldImmutable('type');
    }
    if (dto.storyPoints !== undefined && dto.storyPoints !== null && !ALLOWED_POINTS.includes(dto.storyPoints)) {
      throw problems.invalidPoints(dto.storyPoints);
    }
    if (dto.bugDetails && issue.type !== 'BUG') {
      throw problems.unprocessable('Only a bug has bug details.', { field: 'bugDetails' });
    }

    return this.prisma.$transaction(async (tx) => {
      const changes: Prisma.ActivityUncheckedCreateInput[] = [];
      const record = (field: string, before: unknown, after: unknown) => {
        const oldText = this.text(before);
        const newText = this.text(after);
        if (after === undefined || oldText === newText) return;

        const action =
          field === 'priority'
            ? 'PRIORITY_CHANGED'
            : field === 'storyPoints'
              ? 'POINTS_CHANGED'
              : field === 'assigneeId'
                ? 'ASSIGNEE_CHANGED'
                : 'EDITED';

        changes.push(
          ActivityService.entry({
            projectId: project.id,
            issueId: issue.id,
            entityType: 'ISSUE',
            entityId: issue.id,
            actorId: actor.id,
            action,
            field,
            oldValue: oldText,
            newValue: newText,
          }),
        );
      };

      record('title', issue.title, dto.title?.trim());
      record('description', issue.description, dto.description?.trim());
      record('priority', issue.priority, dto.priority);
      record('storyPoints', issue.storyPoints, dto.storyPoints);
      record('estimateMinutes', issue.estimateMinutes, dto.estimateMinutes);
      record('labels', issue.labels.join(', '), dto.labels?.join(', '));
      record('dueDate', issue.dueDate?.toISOString().slice(0, 10) ?? null, dto.dueDate);
      record('reviewNote', issue.reviewNote, dto.reviewNote);
      record('sideColumn', issue.sideColumn, dto.sideColumn);

      const data: Prisma.IssueUncheckedUpdateInput = { version: { increment: 1 } };
      let assigneeChangedTo: bigint | null | undefined;

      if (dto.title !== undefined) data.title = dto.title.trim();
      if (dto.description !== undefined) data.description = dto.description.trim();
      if (dto.priority !== undefined) data.priority = dto.priority;
      if (dto.storyPoints !== undefined) data.storyPoints = dto.storyPoints;
      if (dto.estimateMinutes !== undefined) data.estimateMinutes = dto.estimateMinutes;
      if (dto.labels !== undefined) data.labels = dto.labels;
      if (dto.dueDate !== undefined) data.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
      if (dto.reviewNote !== undefined) data.reviewNote = dto.reviewNote;
      if (dto.sideColumn !== undefined) data.sideColumn = dto.sideColumn;

      if (dto.assigneeId !== undefined) {
        const target = dto.assigneeId === null ? null : this.parseId(dto.assigneeId);
        if (target !== issue.assigneeId) {
          if (target) await this.requireAssigneeIsMember(tx, project.id, target);
          data.assigneeId = target;
          assigneeChangedTo = target;
          record('assigneeId', issue.assigneeId, target);
        }
      }

      if (dto.epicNumber !== undefined) {
        const epicId = dto.epicNumber === null ? null : await this.requireEpic(project.id, dto.epicNumber);
        if (epicId !== issue.epicId) {
          data.epicId = epicId;
          record('epicId', issue.epic?.number ?? null, dto.epicNumber);
        }
      }

      if (changes.length === 0) return this.toResponse(issue);

      const updated = await tx.issue.updateMany({
        where: { id: issue.id, version },
        data,
      });
      if (updated.count === 0) throw problems.versionConflict(this.toResponse(issue), changes.map((c) => c.field ?? ''));

      if (dto.bugDetails && issue.bugDetails) {
        await tx.bugDetails.update({
          where: { issueId: issue.id },
          data: {
            environment: dto.bugDetails.environment.trim(),
            stepsToReproduce: dto.bugDetails.stepsToReproduce.trim(),
            expectedResult: dto.bugDetails.expectedResult.trim(),
            actualResult: dto.bugDetails.actualResult.trim(),
            severity: dto.bugDetails.severity,
          },
        });
        record('bug.severity', issue.bugDetails.severity, dto.bugDetails.severity);
      }

      if (changes.length > 0) await tx.activity.createMany({ data: changes });

      if (assigneeChangedTo) {
        await this.notifications.notify(tx, {
          userId: assigneeChangedTo,
          type: 'ASSIGNED',
          issueId: issue.id,
          actorId: actor.id,
          message: assignedMessage(issue.key, issue.title),
        });
      }

      const reloaded = await tx.issue.findUniqueOrThrow({
        where: { id: issue.id },
        include: ISSUE_INCLUDE,
      });
      return this.toResponse(reloaded);
    });
  }

  async transition(
    issueKey: string,
    actor: AuthenticatedUser,
    dto: TransitionIssueDto,
    ifMatch: string | undefined,
  ) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    this.assertWritable(project);

    const issue = await this.prisma.issue.findUniqueOrThrow({
      where: { id: issueId },
      include: ISSUE_INCLUDE,
    });

    const version = this.requireVersion(ifMatch, issue.version);
    const to = dto.to;

    if (to === issue.status) return this.toResponse(issue);

    const sendingBack = issue.status === 'IN_REVIEW' && to === 'IN_PROGRESS';

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const data: Prisma.IssueUncheckedUpdateInput = {
        status: to,
        version: { increment: 1 },
        sideColumn: null,
        reviewNote: sendingBack ? (dto.reviewNote?.trim() || null) : null,
        doneAt: to === 'DONE' ? now : null,
      };

      if (issue.status === 'DONE') {
        data.reopenedAt = now;
        const sprint = issue.sprintId
          ? await tx.sprint.findUnique({ where: { id: issue.sprintId }, select: { status: true } })
          : null;
        if (sprint?.status === 'COMPLETED') data.sprintId = null;
      }
      if (to === 'DONE') data.reopenedAt = null;

      if (issue.timerStartedAt) {
        data.timerStartedAt = null;
        data.timerLimitMinutes = null;
        await tx.timeLog.create({
          data: {
            issueId: issue.id,
            userId: issue.assigneeId ?? actor.id,
            minutes: elapsedMinutes(issue.timerStartedAt, now, issue.timerLimitMinutes),
            spentOn: new Date(now.toISOString().slice(0, 10)),
            note: 'Work timer',
          },
        });
      }

      const updated = await tx.issue.updateMany({
        where: { id: issue.id, version },
        data,
      });
      if (updated.count === 0) {
        throw problems.versionConflict(this.toResponse(issue), ['status']);
      }

      await tx.activity.create({
        data: ActivityService.entry({
          projectId: project.id,
          issueId: issue.id,
          entityType: 'ISSUE',
          entityId: issue.id,
          actorId: actor.id,
          action: 'STATUS_CHANGED',
          field: 'status',
          oldValue: issue.status,
          newValue: to,
        }),
      });

      if (sendingBack) {
        await tx.comment.create({
          data: {
            issueId: issue.id,
            authorId: actor.id,
            body: dto.reviewNote?.trim()
              ? `Sent back from review: ${dto.reviewNote.trim()}`
              : 'Sent back from review',
          },
        });
        if (issue.assigneeId) {
          await this.notifications.notify(tx, {
            userId: issue.assigneeId,
            type: 'REVIEW_RETURNED',
            issueId: issue.id,
            actorId: actor.id,
            message: returnedMessage(issue.key, issue.title),
          });
        }
      }

      if (to === 'IN_REVIEW') {
        const managers = await tx.projectMember.findMany({
          where: { projectId: project.id, role: 'PM' },
          select: { userId: true },
        });
        await this.notifications.notify(
          tx,
          ...managers.map((manager) => ({
            userId: manager.userId,
            type: 'REVIEW_REQUESTED' as const,
            issueId: issue.id,
            actorId: actor.id,
            message: reviewMessage(issue.key, issue.title),
          })),
        );
      }

      const reloaded = await tx.issue.findUniqueOrThrow({
        where: { id: issue.id },
        include: ISSUE_INCLUDE,
      });
      return this.toResponse(reloaded);
    });
  }

  async startTimer(issueKey: string, actor: AuthenticatedUser, dto: StartTimerDto, ifMatch: string | undefined) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    this.assertWritable(project);

    const issue = await this.prisma.issue.findUniqueOrThrow({
      where: { id: issueId },
      include: ISSUE_INCLUDE,
    });

    if (issue.timerStartedAt) throw problems.timerRunning();
    if (issue.status === 'DONE') {
      throw problems.unprocessable('A Done issue cannot start a timer.', { field: 'status' });
    }

    const version = this.requireVersion(ifMatch, issue.version);
    const limit = dto.limitMinutes ?? DEFAULT_TIMER_LIMIT_MINUTES;

    const updated = await this.prisma.issue.updateMany({
      where: { id: issue.id, version },
      data: {
        timerStartedAt: new Date(),
        timerLimitMinutes: limit,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) throw problems.versionConflict(this.toResponse(issue), ['timerStartedAt']);

    const reloaded = await this.prisma.issue.findUniqueOrThrow({
      where: { id: issue.id },
      include: ISSUE_INCLUDE,
    });
    return this.toResponse(reloaded);
  }

  async stopTimer(issueKey: string, actor: AuthenticatedUser, ifMatch: string | undefined) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    this.assertWritable(project);

    const issue = await this.prisma.issue.findUniqueOrThrow({
      where: { id: issueId },
      include: ISSUE_INCLUDE,
    });

    if (!issue.timerStartedAt) throw problems.timerNotRunning();

    const version = this.requireVersion(ifMatch, issue.version);
    const now = new Date();
    const startedAt = issue.timerStartedAt;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.issue.updateMany({
        where: { id: issue.id, version },
        data: { timerStartedAt: null, timerLimitMinutes: null, version: { increment: 1 } },
      });
      if (updated.count === 0) throw problems.versionConflict(this.toResponse(issue), ['timerStartedAt']);

      await tx.timeLog.create({
        data: {
          issueId: issue.id,
          userId: issue.assigneeId ?? actor.id,
          minutes: elapsedMinutes(startedAt, now, issue.timerLimitMinutes),
          spentOn: new Date(now.toISOString().slice(0, 10)),
          note: 'Work timer',
        },
      });

      const reloaded = await tx.issue.findUniqueOrThrow({
        where: { id: issue.id },
        include: ISSUE_INCLUDE,
      });
      return this.toResponse(reloaded);
    });
  }

  async rank(projectKey: string, actor: AuthenticatedUser, dto: RankIssueDto) {
    const project = await this.access.requirePm(projectKey, actor);
    this.assertWritable(project);

    const moving = await this.requireByKey(project.id, dto.issueKey);

    let rank: number;
    if (dto.beforeKey) {
      const target = await this.requireByKey(project.id, dto.beforeKey);
      const before = await this.prisma.issue.findFirst({
        where: { projectId: project.id, deletedAt: null, sprintId: null, rank: { lt: target.rank } },
        orderBy: { rank: 'desc' },
        select: { rank: true },
      });
      rank = before ? (before.rank + target.rank) / 2 : target.rank - RANK_GAP;
    } else if (dto.afterKey) {
      const target = await this.requireByKey(project.id, dto.afterKey);
      const after = await this.prisma.issue.findFirst({
        where: { projectId: project.id, deletedAt: null, sprintId: null, rank: { gt: target.rank } },
        orderBy: { rank: 'asc' },
        select: { rank: true },
      });
      rank = after ? (target.rank + after.rank) / 2 : target.rank + RANK_GAP;
    } else {
      throw problems.unprocessable('Provide beforeKey or afterKey.', { field: 'beforeKey' });
    }

    const updated = await this.prisma.issue.update({
      where: { id: moving.id },
      data: { rank },
      include: ISSUE_INCLUDE,
    });
    return this.toResponse(updated);
  }

  async moveToSprint(issueKey: string, actor: AuthenticatedUser, dto: MoveIssueDto) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    this.assertWritable(project);

    const issue = await this.prisma.issue.findUniqueOrThrow({
      where: { id: issueId },
      include: ISSUE_INCLUDE,
    });

    if (dto.sprintId === undefined || dto.sprintId === null) {
      if (!issue.sprintId) return this.toResponse(issue);

      return this.prisma.$transaction(async (tx) => {
        await tx.sprintIssue.updateMany({
          where: { issueId: issue.id, removedAt: null },
          data: { removedAt: new Date(), removalReason: 'MANUAL' },
        });
        await tx.issue.update({
          where: { id: issue.id },
          data: { sprint: { disconnect: true }, version: { increment: 1 } },
        });
        const reloaded = await tx.issue.findUniqueOrThrow({
          where: { id: issue.id },
          include: ISSUE_INCLUDE,
        });
        return this.toResponse(reloaded);
      });
    }

    const sprintId = this.parseId(dto.sprintId);
    const sprint = await this.prisma.sprint.findFirst({
      where: { id: sprintId, projectId: project.id },
      select: { id: true, status: true, startedAt: true },
    });
    if (!sprint) throw problems.notFound('No sprint with that id.');
    if (sprint.status === 'COMPLETED') throw problems.sprintCompleted();

    return this.prisma.$transaction(async (tx) => {
      await tx.sprintIssue.updateMany({
        where: { issueId: issue.id, removedAt: null },
        data: { removedAt: new Date(), removalReason: 'MOVED_TO_OTHER_SPRINT' },
      });
      await tx.sprintIssue.create({
        data: {
          sprintId: sprint.id,
          issueId: issue.id,
          addedAfterStart: sprint.status === 'ACTIVE',
          pointsAtStart: sprint.status === 'ACTIVE' ? null : issue.storyPoints,
        },
      });
      await tx.issue.update({
        where: { id: issue.id },
        data: { sprint: { connect: { id: sprint.id } }, version: { increment: 1 } },
      });

      await tx.activity.create({
        data: ActivityService.entry({
          projectId: project.id,
          issueId: issue.id,
          entityType: 'ISSUE',
          entityId: issue.id,
          actorId: actor.id,
          action: 'SPRINT_CHANGED',
          field: 'sprintId',
          oldValue: issue.sprintId?.toString() ?? null,
          newValue: sprint.id.toString(),
        }),
      });

      const reloaded = await tx.issue.findUniqueOrThrow({
        where: { id: issue.id },
        include: ISSUE_INCLUDE,
      });
      return this.toResponse(reloaded);
    });
  }

  async remove(issueKey: string, actor: AuthenticatedUser) {
    const { issueId } = await this.access.requireIssueProject(issueKey, actor, { pmOnly: true });

    await this.prisma.issue.update({
      where: { id: issueId },
      data: { deletedAt: new Date() },
    });
  }

  async listLinks(issueKey: string, actor: AuthenticatedUser) {
    const { issueId } = await this.access.requireIssueProject(issueKey, actor);

    const rows = await this.prisma.issueLink.findMany({
      where: { OR: [{ fromId: issueId }, { toId: issueId }] },
      include: {
        from: { select: { id: true, key: true, title: true, status: true, deletedAt: true } },
        to: { select: { id: true, key: true, title: true, status: true, deletedAt: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return rows.map((row) => {
      const outbound = row.fromId === issueId;
      const other = outbound ? row.to : row.from;
      return {
        id: row.id.toString(),
        kind: row.kind,
        direction: outbound ? 'outbound' : 'inbound',
        key: other.key,
        title: other.title,
        status: other.status,
        deleted: other.deletedAt !== null,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }

  async createLink(issueKey: string, actor: AuthenticatedUser, dto: CreateLinkDto) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    this.assertWritable(project);

    const target = await this.requireByKey(project.id, dto.toKey);
    if (target.id === issueId) throw problems.linkInvalid('An issue cannot link to itself.');

    const existing = await this.prisma.issueLink.findUnique({
      where: { fromId_toId: { fromId: issueId, toId: target.id } },
    });
    if (existing) {
      return { id: existing.id.toString(), kind: existing.kind, createdAt: existing.createdAt.toISOString() };
    }

    const created = await this.prisma.issueLink.create({
      data: { fromId: issueId, toId: target.id, kind: dto.kind },
    });
    return { id: created.id.toString(), kind: created.kind, createdAt: created.createdAt.toISOString() };
  }

  async removeLink(issueKey: string, actor: AuthenticatedUser, linkId: string) {
    const { project, issueId } = await this.access.requireIssueProject(issueKey, actor);
    this.assertWritable(project);

    if (!/^\d+$/.test(linkId)) throw problems.notFound('That link does not exist.');

    const row = await this.prisma.issueLink.findFirst({
      where: { id: BigInt(linkId), OR: [{ fromId: issueId }, { toId: issueId }] },
      select: { id: true },
    });
    if (!row) throw problems.notFound('That link does not exist.');

    await this.prisma.issueLink.delete({ where: { id: row.id } });
  }

  async resolveIssueId(issueKey: string, actor: AuthenticatedUser) {
    return this.access.requireIssueProject(issueKey, actor);
  }

  private assertWritable(project: ProjectAccess): void {
    if (project.isArchived) throw problems.projectArchived();
  }

  private requireVersion(ifMatch: string | undefined, current: number): number {
    if (ifMatch === undefined) throw problems.preconditionRequired();

    const raw = ifMatch.trim().replace(/^"|"$/g, '');
    if (raw === '*') return current;

    if (!/^\d+$/.test(raw)) {
      throw problems.validation('The If-Match header must hold the issue version.', { field: 'If-Match' });
    }
    return Number(raw);
  }

  private async requireAssigneeIsMember(tx: Prisma.TransactionClient, projectId: bigint, userId: bigint) {
    const member = await tx.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { userId: true },
    });
    if (!member) throw problems.assigneeNotMember();
  }

  private async requireByKey(projectId: bigint, key: string) {
    const issue = await this.prisma.issue.findFirst({
      where: { projectId, key: key.trim().toUpperCase(), deletedAt: null },
      select: { id: true, key: true, rank: true },
    });
    if (!issue) throw problems.notFound(`No issue with the key ${key}.`);
    return issue;
  }

  private async resolveProjectIssue(projectId: bigint, key: string): Promise<bigint> {
    const issue = await this.requireByKey(projectId, key);
    return issue.id;
  }

  private async requireEpic(projectId: bigint, epicNumber: number): Promise<bigint> {
    const epic = await this.prisma.epic.findUnique({
      where: { projectId_number: { projectId, number: epicNumber } },
      select: { id: true },
    });
    if (!epic) throw problems.notFound(`No epic number ${epicNumber} in this project.`);
    return epic.id;
  }

  private async epicIdFor(epicNumber: number, projectId?: bigint): Promise<bigint | undefined> {
    if (projectId === undefined) return undefined;
    return this.requireEpic(projectId, epicNumber);
  }

  private parseId(raw: string): bigint {
    if (!/^\d+$/.test(raw)) throw problems.notFound('No record with that id.');
    return BigInt(raw);
  }

  private text(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') return value;
    if (typeof value === 'bigint') return value.toString();
    if (value instanceof Date) return value.toISOString();
    return JSON.stringify(value);
  }

  private toResponse(issue: IssueWithRelations) {
    return {
      id: issue.id.toString(),
      key: issue.key,
      projectKey: issue.project.key,
      projectName: issue.project.name,
      number: issue.number,
      type: issue.type,
      title: issue.title,
      description: issue.description,
      status: issue.status as IssueStatus,
      priority: issue.priority,
      storyPoints: issue.storyPoints,
      estimateMinutes: issue.estimateMinutes,
      dueDate: issue.dueDate ? issue.dueDate.toISOString().slice(0, 10) : null,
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
      bugDetails: issue.bugDetails
        ? {
            environment: issue.bugDetails.environment,
            stepsToReproduce: issue.bugDetails.stepsToReproduce,
            expectedResult: issue.bugDetails.expectedResult,
            actualResult: issue.bugDetails.actualResult,
            severity: issue.bugDetails.severity,
          }
        : null,
      reviewNote: issue.reviewNote,
      reopenedAt: issue.reopenedAt ? issue.reopenedAt.toISOString() : null,
      sideColumn: issue.sideColumn,
      timerStartedAt: issue.timerStartedAt ? issue.timerStartedAt.toISOString() : null,
      timerLimitMinutes: issue.timerLimitMinutes,
      createdAt: issue.createdAt.toISOString(),
      updatedAt: issue.updatedAt.toISOString(),
      doneAt: issue.doneAt ? issue.doneAt.toISOString() : null,
    };
  }
}
