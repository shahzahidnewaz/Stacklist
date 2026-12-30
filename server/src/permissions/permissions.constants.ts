export const PERMISSIONS = [
  'PROJECT_BROWSE',
  'PROJECT_EDIT',
  'MEMBER_MANAGE',
  'PERMISSION_MANAGE',
  'ISSUE_CREATE',
  'ISSUE_EDIT',
  'ISSUE_ASSIGN',
  'ISSUE_TRANSITION',
  'ISSUE_VERIFY',
  'ISSUE_REOPEN',
  'ISSUE_RANK',
  'ISSUE_LINK',
  'COMMENT_CREATE',
  'EPIC_MANAGE',
  'SPRINT_MANAGE',
  'REPORT_VIEW',
  'DASHBOARD_VIEW',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, string> = {
  PROJECT_BROWSE: 'Browse project',
  PROJECT_EDIT: 'Edit project details',
  MEMBER_MANAGE: 'Manage members and roles',
  PERMISSION_MANAGE: 'Manage the permission scheme',
  ISSUE_CREATE: 'Create issues',
  ISSUE_EDIT: 'Edit issues',
  ISSUE_ASSIGN: 'Assign issues to anyone',
  ISSUE_TRANSITION: 'Transition issues',
  ISSUE_VERIFY: 'Verify or send back work in review',
  ISSUE_REOPEN: 'Reopen a Done issue',
  ISSUE_RANK: 'Reorder the backlog',
  ISSUE_LINK: 'Link issues',
  COMMENT_CREATE: 'Add comments',
  EPIC_MANAGE: 'Manage epics',
  SPRINT_MANAGE: 'Manage sprints',
  REPORT_VIEW: 'View reports',
  DASHBOARD_VIEW: 'View the dashboard',
};

export const PERMISSION_GROUPS: { label: string; permissions: Permission[] }[] = [
  {
    label: 'Project',
    permissions: ['PROJECT_BROWSE', 'PROJECT_EDIT', 'MEMBER_MANAGE', 'PERMISSION_MANAGE'],
  },
  {
    label: 'Issues',
    permissions: [
      'ISSUE_CREATE',
      'ISSUE_EDIT',
      'ISSUE_ASSIGN',
      'ISSUE_TRANSITION',
      'ISSUE_VERIFY',
      'ISSUE_REOPEN',
      'ISSUE_RANK',
      'ISSUE_LINK',
      'COMMENT_CREATE',
    ],
  },
  {
    label: 'Planning',
    permissions: ['EPIC_MANAGE', 'SPRINT_MANAGE'],
  },
  {
    label: 'Reporting',
    permissions: ['REPORT_VIEW', 'DASHBOARD_VIEW'],
  },
];

export const DEFAULT_ROLE_KEYS = {
  administrator: 'ADMINISTRATOR',
  projectManager: 'PROJECT_MANAGER',
  developer: 'DEVELOPER',
  qa: 'QA',
  user: 'USER',
} as const;

export const DEFAULT_MEMBER_ROLE = DEFAULT_ROLE_KEYS.developer;

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}
