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


  async burndown(sprintId: string, actor: AuthenticatedUser) {
    const sprint = await this.requireSprint(sprintId, actor, 'REPORT_VIEW');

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
    const sprint = await this.requireSprint(sprintId, actor, 'REPORT_VIEW');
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

    const allowed = await this.projects.projectsGranting(
      memberProjects.map((p) => p.id),
      actor,
      'DASHBOARD_VIEW',
    );
    if (allowed.length === 0) {
      throw problems.forbiddenRole('Your role does not allow viewing the dashboard.');
    }

    memberProjects.splice(0, memberProjects.length, ...memberProjects.filter((p) => allowed.includes(p.id)));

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

    const params: unknown[] = [projectIds];
    const clauses: string[] = ['i.project_id = ANY($1::bigint[])'];

    if (query.type) {
      params.push(query.type.toUpperCase());
      clauses.push(`i.type::text = $${params.length}`);
    }
    if (query.member) {
      params.push(query.member === 'me' ? actor.id : this.parseId(query.member));
      clauses.push(`i.assignee_id = $${params.length}`);
    }
    if (query.sprint) {
      params.push(this.parseId(query.sprint));
      clauses.push(
        `EXISTS (SELECT 1 FROM sprint_issues si WHERE si.issue_id = i.id AND si.sprint_id = $${params.length} AND si.removed_at IS NULL)`,
      );
    }

    const where = `WHERE ${clauses.join(' AND ')}`;

    const [byProjectRows, byTypeRows, byPriorityRows, byStatusRows, severityRows, bugStatusRows, totalsRows] =
      await Promise.all([
        this.prisma.$queryRawUnsafe<{ project_id: bigint; n: bigint }[]>(
          `SELECT i.project_id, COUNT(*)::bigint AS n FROM issues i ${where} GROUP BY i.project_id`,
          ...params,
        ),
        this.prisma.$queryRawUnsafe<{ k: string; n: bigint }[]>(
          `SELECT i.type::text AS k, COUNT(*)::bigint AS n FROM issues i ${where} GROUP BY i.type`,
          ...params,
        ),
        this.prisma.$queryRawUnsafe<{ k: string; n: bigint }[]>(
          `SELECT i.priority::text AS k, COUNT(*)::bigint AS n FROM issues i ${where} GROUP BY i.priority`,
          ...params,
        ),
        this.prisma.$queryRawUnsafe<{ k: string; n: bigint }[]>(
          `SELECT i.status::text AS k, COUNT(*)::bigint AS n FROM issues i ${where} GROUP BY i.status`,
          ...params,
        ),
        this.prisma.$queryRawUnsafe<{ k: string; n: bigint }[]>(
          `SELECT bd.severity::text AS k, COUNT(*)::bigint AS n
           FROM issues i JOIN bug_details bd ON bd.issue_id = i.id
           ${where} AND i.type = 'BUG' GROUP BY bd.severity`,
          ...params,
        ),
        this.prisma.$queryRawUnsafe<{ k: string; n: bigint }[]>(
          `SELECT i.status::text AS k, COUNT(*)::bigint AS n
           FROM issues i ${where} AND i.type = 'BUG' GROUP BY i.status`,
          ...params,
        ),
        this.prisma.$queryRawUnsafe<{ total: bigint; bugs: bigint; open: bigint; done_pts: bigint; open_pts: bigint }[]>(
          `SELECT COUNT(*)::bigint AS total,
                  COUNT(*) FILTER (WHERE i.type = 'BUG')::bigint AS bugs,
                  COUNT(*) FILTER (WHERE i.status <> 'DONE')::bigint AS open,
                  COALESCE(SUM(i.story_points) FILTER (WHERE i.status = 'DONE'), 0)::bigint AS done_pts,
                  COALESCE(SUM(i.story_points) FILTER (WHERE i.status <> 'DONE'), 0)::bigint AS open_pts
           FROM issues i ${where}`,
          ...params,
        ),
      ]);

    const toCounts = (rows: { k: string; n: bigint }[]) =>
      rows.reduce<Record<string, number>>((acc, row) => {
        acc[row.k] = Number(row.n);
        return acc;
      }, {});

    const byProject: Record<string, number> = {};
    for (const row of byProjectRows) byProject[row.project_id.toString()] = Number(row.n);

    const byType = toCounts(byTypeRows);
    const byPriority = toCounts(byPriorityRows);
    const byStatus = toCounts(byStatusRows);
    const bugsBySeverity = toCounts(severityRows);
    const bugsByStatus = toCounts(bugStatusRows);

    const summary = totalsRows[0];
    const totalIssues = Number(summary?.total ?? 0);
    const bugCount = Number(summary?.bugs ?? 0);
    const openCount = Number(summary?.open ?? 0);
    const completedPoints = Number(summary?.done_pts ?? 0);
    const remainingPoints = Number(summary?.open_pts ?? 0);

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
      totals: { issues: totalIssues, bugs: bugCount, openIssues: openCount },
    };
  }

  async workload(projectIds: bigint[], query: DashboardQuery) {
    const params: unknown[] = [projectIds];
    const typeClause = query.type
      ? `AND i.type::text = $${(params.push(query.type.toUpperCase()), params.length)}`
      : '';

    const [memberRows, statusRows, totalsRows] = await Promise.all([
      this.prisma.$queryRawUnsafe<
        { user_id: bigint; full_name: string; email: string; open_issues: bigint; open_points: bigint }[]
      >(
        `SELECT u.id AS user_id, u.full_name, u.email,
                COUNT(i.id)::bigint AS open_issues,
                COALESCE(SUM(i.story_points), 0)::bigint AS open_points
         FROM project_members pm
         JOIN users u ON u.id = pm.user_id
         LEFT JOIN issues i
           ON i.assignee_id = u.id
          AND i.project_id = pm.project_id
          AND i.status <> 'DONE'
          ${typeClause}
         WHERE pm.project_id = ANY($1::bigint[])
         GROUP BY u.id, u.full_name, u.email`,
        ...params,
      ),
      this.prisma.$queryRawUnsafe<{ assignee_id: bigint | null; status: string; n: bigint }[]>(
        `SELECT i.assignee_id, i.status::text AS status, COUNT(*)::bigint AS n
         FROM issues i
         WHERE i.project_id = ANY($1::bigint[]) AND i.status <> 'DONE' ${typeClause}
         GROUP BY i.assignee_id, i.status`,
        ...params,
      ),
      this.prisma.$queryRawUnsafe<{ open_issues: bigint; open_points: bigint }[]>(
        `SELECT COUNT(*)::bigint AS open_issues, COALESCE(SUM(i.story_points), 0)::bigint AS open_points
         FROM issues i
         WHERE i.project_id = ANY($1::bigint[]) AND i.assignee_id IS NULL AND i.status <> 'DONE' ${typeClause}`,
        ...params,
      ),
    ]);

    const statusByUser = new Map<string, Record<string, number>>();
    for (const row of statusRows) {
      if (!row.assignee_id) continue;
      const id = row.assignee_id.toString();
      const bucket = statusByUser.get(id) ?? {};
      bucket[row.status] = Number(row.n);
      statusByUser.set(id, bucket);
    }

    const seen = new Set<string>();
    const rows = [];
    for (const row of memberRows) {
      const id = row.user_id.toString();
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push({
        user: { id, fullName: row.full_name, email: row.email },
        openIssues: Number(row.open_issues),
        openPoints: Number(row.open_points),
        byStatus: statusByUser.get(id) ?? {},
      });
    }

    rows.sort((a, b) => b.openPoints - a.openPoints || a.user.fullName.localeCompare(b.user.fullName));

    return {
      members: rows,
      unassigned: {
        openIssues: Number(totalsRows[0]?.open_issues ?? 0),
        openPoints: Number(totalsRows[0]?.open_points ?? 0),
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

  private sumPoints(links: { issue: { storyPoints: number | null } }[]): number {
    return links.reduce((total, link) => total + (link.issue.storyPoints ?? 0), 0);
  }

  private parseId(raw: string): bigint {
    if (!/^\d+$/.test(raw)) throw problems.notFound('No record with that id.');
    return BigInt(raw);
  }

  private async requireSprint(sprintId: string, actor: AuthenticatedUser, permission?: 'REPORT_VIEW') {
    const id = this.parseId(sprintId);

    const sprint = await this.prisma.sprint.findUnique({
      where: { id },
      include: {
        project: { select: { key: true } },
        issues: { include: { issue: { select: { id: true, number: true, status: true, storyPoints: true } } } },
      },
    });
    if (!sprint) throw problems.notFound('No sprint with that id.');

    if (permission) {
      await this.projects.requirePermission(
        sprint.project.key,
        actor,
        permission,
        'Your role does not allow reading reports.',
      );
    } else {
      await this.projects.requireMembership(sprint.project.key, actor);
    }

    return sprint;
  }
}

function startOfDay(date: Date): Date {
  const value = new Date(date);
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}
