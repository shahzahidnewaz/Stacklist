import type { IssueStatus, IssueType, Prisma, Priority } from '@prisma/client';

export interface IssueListFilters {
  projectId?: bigint;
  projectIds?: bigint[];
  q?: string;
  type?: string[];
  status?: string[];
  priority?: string[];
  assigneeId?: bigint;
  unassigned?: boolean;
  epicId?: bigint;
  noEpic?: boolean;
  sprintId?: bigint;
  backlog?: boolean;
  overdue?: boolean;
}

export const ALLOWED_POINTS = [1, 2, 3, 5, 8, 13];

export function buildIssueWhere(filters: IssueListFilters): Prisma.IssueWhereInput {
  const where: Prisma.IssueWhereInput = { deletedAt: null };
  const and: Prisma.IssueWhereInput[] = [];

  if (filters.projectId !== undefined) {
    where.projectId = filters.projectId;
  } else if (filters.projectIds !== undefined) {
    where.projectId = { in: filters.projectIds };
  }

  if (filters.q) {
    const q = filters.q.trim();
    and.push({
      OR: [
        { key: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
      ],
    });
  }

  if (filters.type?.length) where.type = { in: filters.type as IssueType[] };
  if (filters.status?.length) where.status = { in: filters.status as IssueStatus[] };
  if (filters.priority?.length) where.priority = { in: filters.priority as Priority[] };

  if (filters.unassigned) {
    where.assigneeId = null;
  } else if (filters.assigneeId !== undefined) {
    where.assigneeId = filters.assigneeId;
  }

  if (filters.noEpic) {
    where.epicId = null;
  } else if (filters.epicId !== undefined) {
    where.epicId = filters.epicId;
  }

  if (filters.backlog) {
    where.sprintId = null;
  } else if (filters.sprintId !== undefined) {
    where.sprintId = filters.sprintId;
  }

  if (filters.overdue) {
    and.push({ dueDate: { lt: new Date() } });
    and.push({ status: { not: 'DONE' } });
  }

  if (and.length > 0) where.AND = and;
  return where;
}

export const ISSUE_INCLUDE = {
  project: { select: { key: true, name: true } },
  assignee: { select: { id: true, email: true, fullName: true } },
  reporter: { select: { id: true, email: true, fullName: true } },
  sprint: { select: { id: true, name: true, status: true } },
  epic: { select: { number: true, name: true } },
  parent: { select: { key: true } },
  bugDetails: true,
} satisfies Prisma.IssueInclude;

export type IssueWithRelations = Prisma.IssueGetPayload<{ include: typeof ISSUE_INCLUDE }>;
