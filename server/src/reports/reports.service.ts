import { Injectable } from '@nestjs/common';
import { IssueStatus, IssueType, Prisma, Priority, SprintStatus } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

const DAY = 86_400_000;
const WEEK = 7 * DAY;

export interface DashboardQuery {
  project?: string;
  sprint?: string;
  member?: string;
  type?: string;
}

const STATUS_ORDER: IssueStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
const TYPE_ORDER: IssueType[] = ['STORY', 'TASK', 'BUG'];
const PRIORITY_ORDER: Priority[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async summary(projectKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);

    const [issues, sprint, waiting] = await Promise.all([
      this.prisma.issue.findMany({
        where: { projectId: project.id, deletedAt: null },
        select: {
          key: true,
          title: true,
          status: true,
          priority: true,
          storyPoints: true,
          assigneeId: true,
          reviewNote: true,
          updatedAt: true,
          assignee: { select: { fullName: true } },
        },
      }),
      this.prisma.sprint.findFirst({
        where: { projectId: project.id, status: 'ACTIVE' },
        orderBy: { startedAt: 'desc' },
        include: {
          issues: {
            where: { removedAt: null, issue: { deletedAt: null } },
            select: { issue: { select: { status: true, storyPoints: true } } },
          },
        },
      }),
      this.prisma.issue.findMany({
        where: { projectId: project.id, deletedAt: null, status: 'IN_REVIEW' },
        orderBy: [{ priority: 'asc' }, { updatedAt: 'asc' }],
        take: 20,
        select: {
          key: true,
          title: true,
          status: true,
          priority: true,
          storyPoints: true,
          reviewNote: true,
          updatedAt: true,
          assignee: { select: { fullName: true } },
        },
      }),
    ]);

    const now = new Date();
    const weekAgo = now.getTime() - WEEK;

    const byStatus = (status: IssueStatus) => issues.filter((i) => i.status === status).length;

    return {
      stats: [
        {
          label: 'Completed',
          value: issues.filter((i) => i.status === 'DONE' && i.updatedAt.getTime() >= weekAgo).length,
          hint: 'Done in the last 7 days',
        },
        { label: 'In progress', value: byStatus('IN_PROGRESS'), hint: 'Being worked on now' },
        { label: 'In review', value: byStatus('IN_REVIEW'), hint: 'Waiting for the PM' },
        {
          label: 'Unassigned',
          value: issues.filter((i) => i.assigneeId === null && i.status !== 'DONE').length,
          hint: 'Open issues with no owner',
        },
      ],
      byStatus: STATUS_ORDER.map((status) => ({
        label: status,
        count: byStatus(status),
      })),
      activeSprint: sprint ? this.toSprintProgress(sprint) : null,
      waitingForReview: waiting.map((issue) => this.toSummaryIssue(issue)),
    };
  }

  async myWork(actor: AuthenticatedUser) {
    const issues = await this.prisma.issue.findMany({
      where: { assigneeId: actor.id, deletedAt: null, status: { not: 'DONE' } },
      orderBy: [{ dueDate: 'asc' }, { priority: 'asc' }, { id: 'asc' }],
      include: {
        project: { select: { key: true, name: true } },
        sprint: { select: { id: true, name: true } },
        epic: { select: { number: true, name: true } },
      },
    });

    const today = new Date().toISOString().slice(0, 10);

    return {
      stats: [
        {
          label: 'Assigned to me',
          value: issues.length,
          hint: 'Open issues you own',
        },
        {
          label: 'Due soon',
          value: issues.filter((i) => i.dueDate && i.dueDate.toISOString().slice(0, 10) <= addDays(today, 3)).length,
          hint: 'Within the next 3 days',
        },
        {
          label: 'In review',
          value: issues.filter((i) => i.status === 'IN_REVIEW').length,
          hint: 'Waiting on someone else',
        },
        {
          label: 'In progress',
          value: issues.filter((i) => i.status === 'IN_PROGRESS').length,
          hint: 'Started but not finished',
        },
      ],
      overdue: issues
        .filter((i) => i.dueDate && i.dueDate.toISOString().slice(0, 10) < today)
        .map((i) => this.toWorkItem(i)),
      active: issues
        .filter((i) => i.status === 'IN_PROGRESS' || i.status === 'IN_REVIEW')
        .map((i) => this.toWorkItem(i)),
      todo: issues.filter((i) => i.status === 'TODO').map((i) => this.toWorkItem(i)),
    };
  }

  async burndown(sprintId: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor);

    const history = sprint.issues;
    const pointsById = new Map(
      history.map((link) => [
        link.issueId.toString(),
        link.pointsAtStart ?? link.issue.storyPoints ?? 0,
      ]),
    );

    const transitions = await this.prisma.activity.findMany({
      where: {
        projectId: sprint.projectId,
        issueId: { in: history.map((link) => link.issueId) },
        field: 'status',
      },
      orderBy: { createdAt: 'asc' },
    });

    const movesByIssue = new Map<string, { at: Date; to: string | null }[]>();
    for (const row of transitions) {
      const id = row.issueId?.toString();
      if (!id) continue;
      const list = movesByIssue.get(id) ?? [];
      list.push({ at: row.createdAt, to: row.newValue });
      movesByIssue.set(id, list);
    }

    const start = startOfDay(sprint.startDate);
    const end = startOfDay(sprint.endDate);
    const days = Math.round((end.getTime() - start.getTime()) / DAY) + 1;
    const committed = [...pointsById.values()].reduce((sum, value) => sum + value, 0);

    const series: { day: number; date: string; remainingPoints: number; completedPoints: number }[] = [];

    for (let day = 0; day < days; day += 1) {
      const cutoff = new Date(start.getTime() + (day + 1) * DAY - 1);

      let remaining = 0;
      let completed = 0;

      for (const [id, points] of pointsById) {
        const status = this.statusAt(movesByIssue.get(id) ?? [], cutoff);
        if (status === IssueStatus.DONE) completed += points;
        else remaining += points;
      }

      series.push({
        day,
        date: new Date(start.getTime() + day * DAY).toISOString().slice(0, 10),
        remainingPoints: remaining,
        completedPoints: completed,
      });
    }

    const ideal = series.map((point) => ({
      day: point.day,
      remainingPoints:
        days > 1
          ? Math.round(Math.max(0, committed - (committed * point.day) / (days - 1)) * 10) / 10
          : committed,
    }));

    return {
      sprint: {
        id: sprint.id.toString(),
        name: sprint.name,
        status: sprint.status,
        startDate: sprint.startDate.toISOString().slice(0, 10),
        endDate: sprint.endDate.toISOString().slice(0, 10),
        committedPoints: committed,
      },
      totalDays: days,
      series,
      ideal,
    };
  }

  async sprintReport(sprintId: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor);

    const rows = sprint.issues;
    const stayed = rows.filter((row) => row.removedAt === null);
    const done = stayed.filter((row) => row.issue.status === IssueStatus.DONE);
    const addedAfterStart = rows.filter((row) => row.addedAfterStart);
    const pointsOf = (list: typeof rows) =>
      list.reduce((sum, row) => sum + (row.issue.storyPoints ?? 0), 0);

    return {
      sprint: {
        id: sprint.id.toString(),
        name: sprint.name,
        goal: sprint.goal,
        status: sprint.status,
        startDate: sprint.startDate.toISOString().slice(0, 10),
        endDate: sprint.endDate.toISOString().slice(0, 10),
        completedAt: sprint.completedAt ? sprint.completedAt.toISOString() : null,
        retroWell: sprint.retroWell,
        retroImprove: sprint.retroImprove,
      },
      issueCount: rows.length,
      doneCount: done.length,
      totalPoints: pointsOf(rows),
      donePoints: pointsOf(done),
      unestimatedCount: rows.filter((row) => row.issue.storyPoints === null).length,
      completionPercent: rows.length ? Math.round((done.length / rows.length) * 100) : 0,
      issuesAddedAfterStart: addedAfterStart.length,
      pointsAddedAfterStart: pointsOf(addedAfterStart),
      carriedOut: rows.filter((row) => row.removalReason === 'SPRINT_COMPLETED').length,
    };
  }

  async dashboard(actor: AuthenticatedUser, query: DashboardQuery) {
    const memberships = await this.prisma.projectMember.findMany({
      where: { userId: actor.id },
      select: { project: { select: { id: true, key: true, name: true, isArchived: true } } },
      orderBy: { project: { key: 'asc' } },
    });

    const allProjects = memberships.map((row) => row.project);

    let selected = allProjects;
    if (query.project) {
      const match = allProjects.find((p) => p.key === query.project!.trim().toUpperCase());
      if (!match) throw problems.notMember();
      selected = [match];
    }

    if (selected.length === 0) return this.emptyDashboard();

    const ids = selected.map((p) => p.id);

    const issueWhere: Prisma.IssueWhereInput = {
      projectId: { in: ids },
      deletedAt: null,
      ...(query.type ? { type: query.type.toUpperCase() as IssueType } : {}),
      ...(query.member
        ? { assigneeId: query.member === 'me' ? actor.id : this.parseId(query.member) }
        : {}),
    };

    if (query.sprint) {
      issueWhere.sprintLinks = {
        some: {
          sprintId: this.parseId(query.sprint),
          OR: [{ removedAt: null }, { removalReason: 'SPRINT_COMPLETED' }],
        },
      };
    }

    const [issues, people] = await Promise.all([
      this.prisma.issue.findMany({
        where: issueWhere,
        select: {
          type: true,
          priority: true,
          status: true,
          storyPoints: true,
          assigneeId: true,
          createdAt: true,
          updatedAt: true,
          assignee: { select: { fullName: true } },
        },
      }),
      this.prisma.projectMember.findMany({
        where: { projectId: { in: ids } },
        select: { user: { select: { id: true, fullName: true } } },
      }),
    ]);

    const now = new Date();
    const weekAgo = now.getTime() - WEEK;

    const countBy = (order: readonly string[], pick: (issue: (typeof issues)[number]) => string) =>
      order.map((label) => ({
        label,
        count: issues.filter((issue) => pick(issue) === label).length,
      }));

    const activeSprints = await this.prisma.sprint.findMany({
      where: { projectId: { in: ids }, status: SprintStatus.ACTIVE },
      include: {
        issues: {
          where: { removedAt: null, issue: { deletedAt: null } },
          select: { issue: { select: { status: true } } },
        },
      },
    });

    const completedSprints = await this.prisma.sprint.findMany({
      where: { projectId: { in: ids }, status: SprintStatus.COMPLETED },
      orderBy: { startDate: 'asc' },
      include: {
        issues: {
          where: { removedAt: null, issue: { deletedAt: null } },
          select: { issue: { select: { status: true } } },
        },
      },
    });

    const overviewRows = this.buildOverview(
      issues.map((issue) => ({
        status: issue.status,
        assigneeId: issue.assigneeId,
        assignee: issue.assignee,
        createdAt: issue.createdAt,
        updatedAt: issue.updatedAt,
      })),
      people.map((row) => ({ id: row.user.id.toString(), name: row.user.fullName })),
      now,
    );

    return {
      filters: {
        project: query.project?.toUpperCase() ?? null,
        sprint: query.sprint ?? null,
        member: query.member ?? null,
        type: query.type?.toUpperCase() ?? null,
      },
      projects: selected.map((p) => ({ key: p.key, name: p.name, isArchived: p.isArchived })),
      totals: {
        issues: issues.length,
        openIssues: issues.filter((i) => i.status !== 'DONE').length,
        completedThisWeek: issues.filter(
          (i) => i.status === 'DONE' && i.updatedAt.getTime() >= weekAgo,
        ).length,
        createdThisWeek: issues.filter((i) => i.createdAt.getTime() >= weekAgo).length,
        unassigned: issues.filter((i) => i.assigneeId === null && i.status !== 'DONE').length,
      },
      byType: countBy(TYPE_ORDER, (issue) => issue.type),
      byStatus: countBy(STATUS_ORDER, (issue) => issue.status),
      byPriority: countBy(PRIORITY_ORDER, (issue) => issue.priority),
      activeSprints: activeSprints.map((sprint) => {
        const total = sprint.issues.length;
        const done = sprint.issues.filter((row) => row.issue.status === 'DONE').length;
        return {
          id: sprint.id.toString(),
          name: sprint.name,
          issueCount: total,
          doneCount: done,
          percent: total ? Math.round((done / total) * 100) : 0,
        };
      }),
      sprintHistory: completedSprints.map((sprint) => {
        const total = sprint.issues.length;
        const done = sprint.issues.filter((row) => row.issue.status === 'DONE').length;
        return {
          id: sprint.id.toString(),
          name: sprint.name,
          startDate: sprint.startDate.toISOString().slice(0, 10),
          endDate: sprint.endDate.toISOString().slice(0, 10),
          issueCount: total,
          doneCount: done,
          percent: total ? Math.round((done / total) * 100) : 0,
        };
      }),
      overview: overviewRows,
    };
  }

  async teamReport(projectKey: string, actor: AuthenticatedUser) {
    const project = await this.access.requireMember(projectKey, actor);

    const [people, issues] = await Promise.all([
      this.prisma.projectMember.findMany({
        where: { projectId: project.id },
        select: { user: { select: { id: true, fullName: true, email: true } } },
        orderBy: { addedAt: 'asc' },
      }),
      this.prisma.issue.findMany({
        where: { projectId: project.id, deletedAt: null },
        select: {
          status: true,
          storyPoints: true,
          assigneeId: true,
          createdAt: true,
          updatedAt: true,
          assignee: { select: { fullName: true } },
        },
      }),
    ]);

    return {
      rows: this.buildOverview(
        issues.map((issue) => ({
          status: issue.status,
          assigneeId: issue.assigneeId,
          assignee: issue.assignee,
          createdAt: issue.createdAt,
          updatedAt: issue.updatedAt,
        })),
        people.map((row) => ({ id: row.user.id.toString(), name: row.user.fullName })),
        new Date(),
      ),
      totals: {
        issues: issues.length,
        open: issues.filter((i) => i.status !== 'DONE').length,
        unestimated: issues.filter((i) => i.storyPoints === null).length,
      },
    };
  }

  private buildOverview(
    issues: {
      status: string;
      assigneeId: bigint | null;
      assignee: { fullName: string } | null;
      createdAt: Date;
      updatedAt: Date;
    }[],
    people: { id: string; name: string }[],
    now: Date,
  ) {
    const since = now.getTime() - WEEK;
    const rows = new Map<
      string,
      {
        id: string;
        name: string;
        todo: number;
        inProgress: number;
        inReview: number;
        done: number;
        total: number;
        open: number;
        donePercent: number;
        doneThisWeek: number;
      }
    >();

    const row = (id: string, name: string) => {
      let entry = rows.get(id);
      if (!entry) {
        entry = {
          id,
          name,
          todo: 0,
          inProgress: 0,
          inReview: 0,
          done: 0,
          total: 0,
          open: 0,
          donePercent: 0,
          doneThisWeek: 0,
        };
        rows.set(id, entry);
      }
      return entry;
    };

    for (const person of people) row(person.id, person.name);

    for (const issue of issues) {
      const entry = issue.assigneeId
        ? row(issue.assigneeId.toString(), issue.assignee?.fullName ?? 'Someone')
        : row('', 'Unassigned');

      entry.total += 1;

      if (issue.status === 'DONE') {
        entry.done += 1;
        if (issue.updatedAt.getTime() >= since) entry.doneThisWeek += 1;
      } else {
        entry.open += 1;
        if (issue.status === 'IN_PROGRESS') entry.inProgress += 1;
        else if (issue.status === 'IN_REVIEW') entry.inReview += 1;
        else entry.todo += 1;
      }
    }

    return [...rows.values()]
      .map((entry) => ({
        ...entry,
        donePercent: entry.total ? Math.round((entry.done / entry.total) * 100) : 0,
      }))
      .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
  }

  private emptyDashboard() {
    return {
      filters: { project: null, sprint: null, member: null, type: null },
      projects: [],
      totals: { issues: 0, openIssues: 0, completedThisWeek: 0, createdThisWeek: 0, unassigned: 0 },
      byType: [],
      byStatus: [],
      byPriority: [],
      activeSprints: [],
      sprintHistory: [],
      overview: [],
    };
  }

  private statusAt(moves: { at: Date; to: string | null }[], cutoff: Date): string {
    let status: string = IssueStatus.TODO;
    let latest: Date | null = null;

    for (const move of moves) {
      if (move.at.getTime() > cutoff.getTime()) continue;
      if (!latest || move.at.getTime() >= latest.getTime()) {
        latest = move.at;
        status = move.to ?? status;
      }
    }

    return status;
  }

  private toSprintProgress(sprint: {
    id: bigint;
    name: string;
    goal: string;
    startDate: Date;
    endDate: Date;
    issues: { issue: { status: string } }[];
  }) {
    const total = sprint.issues.length;
    const done = sprint.issues.filter((row) => row.issue.status === 'DONE').length;

    return {
      id: sprint.id.toString(),
      name: sprint.name,
      goal: sprint.goal,
      startDate: sprint.startDate.toISOString().slice(0, 10),
      endDate: sprint.endDate.toISOString().slice(0, 10),
      totalPoints: total,
      donePoints: done,
      percent: total ? Math.round((done / total) * 100) : 0,
      issueCount: total,
    };
  }

  private toSummaryIssue(issue: {
    key: string;
    title: string;
    status: string;
    priority: string;
    storyPoints: number | null;
    reviewNote: string | null;
    updatedAt: Date;
    assignee: { fullName: string } | null;
  }) {
    return {
      key: issue.key,
      title: issue.title,
      status: issue.status,
      priority: issue.priority,
      storyPoints: issue.storyPoints,
      reviewNote: issue.reviewNote,
      updatedAt: issue.updatedAt.toISOString(),
      assigneeName: issue.assignee?.fullName ?? null,
    };
  }

  private toWorkItem(issue: {
    key: string;
    title: string;
    type: string;
    status: string;
    priority: string;
    storyPoints: number | null;
    dueDate: Date | null;
    project: { key: string; name: string };
    sprint: { id: bigint; name: string } | null;
    epic: { number: number; name: string } | null;
  }) {
    return {
      key: issue.key,
      title: issue.title,
      type: issue.type,
      status: issue.status,
      priority: issue.priority,
      storyPoints: issue.storyPoints,
      dueDate: issue.dueDate ? issue.dueDate.toISOString().slice(0, 10) : null,
      projectKey: issue.project.key,
      projectName: issue.project.name,
      sprint: issue.sprint ? { id: issue.sprint.id.toString(), name: issue.sprint.name } : null,
      epic: issue.epic ? { number: issue.epic.number, name: issue.epic.name } : null,
    };
  }

  private parseId(raw: string): bigint {
    if (!/^\d+$/.test(raw)) throw problems.notFound('No record with that id.');
    return BigInt(raw);
  }

  private async requireSprint(sprintId: string, actor: AuthenticatedUser) {
    const id = this.parseId(sprintId);

    const sprint = await this.prisma.sprint.findUnique({
      where: { id },
      include: {
        project: { select: { key: true } },
        issues: {
          where: {
            OR: [{ removedAt: null }, { removalReason: 'SPRINT_COMPLETED' }],
            issue: { deletedAt: null },
          },
          include: {
            issue: { select: { id: true, status: true, storyPoints: true } },
          },
        },
      },
    });
    if (!sprint) throw problems.notFound('No sprint with that id.');

    await this.access.requireMember(sprint.project.key, actor);
    return sprint;
  }
}

function startOfDay(date: Date): Date {
  const value = new Date(date);
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function addDays(day: string, days: number): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + days * DAY).toISOString().slice(0, 10);
}
