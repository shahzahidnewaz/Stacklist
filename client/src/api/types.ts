export type IssueType = 'STORY' | 'TASK' | 'BUG';
export type IssueStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
export type Priority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type Severity = Priority;
export type SystemRole = 'ADMIN' | 'PM' | 'MEMBER';
export type ProjectRole = 'PM' | 'MEMBER';
export type SprintStatus = 'PLANNED' | 'ACTIVE' | 'COMPLETED';
export type LinkKind = 'BLOCKS' | 'RELATES' | 'DUPLICATES';
export type RemovalReason = 'SPRINT_COMPLETED' | 'MOVED_TO_OTHER_SPRINT' | 'MANUAL';
export type ProblemStatus = 'OPEN' | 'RESOLVED';
export type FeedbackKind = 'IDEA' | 'PROBLEM' | 'THANKS';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: SystemRole;
  isActive: boolean;
  mustResetPw: boolean;
  hasAvatar: boolean;
}

export interface ProjectMember {
  id: string;
  email: string;
  fullName: string;
  role: SystemRole;
  projectRole: ProjectRole;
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
  timezone: string;
  isArchived: boolean;
  nextIssueNumber: number;
  organization: { id: string; name: string };
  manager: ProjectMember;
  members: ProjectMember[];
  myRole: ProjectRole | null;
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
  projectName: string;
  number: number;
  type: IssueType;
  title: string;
  description: string;
  status: IssueStatus;
  priority: Priority;
  storyPoints: number | null;
  estimateMinutes: number | null;
  dueDate: string | null;
  labels: string[];
  assignee: IssueUserRef | null;
  reporter: IssueUserRef;
  version: number;
  sprint: { id: string; name: string } | null;
  epic: { number: number; name: string } | null;
  parentKey: string | null;
  bugDetails: BugDetails | null;
  reviewNote: string | null;
  reopenedAt: string | null;
  sideColumn: string | null;
  timerStartedAt: string | null;
  timerLimitMinutes: number | null;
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
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done',
};

export const STATUS_ORDER: IssueStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];

export const TYPE_LABELS: Record<IssueType, string> = {
  STORY: 'Story',
  TASK: 'Task',
  BUG: 'Bug',
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};

export const PRIORITY_ORDER: Priority[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

export const LINK_LABELS: Record<LinkKind, string> = {
  BLOCKS: 'blocks',
  RELATES: 'relates to',
  DUPLICATES: 'duplicates',
};

export const STORY_POINTS = [1, 2, 3, 5, 8, 13];

export interface SprintMembership {
  addedAt: string;
  addedAfterStart: boolean;
  removedAt: string | null;
  removalReason: RemovalReason | null;
  pointsAtStart: number | null;
}

export interface Sprint {
  id: string;
  name: string;
  status: SprintStatus;
  goal: string;
  retroWell: string;
  retroImprove: string;
  startDate: string;
  endDate: string;
  dayCount: number;
  epicId: string | null;
  issueCount: number;
  doneCount: number;
  totalPoints: number;
  donePoints: number;
  unestimatedCount: number;
  epic?: { number: number; name: string } | null;
}

export interface SprintDetail extends Sprint {
  issues: { membership: SprintMembership; issue: Issue }[];
}

export interface SprintCompleteResult extends Sprint {
  carriedCount: number;
  nextSprint: { id: string; name: string; started: boolean };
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
  id: string;
  kind: LinkKind;
  direction: 'outbound' | 'inbound';
  key: string;
  title: string;
  status: IssueStatus;
  deleted: boolean;
  createdAt: string;
}

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
  position: number;
  createdAt: string;
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
  uploader: { id: string; fullName: string };
}

export interface TimeLog {
  id: string;
  minutes: number;
  spentOn: string;
  note: string;
  createdAt: string;
  user: { id: string; fullName: string };
}

export interface ChatMessage {
  id: string;
  body: string;
  author: { id: string; name: string };
  mentionIds: string[];
  createdAt: string;
  edited: boolean;
}

export interface ChatThread extends ChatMessage {
  replies: ChatMessage[];
}

export interface Notification {
  id: string;
  type: string;
  message: string;
  actorName: string | null;
  issueKey: string | null;
  link: string | null;
  projectKey: string | null;
  read: boolean;
  createdAt: string;
}

