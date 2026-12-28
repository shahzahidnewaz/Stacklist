import { Injectable } from '@nestjs/common';
import { IssueStatus, Prisma, SprintStatus } from '@prisma/client';
import { problems } from '../common/problem-details.exception';
import { PrismaService } from '../prisma/prisma.module';
import { ProjectsService } from '../projects/projects.service';
import type { AuthenticatedUser } from '../auth/jwt-auth.guard';

const DAY = 24 * 60 * 60 * 1000;

export interface DashboardQuery {
  project?: string;
  sprint?: string;
  member?: string;
  type?: string;
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
  ) {}

  /**
   * Remaining points per day, reconstructed from the status history rather than from
   * the current state, so reopening an issue correctly raises the remaining figure on
   * the day it happened.
   */
  async burndown(sprintId: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor);

    const members = sprint.issues.filter((link) => link.removedAt === null);
    const history = sprint.issues;
    const committed = sprint.committedPoints ?? this.sumPoints(members);

    const transitions = await this.prisma.activity.findMany({
      where: {
        projectId: sprint.projectId,
        entityType: 'ISSUE',
        field: 'status',
        entityId: { in: history.map((link) => link.issueId) },
      },
      orderBy: { createdAt: 'asc' },
    });

    const pointsById = new Map(history.map((link) => [link.issueId.toString(), link.issue.storyPoints ?? 0]));

    const start = startOfDay(sprint.startDate);
    const end = startOfDay(sprint.endDate);
    const days = Math.round((end.getTime() - start.getTime()) / DAY) + 1;

    const moves = transitions.map((row) => ({
      issueId: row.entityId.toString(),
      at: row.createdAt,
      to: row.newValue,
    }));

    const movesByIssue = new Map<string, typeof moves>();
    for (const move of moves) {
      const list = movesByIssue.get(move.issueId);
      if (list) list.push(move);
      else movesByIssue.set(move.issueId, [move]);
    }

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
        days > 1 ? Math.max(0, committed - (committed * point.day) / (days - 1)) : 0,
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
    const members = sprint.issues.filter((link) => link.removedAt === null);
    const history = sprint.issues;

    const committed = sprint.committedPoints ?? this.sumPoints(history);
    const completedIssues = members.filter((link) => link.issue.status === IssueStatus.DONE);
    const completed = sprint.completedPoints ?? this.sumPoints(completedIssues);
    const addedAfterStart = history.filter((link) => link.addedAfterStart);

    return {
      sprint: {
        id: sprint.id.toString(),
        name: sprint.name,
        goal: sprint.goal,
        status: sprint.status,
        startDate: sprint.startDate.toISOString().slice(0, 10),
        endDate: sprint.endDate.toISOString().slice(0, 10),
        closedAt: sprint.closedAt ? sprint.closedAt.toISOString() : null,
      },
      committedPoints: committed,
      completedPoints: completed,
      completionPercent: committed > 0 ? Math.round((completed / committed) * 100) : 0,
      issuesCompleted: completedIssues.length,
      issuesNotCompleted: history.length - completedIssues.length,
      issuesAddedAfterStart: addedAfterStart.length,
      pointsAddedAfterStart: this.sumPoints(addedAfterStart),
      totalIssues: history.length,
    };
  }

  async dashboard(actor: AuthenticatedUser, query: DashboardQuery) {
    const memberProjects = await this.prisma.project.findMany({
      where: { members: { some: { userId: actor.id } } },
      select: { id: true, key: true, name: true, isArchived: true },
      orderBy: { key: 'asc' },
    });

    if (memberProjects.length === 0) {
      return this.emptyDashboard();
    }

    let projectIds = memberProjects.map((p) => p.id);
    if (query.project) {
      const match = memberProjects.find((p) => p.key === query.project!.toUpperCase());
      if (!match) throw problems.notFound(`No project with the key ${query.project}.`);
      projectIds = [match.id];
    }

    const issueWhere: Prisma.IssueWhereInput = { projectId: { in: projectIds } };
    if (query.type) issueWhere.type = query.type.toUpperCase() as Prisma.IssueWhereInput['type'];
    if (query.member) {
      issueWhere.assigneeId = query.member === 'me' ? actor.id : this.parseId(query.member);
    }

    if (query.sprint) {
      const sprint = await this.prisma.sprint.findFirst({
        where: { id: this.parseId(query.sprint), projectId: { in: projectIds } },
      });
      if (!sprint) throw problems.notFound('No sprint with that id.');
      issueWhere.sprintLinks = { some: { sprintId: sprint.id, removedAt: null } };
    }

    const issues = await this.prisma.issue.findMany({
      where: issueWhere,
      select: {
        id: true,
        type: true,
        status: true,
        priority: true,
        storyPoints: true,
        projectId: true,
        assigneeId: true,
        bugDetails: { select: { severity: true } },
      },
    });

    const byProject = this.countBy(issues, (i) => i.projectId.toString());
    const byType = this.countBy(issues, (i) => i.type);
    const byPriority = this.countBy(issues, (i) => i.priority);
    const byStatus = this.countBy(issues, (i) => i.status);

    const bugs = issues.filter((i) => i.type === 'BUG');
    const bugsBySeverity = this.countBy(
      bugs.filter((b) => b.bugDetails),
      (b) => b.bugDetails!.severity,
    );
    const bugsByStatus = this.countBy(bugs, (b) => b.status);

    const openIssues = issues.filter((i) => i.status !== IssueStatus.DONE);
    const completedPoints = issues
      .filter((i) => i.status === IssueStatus.DONE)
      .reduce((t, i) => t + (i.storyPoints ?? 0), 0);
    const remainingPoints = openIssues.reduce((t, i) => t + (i.storyPoints ?? 0), 0);

    const activeSprints = await this.prisma.sprint.findMany({
      where: { projectId: { in: projectIds }, status: SprintStatus.ACTIVE },
      include: {
        issues: { where: { removedAt: null }, include: { issue: { select: { status: true, storyPoints: true } } } },
      },
    });

    const activeSprintProgress = activeSprints.map((sprint) => {
      const links = sprint.issues;
      const total = links.reduce((t, l) => t + (l.issue.storyPoints ?? 0), 0);
      const done = links
        .filter((l) => l.issue.status === IssueStatus.DONE)
        .reduce((t, l) => t + (l.issue.storyPoints ?? 0), 0);
      return {
        sprintId: sprint.id.toString(),
        name: sprint.name,
        committedPoints: sprint.committedPoints ?? total,
        totalPoints: total,
        completedPoints: done,
        remainingPoints: total - done,
        issueCount: links.length,
      };
    });

    const closedSprints = await this.prisma.sprint.findMany({
      where: { projectId: { in: projectIds }, status: SprintStatus.CLOSED },
      orderBy: { startDate: 'asc' },
      include: {
        issues: { where: { removedAt: null }, include: { issue: { select: { status: true, storyPoints: true } } } },
      },
    });

    const sprintHistory = closedSprints.map((sprint) => {
      const total = sprint.issues.reduce((t, l) => t + (l.issue.storyPoints ?? 0), 0);
      const done = sprint.issues
        .filter((l) => l.issue.status === IssueStatus.DONE)
        .reduce((t, l) => t + (l.issue.storyPoints ?? 0), 0);
      const committed = sprint.committedPoints ?? total;
      return {
        sprintId: sprint.id.toString(),
        name: sprint.name,
        startDate: sprint.startDate.toISOString().slice(0, 10),
        endDate: sprint.endDate.toISOString().slice(0, 10),
        committedPoints: committed,
        completedPoints: sprint.completedPoints ?? done,
        completionPercent: committed > 0 ? Math.round(((sprint.completedPoints ?? done) / committed) * 100) : 0,
      };
    });

    const workload = await this.workload(projectIds, query);

    return {
      filters: {
        project: query.project?.toUpperCase() ?? null,
        sprint: query.sprint ?? null,
        member: query.member ?? null,
        type: query.type?.toUpperCase() ?? null,
      },
      activeProjects: memberProjects
        .filter((p) => !p.isArchived && projectIds.includes(p.id))
        .map((p) => ({ key: p.key, name: p.name })),
      issuesByProject: memberProjects
        .filter((p) => projectIds.includes(p.id))
        .map((p) => ({ key: p.key, name: p.name, count: byProject[p.id.toString()] ?? 0 })),
      issuesByType: byType,
      issuesByPriority: byPriority,
      issuesByStatus: byStatus,
      activeSprintProgress,
      completedPoints,
      remainingPoints,
      bugsBySeverity,
      bugsByStatus,
      sprintHistory,
      workload,
      totals: { issues: issues.length, bugs: bugs.length, openIssues: openIssues.length },
    };
  }

  async workload(projectIds: bigint[], query: DashboardQuery) {
    const members = await this.prisma.projectMember.findMany({
      where: { projectId: { in: projectIds } },
      include: { user: { select: { id: true, fullName: true, email: true, isActive: true } } },
    });

    const unique = new Map<string, { id: string; fullName: string; email: string }>();
    for (const member of members) {
      unique.set(member.user.id.toString(), {
        id: member.user.id.toString(),
        fullName: member.user.fullName,
        email: member.user.email,
      });
    }

    const issueWhere: Prisma.IssueWhereInput = {
      projectId: { in: projectIds },
      status: { not: IssueStatus.DONE },
    };
    if (query.type) issueWhere.type = query.type.toUpperCase() as Prisma.IssueWhereInput['type'];

    const open = await this.prisma.issue.findMany({
      where: issueWhere,
      select: { assigneeId: true, status: true, storyPoints: true },
    });

    const rows = [...unique.values()].map((user) => {
      const mine = open.filter((i) => i.assigneeId?.toString() === user.id);
      const byStatus = this.countBy(mine, (i) => i.status);
      return {
        user,
        openIssues: mine.length,
        openPoints: mine.reduce((t, i) => t + (i.storyPoints ?? 0), 0),
        byStatus,
      };
    });

    const unassigned = open.filter((i) => i.assigneeId === null);

    rows.sort((a, b) => b.openPoints - a.openPoints || a.user.fullName.localeCompare(b.user.fullName));

    return {
      members: rows,
      unassigned: {
        openIssues: unassigned.length,
        openPoints: unassigned.reduce((t, i) => t + (i.storyPoints ?? 0), 0),
      },
    };
  }

  private emptyDashboard() {
    return {
      filters: { project: null, sprint: null, member: null, type: null },
      activeProjects: [],
      issuesByProject: [],
      issuesByType: {},
      issuesByPriority: {},
      issuesByStatus: {},
      activeSprintProgress: [],
      completedPoints: 0,
      remainingPoints: 0,
      bugsBySeverity: {},
      bugsByStatus: {},
      sprintHistory: [],
      workload: { members: [], unassigned: { openIssues: 0, openPoints: 0 } },
      totals: { issues: 0, bugs: 0, openIssues: 0 },
    };
  }

  private statusAt(
    moves: { issueId: string; at: Date; to: string | null }[],
    cutoff: Date,
  ): string {
    let status: string = IssueStatus.TO_DO;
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

  private countBy<T>(items: T[], key: (item: T) => string): Record<string, number> {
    return items.reduce<Record<string, number>>((counts, item) => {
      const value = key(item);
      counts[value] = (counts[value] ?? 0) + 1;
      return counts;
    }, {});
  }

  private sumPoints(links: { issue: { storyPoints: number | null } }[]): number {
    return links.reduce((total, link) => total + (link.issue.storyPoints ?? 0), 0);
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
        issues: { include: { issue: { select: { id: true, number: true, status: true, storyPoints: true } } } },
      },
    });
    if (!sprint) throw problems.notFound('No sprint with that id.');

    await this.projects.requireMembership(sprint.project.key, actor);
    return sprint;
  }
}

function startOfDay(date: Date): Date {
  const value = new Date(date);
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}
