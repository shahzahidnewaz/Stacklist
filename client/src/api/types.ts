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

export interface ProjectMember {
  id: string;
  email: string;
  fullName: string;
  role: string;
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
  createdAt: string;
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