export interface Problem {
  id: string;
  title: string;
  details: string;
  status: ProblemStatus;
  resolution: string;
  createdAt: string;
  resolvedAt: string | null;
  reporter: { id: string; fullName: string; email: string };
  assignee: { id: string; fullName: string; email: string };
  issueKey: string | null;
}

export interface Feedback {
  id: string;
  kind: FeedbackKind;
  body: string;
  createdAt: string;
  author: { id: string; fullName: string };
}

export interface Organization {
  id: string;
  name: string;
  memberCount: number;
  createdAt: string;
  projects: {
    id: string;
    key: string;
    name: string;
    description: string;
    isArchived: boolean;
    myRole: ProjectRole;
    isManager: boolean;
  }[];
}

export interface OrganizationDetail {
  id: string;
  name: string;
  createdAt: string;
  people: {
    id: string;
    email: string;
    fullName: string;
    systemRole: SystemRole;
    orgRole: 'OWNER' | 'MEMBER';
    joinedAt: string;
  }[];
  projects: Organization['projects'];
  invitations: {
    id: string;
    projectKey: string;
    projectName: string;
    role: ProjectRole;
    needsApproval: boolean;
    createdAt: string;
    person: { id: string; email: string; fullName: string };
  }[];
}

export interface Invitation {
  id: string;
  projectKey: string;
  projectName: string;
  organizationId: string;
  organizationName: string;
  invitedBy: string;
  role: ProjectRole;
  needsApproval: boolean;
  createdAt: string;
}

export interface ProjectInvitation {
  id: string;
  role: ProjectRole;
  needsApproval: boolean;
  createdAt: string;
  invitedBy: string;
  person: { id: string; email: string; fullName: string };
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
    completedAt: string | null;
    retroWell: string;
    retroImprove: string;
  };
  issueCount: number;
  doneCount: number;
  totalPoints: number;
  donePoints: number;
  unestimatedCount: number;
  completionPercent: number;
  issuesAddedAfterStart: number;
  carriedOut: number;
}

export interface StatTile {
  label: string;
  value: number;
  hint: string;
}

export interface ProjectSummary {
  stats: StatTile[];
  byStatus: { label: IssueStatus; count: number }[];
  activeSprint: {
    id: string;
    name: string;
    goal: string;
    startDate: string;
    endDate: string;
    totalPoints: number;
    donePoints: number;
    percent: number;
    issueCount: number;
  } | null;
  waitingForReview: {
    key: string;
    title: string;
    status: IssueStatus;
    priority: Priority;
    storyPoints: number | null;
    reviewNote: string | null;
    updatedAt: string;
    assigneeName: string | null;
  }[];
}

export interface MyWork {
  stats: StatTile[];
  overdue: WorkItem[];
  active: WorkItem[];
  todo: WorkItem[];
}

export interface WorkItem {
  key: string;
  title: string;
  type: IssueType;
  status: IssueStatus;
  priority: Priority;
  storyPoints: number | null;
  dueDate: string | null;
  projectKey: string;
  projectName: string;
  sprint: { id: string; name: string } | null;
  epic: { number: number; name: string } | null;
}

export interface OverviewRow {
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

export interface Dashboard {
  filters: { project: string | null; sprint: string | null; member: string | null; type: string | null };
  projects: { key: string; name: string; isArchived: boolean }[];
  totals: {
    issues: number;
    openIssues: number;
    completedThisWeek: number;
    createdThisWeek: number;
    unassigned: number;
  };
  byType: { label: IssueType; count: number }[];
  byStatus: { label: IssueStatus; count: number }[];
  byPriority: { label: Priority; count: number }[];
  activeSprints: { id: string; name: string; issueCount: number; doneCount: number; percent: number }[];
  sprintHistory: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    issueCount: number;
    doneCount: number;
    percent: number;
  }[];
  overview: OverviewRow[];
}

export interface TeamReport {
  rows: OverviewRow[];
  totals: { issues: number; open: number; unestimated: number };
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

export interface BoardConfig {
  config: {
    swimlane?: 'none' | 'assignee' | 'epic' | 'priority';
    filters?: { assignee?: string; unassigned?: boolean; type?: IssueType[] };
    sidePanels?: { id: string; title: string }[];
  };
  myRole: ProjectRole | null;
  isArchived: boolean;
}
