export type IssueType = 'STORY' | 'TASK' | 'BUG';
export type IssueStatus = 'TO_DO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
export type Priority = 'LOWEST' | 'LOW' | 'MEDIUM' | 'HIGH' | 'HIGHEST';
export type Severity = 'MINOR' | 'MAJOR' | 'CRITICAL' | 'BLOCKER';
export type SystemRole = 'ADMIN' | 'PROJECT_MANAGER' | 'TEAM_MEMBER';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: SystemRole;
  isActive: boolean;
  mustResetPw: boolean;
}

export type Permission =
  | 'PROJECT_BROWSE'
  | 'PROJECT_EDIT'
  | 'MEMBER_MANAGE'
  | 'PERMISSION_MANAGE'
  | 'ISSUE_CREATE'
  | 'ISSUE_EDIT'
  | 'ISSUE_ASSIGN'
  | 'ISSUE_TRANSITION'
  | 'ISSUE_VERIFY'
  | 'ISSUE_REOPEN'
  | 'ISSUE_RANK'
  | 'ISSUE_LINK'
  | 'COMMENT_CREATE'
  | 'EPIC_MANAGE'
  | 'SPRINT_MANAGE'
  | 'REPORT_VIEW'
  | 'DASHBOARD_VIEW';

export interface ProjectMember {
  id: string;
  email: string;
  fullName: string;
  role: string;
  roleKey: string;
  roleName: string;
  addedAt: string;
}

export interface Project {
  id: string;
  key: string;
  name: string;
  description: string;
  objectives: string;
  startDate: string;
  endDate: string;
  isArchived: boolean;
  nextIssueNumber: number;
  manager: ProjectMember;
  members: ProjectMember[];
  permissions: Permission[];
  createdAt: string;
}

export interface PermissionDescriptor {
  key: Permission;
  label: string;
}

export interface PermissionGroup {
  label: string;
  permissions: PermissionDescriptor[];
}

export interface RoleDefinition {
  key: string;
  name: string;
  description: string;
  permissions: Permission[];
  isSystem: boolean;
  memberCount: number;
}

export interface RoleCatalogue {
  items: RoleDefinition[];
  catalogue: PermissionDescriptor[];
  groups: PermissionGroup[];
}

export interface SchemeRole {
  key: string;
  name: string;
  permissions: Permission[];
  customized: boolean;
}

export interface PermissionScheme {
  roles: SchemeRole[];
  mine: Permission[];
  catalogue: PermissionDescriptor[];
  groups: PermissionGroup[];
}

export interface BugDetails {
  environment: string;
  stepsToReproduce: string;
  expectedResult: string;
  actualResult: string;
  severity: Severity;
}

export interface IssueUserRef {
  id: string;
  email: string;
  fullName: string;
}

export interface Issue {
  id: string;
  key: string;
  projectKey: string;
  number: number;
  type: IssueType;
  title: string;
  description: string;
  status: IssueStatus;
  priority: Priority;
  storyPoints: number | null;
  assignee: IssueUserRef | null;
  reporter: IssueUserRef;
  backlogRank: string;
  version: number;
  sprint: { id: string; name: string } | null;
  epic: { id: string; number: number; name: string } | null;
  bugDetails: BugDetails | null;
  createdAt: string;
  updatedAt: string;
  doneAt: string | null;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
  totalPages: number;
}

export const STATUS_LABELS: Record<IssueStatus, string> = {
  TO_DO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done',
};

export const TYPE_LABELS: Record<IssueType, string> = {
  STORY: 'Story',
  TASK: 'Task',
  BUG: 'Bug',
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  LOWEST: 'Lowest',
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  HIGHEST: 'Highest',
};

export const ALLOWED_TRANSITIONS: Record<IssueStatus, IssueStatus[]> = {
  TO_DO: ['IN_PROGRESS'],
  IN_PROGRESS: ['TO_DO', 'IN_REVIEW'],
  IN_REVIEW: ['IN_PROGRESS', 'DONE'],
  DONE: ['IN_PROGRESS'],
};

export const STORY_POINTS = [1, 2, 3, 5, 8, 13, 21];

