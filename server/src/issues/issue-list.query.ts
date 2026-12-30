import type { Prisma } from '@prisma/client';

export interface IssueListFilters {
  userId: bigint;
  projectKey?: string;
  types?: string[];
  statuses?: string[];
  priorities?: string[];
  assigneeId?: bigint | null;
  unassigned?: boolean;
  search?: string;
  excludeSprintMembers?: boolean;
  epicId?: bigint;
  noEpic?: boolean;
}

export interface IssueListOptions {
  page: number;
  size: number;
  orderBy: 'backlog' | 'key';
}

export interface IssueListRow {
  id: bigint;
  number: number;
  type: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  story_points: number | null;
  backlog_rank: Prisma.Decimal;
  version: number;
  created_at: Date;
  updated_at: Date;
  done_at: Date | null;
  total_count: bigint;
  project_key: string;
  assignee_id: bigint | null;
  assignee_email: string | null;
  assignee_name: string | null;
  reporter_id: bigint;
  reporter_email: string;
  reporter_name: string;
  environment: string | null;
  steps_to_reproduce: string | null;
  expected_result: string | null;
  actual_result: string | null;
  severity: string | null;
  sprint_id: bigint | null;
  sprint_name: string | null;
  epic_id: bigint | null;
  epic_number: number | null;
  epic_name: string | null;
}

const SELECT = `
  i.id, i.number, i.type::text AS type, i.title, i.description,
  i.status::text AS status, i.priority::text AS priority, i.story_points,
  i.backlog_rank, i.version, i.created_at, i.updated_at, i.done_at,
  pr.key AS project_key,
  a.id AS assignee_id, a.email AS assignee_email, a.full_name AS assignee_name,
  r.id AS reporter_id, r.email AS reporter_email, r.full_name AS reporter_name,
  bd.environment, bd.steps_to_reproduce, bd.expected_result, bd.actual_result,
  bd.severity::text AS severity,
  s.id AS sprint_id, s.name AS sprint_name,
  e.id AS epic_id, e.number AS epic_number, e.name AS epic_name
`;

const JOINS = `
  FROM issues i
  JOIN projects pr ON pr.id = i.project_id
  LEFT JOIN users a ON a.id = i.assignee_id
  JOIN users r ON r.id = i.reporter_id
  LEFT JOIN bug_details bd ON bd.issue_id = i.id
  LEFT JOIN LATERAL (
    SELECT sp.id, sp.name
    FROM sprint_issues si
    JOIN sprints sp ON sp.id = si.sprint_id
    WHERE si.issue_id = i.id AND si.is_open AND si.removed_at IS NULL
    LIMIT 1
  ) s ON true
  LEFT JOIN epics e ON e.id = i.epic_id
`;

function buildWhere(filters: IssueListFilters, params: unknown[]): string {
  const clauses: string[] = [];

  params.push(filters.userId);
  const userParam = `$${params.length}`;

  if (filters.projectKey) {
    params.push(filters.projectKey);
    const keyParam = `$${params.length}`;

    clauses.push(
      `i.project_id = (
         SELECT pr2.id FROM projects pr2
         JOIN project_members pm ON pm.project_id = pr2.id AND pm.user_id = ${userParam}
         WHERE pr2.key = ${keyParam}
         LIMIT 1
       )`,
    );
  } else {
    clauses.push(
      `EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = i.project_id AND pm.user_id = ${userParam})`,
    );
  }

  const addList = (column: string, values?: string[]) => {
    if (!values?.length) return;
    params.push(values);
    clauses.push(`${column} = ANY($${params.length}::text[])`);
  };

  addList('i.type::text', filters.types);
  addList('i.status::text', filters.statuses);
  addList('i.priority::text', filters.priorities);

  if (filters.unassigned) {
    clauses.push('i.assignee_id IS NULL');
  } else if (filters.assigneeId !== undefined && filters.assigneeId !== null) {
    params.push(filters.assigneeId);
    clauses.push(`i.assignee_id = $${params.length}`);
  }

  if (filters.search) {
    const keyMatch = /^([A-Za-z]{2,10})-(\d+)$/.exec(filters.search);
    params.push(`%${filters.search}%`);
    const titleParam = `$${params.length}`;

    if (keyMatch) {
      params.push(keyMatch[1].toUpperCase());
      const keyParam = `$${params.length}`;
      params.push(Number(keyMatch[2]));
      const numberParam = `$${params.length}`;
      clauses.push(
        `((pr.key = ${keyParam} AND i.number = ${numberParam}) OR i.title ILIKE ${titleParam})`,
      );
    } else {
      clauses.push(`i.title ILIKE ${titleParam}`);
    }
  }

  if (filters.noEpic) {
    clauses.push('i.epic_id IS NULL');
  } else if (filters.epicId !== undefined) {
    params.push(filters.epicId);
    clauses.push(`i.epic_id = $${params.length}`);
  }

  if (filters.excludeSprintMembers) {
    clauses.push(
      'NOT EXISTS (SELECT 1 FROM sprint_issues si WHERE si.issue_id = i.id AND si.removed_at IS NULL)',
    );
  }

  return clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
}

export function buildIssueListQuery(
  filters: IssueListFilters,
  options: IssueListOptions,
): { rowsSql: string; params: unknown[] } {
  const params: unknown[] = [];
  const where = buildWhere(filters, params);

  const order =
    options.orderBy === 'key'
      ? 'ORDER BY pr.key ASC, i.number ASC'
      : 'ORDER BY i.project_id ASC, i.backlog_rank ASC';

  const offset = (options.page - 1) * options.size;
  const rowParams = [...params, options.size, offset];
  const limitParam = `$${rowParams.length - 1}`;
  const offsetParam = `$${rowParams.length}`;

  return {
    rowsSql: `SELECT ${SELECT}, COUNT(*) OVER () AS total_count ${JOINS} ${where} ${order} LIMIT ${limitParam} OFFSET ${offsetParam}`,
    params: rowParams,
  };
}

export function toIssueResponse(row: IssueListRow) {
  return {
    id: row.id.toString(),
    key: `${row.project_key}-${row.number}`,
    projectKey: row.project_key,
    number: row.number,
    type: row.type,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    storyPoints: row.story_points,
    assignee: row.assignee_id
      ? {
          id: row.assignee_id.toString(),
          email: row.assignee_email ?? '',
          fullName: row.assignee_name ?? '',
        }
      : null,
    reporter: {
      id: row.reporter_id.toString(),
      email: row.reporter_email,
      fullName: row.reporter_name,
    },
    backlogRank: row.backlog_rank.toString(),
    version: row.version,
    sprint: row.sprint_id ? { id: row.sprint_id.toString(), name: row.sprint_name ?? '' } : null,
    epic: row.epic_id
      ? { id: row.epic_id.toString(), number: Number(row.epic_number), name: row.epic_name ?? '' }
      : null,
    bugDetails: row.environment
      ? {
          environment: row.environment,
          stepsToReproduce: row.steps_to_reproduce ?? '',
          expectedResult: row.expected_result ?? '',
          actualResult: row.actual_result ?? '',
          severity: row.severity ?? '',
        }
      : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    doneAt: row.done_at ? row.done_at.toISOString() : null,
  };
}