export type SprintStatus = 'PLANNED' | 'ACTIVE' | 'CLOSED';

export interface SprintIssueRef {
  key: string;
  title: string;
  status: IssueStatus;
  storyPoints: number | null;
  addedAfterStart: boolean;
}

export interface Sprint {
  id: string;
  projectKey: string;
  name: string;
  goal: string;
  startDate: string;
  endDate: string;
  status: SprintStatus;
  committedPoints: number | null;
  completedPoints: number | null;
  scopeAddedPoints: number;
  issueCount: number;
  unestimatedCount: number;
  issues: SprintIssueRef[];
  startedAt: string | null;
  closedAt: string | null;
}

export interface BoardCard {
  id: string;
  key: string;
  status: IssueStatus;
  title: string;
  type: IssueType;
  priority: Priority;
  storyPoints: number | null;
  assignee: { id: string; fullName: string } | null;
  version: number;
}

export interface BoardColumn {
  status: IssueStatus;
  label: string;
  cards: BoardCard[];
}

export interface Board {
  sprint: Sprint | null;
  columns: BoardColumn[];
}

export interface Comment {
  id: string;
  body: string;
  author: { id: string; fullName: string; email: string };
  createdAt: string;
  editedAt: string | null;
  isEdited: boolean;
}

export interface ActivityEntry {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
  actor: { id: string; fullName: string };
}

export interface IssueLink {
  storyKey: string;
  title: string;
  status: IssueStatus;
  createdAt: string;
}

export interface BurndownPoint {
  day: number;
  date: string;
  remainingPoints: number;
  completedPoints: number;
}

export interface Burndown {
  sprint: {
    id: string;
    name: string;
    status: SprintStatus;
    startDate: string;
    endDate: string;
    committedPoints: number;
  };
  totalDays: number;
  series: BurndownPoint[];
  ideal: { day: number; remainingPoints: number }[];
}

export interface SprintReport {
  sprint: {
    id: string;
    name: string;
    goal: string;
    status: SprintStatus;
    startDate: string;
    endDate: string;
    closedAt: string | null;
  };
  committedPoints: number;
  completedPoints: number;
  completionPercent: number;
  issuesCompleted: number;
  issuesNotCompleted: number;
  issuesAddedAfterStart: number;
  pointsAddedAfterStart: number;
  totalIssues: number;
}

export interface WorkloadRow {
  user: { id: string; fullName: string; email: string };
  openIssues: number;
  openPoints: number;
  byStatus: Record<string, number>;
}

export interface Dashboard {
  filters: { project: string | null; sprint: string | null; member: string | null; type: string | null };
  activeProjects: { key: string; name: string }[];
  issuesByProject: { key: string; name: string; count: number }[];
  issuesByType: Record<string, number>;
  issuesByPriority: Record<string, number>;
  issuesByStatus: Record<string, number>;
  activeSprintProgress: {
    sprintId: string;
    name: string;
    committedPoints: number;
    totalPoints: number;
    completedPoints: number;
    remainingPoints: number;
    issueCount: number;
  }[];
  completedPoints: number;
  remainingPoints: number;
  bugsBySeverity: Record<string, number>;
  bugsByStatus: Record<string, number>;
  sprintHistory: {
    sprintId: string;
    name: string;
    startDate: string;
    endDate: string;
    committedPoints: number;
    completedPoints: number;
    completionPercent: number;
  }[];
  workload: { members: WorkloadRow[]; unassigned: { openIssues: number; openPoints: number } };
  totals: { issues: number; bugs: number; openIssues: number };
}

export interface Epic {
  id: string;
  key: string;
  label: string;
  number: number;
  name: string;
  description: string;
  issueCount: number;
  doneCount: number;
  totalPoints: number;
  donePoints: number;
  completionPercent: number;
  byStatus: Record<IssueStatus, number>;
  createdAt: string;
  updatedAt: string;
}

export interface EpicDetail extends Epic {
  issues: {
    id: string;
    key: string;
    title: string;
    type: IssueType;
    status: IssueStatus;
    priority: Priority;
    storyPoints: number | null;
    assignee: IssueUserRef | null;
    sprint: { id: string; name: string } | null;
  }[];
}
