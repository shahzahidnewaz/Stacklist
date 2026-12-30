import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type {
  ActivityEntry,
  Attachment,
  BoardConfig,
  Burndown,
  ChatThread,
  ChecklistItem,
  Comment,
  Dashboard,
  Epic,
  EpicDetail,
  Feedback,
  Invitation,
  Issue,
  IssueLink,
  MyWork,
  Notification,
  Organization,
  OrganizationDetail,
  Page,
  Problem,
  Project,
  ProjectInvitation,
  ProjectMember,
  ProjectRole,
  ProjectSummary,
  Sprint,
  SprintCompleteResult,
  SprintDetail,
  SprintReport,
  TeamReport,
  TimeLog,
} from './types';

function queryString(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function useProjects(includeArchived = false) {
  return useQuery({
    queryKey: ['projects', { includeArchived }],
    queryFn: () => apiRequest<Page<Project>>(`/projects?includeArchived=${includeArchived}&size=100`),
  });
}

export function useProject(key: string | undefined) {
  return useQuery({
    queryKey: ['project', key],
    queryFn: () => apiRequest<Project>(`/projects/${key}`),
    enabled: Boolean(key),
  });
}

export function useProjectActions() {
  const queryClient = useQueryClient();

  return {
    create: useMutation({
      mutationFn: (body: Record<string, unknown>) =>
        apiRequest<Project>('/projects', { method: 'POST', body: JSON.stringify(body) }),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ['projects'] });
        void queryClient.invalidateQueries({ queryKey: ['organizations'] });
      },
    }),
    update: useMutation({
      mutationFn: ({ key, body }: { key: string; body: Record<string, unknown> }) =>
        apiRequest<Project>(`/projects/${key}`, { method: 'PATCH', body: JSON.stringify(body) }),
      onSuccess: (_data, variables) => {
        void queryClient.invalidateQueries({ queryKey: ['project', variables.key] });
        void queryClient.invalidateQueries({ queryKey: ['projects'] });
      },
    }),
    remove: useMutation({
      mutationFn: (key: string) => apiRequest<void>(`/projects/${key}`, { method: 'DELETE' }),
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ['projects'] });
        void queryClient.invalidateQueries({ queryKey: ['organizations'] });
      },
    }),
  };
}

export function useProjectMembers(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['members', projectKey],
    queryFn: () => apiRequest<ProjectMember[]>(`/projects/${projectKey}/members`),
    enabled: Boolean(projectKey),
  });
}

export function useMemberActions(projectKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['members', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['project', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['team-report', projectKey] });
  };

  return {
    add: useMutation({
      mutationFn: (body: { userId: string; role: ProjectRole }) =>
        apiRequest(`/projects/${projectKey}/members`, { method: 'POST', body: JSON.stringify(body) }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ userId, role }: { userId: string; role: ProjectRole }) =>
        apiRequest(`/projects/${projectKey}/members/${userId}`, {
          method: 'PATCH',
          body: JSON.stringify({ role }),
        }),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (userId: string) =>
        apiRequest(`/projects/${projectKey}/members/${userId}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
  };
}

export interface IssueFilters {
  q?: string;
  type?: string;
  status?: string;
  priority?: string;
  assignee?: string;
  unassigned?: boolean;
  epic?: number;
  noEpic?: boolean;
  sprint?: string;
  backlog?: boolean;
  overdue?: boolean;
  page?: number;
  size?: number;
}

export function useSearchIssues(filters: IssueFilters) {
  const search = queryString({
    q: filters.q,
    type: filters.type,
    status: filters.status,
    priority: filters.priority,
    assignee: filters.assignee,
    unassigned: filters.unassigned,
    epic: filters.epic,
    noEpic: filters.noEpic,
    sprint: filters.sprint,
    backlog: filters.backlog,
    overdue: filters.overdue,
    page: filters.page ?? 1,
    size: filters.size ?? 200,
  });

  return useQuery({
    queryKey: ['issues', search],
    queryFn: () => apiRequest<Page<Issue>>(`/issues${search}`),
  });
}

export function useBacklog(projectKey: string | undefined, filters: IssueFilters = {}) {
  const search = queryString({
    q: filters.q,
    type: filters.type,
    status: filters.status,
    priority: filters.priority,
    epic: filters.epic,
    noEpic: filters.noEpic,
    page: filters.page ?? 1,
    size: filters.size ?? 200,
  });

  return useQuery({
    queryKey: ['backlog', projectKey, search],
    queryFn: () => apiRequest<Page<Issue>>(`/projects/${projectKey}/backlog${search}`),
    enabled: Boolean(projectKey),
  });
}

export function useIssue(key: string | undefined) {
  return useQuery({
    queryKey: ['issue', key],
    queryFn: () => apiRequest<Issue>(`/issues/${key}`),
    enabled: Boolean(key),
  });
}

export function useIssueActions(issueKey: string, projectKey?: string) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['issue', issueKey] });
    void queryClient.invalidateQueries({ queryKey: ['issues'] });
    void queryClient.invalidateQueries({ queryKey: ['backlog'] });
    void queryClient.invalidateQueries({ queryKey: ['sprints'] });
    void queryClient.invalidateQueries({ queryKey: ['sprint'] });
    void queryClient.invalidateQueries({ queryKey: ['board'] });
    void queryClient.invalidateQueries({ queryKey: ['my-work'] });
    void queryClient.invalidateQueries({ queryKey: ['summary'] });
    void queryClient.invalidateQueries({ queryKey: ['activity', issueKey] });
    if (projectKey) void queryClient.invalidateQueries({ queryKey: ['team-report', projectKey] });
  };

  return {
    create: useMutation({
      mutationFn: ({ project, body }: { project: string; body: Record<string, unknown> }) =>
        apiRequest<Issue>(`/projects/${project}/issues`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ version, body }: { version: number; body: Record<string, unknown> }) =>
        apiRequest<Issue>(`/issues/${issueKey}`, {
          method: 'PATCH',
          headers: { 'If-Match': String(version) },
          body: JSON.stringify(body),
        }),
      onSuccess: invalidate,
    }),
    transition: useMutation({
      mutationFn: ({ version, to, reviewNote }: { version: number; to: string; reviewNote?: string }) =>
        apiRequest<Issue>(`/issues/${issueKey}/transition`, {
          method: 'POST',
          headers: { 'If-Match': String(version) },
          body: JSON.stringify({ to, ...(reviewNote ? { reviewNote } : {}) }),
        }),
      onSuccess: invalidate,
    }),
    startTimer: useMutation({
      mutationFn: ({ version, limitMinutes }: { version: number; limitMinutes?: number }) =>
        apiRequest<Issue>(`/issues/${issueKey}/timer/start`, {
          method: 'POST',
          headers: { 'If-Match': String(version) },
          body: JSON.stringify(limitMinutes ? { limitMinutes } : {}),
        }),
      onSuccess: invalidate,
    }),
    stopTimer: useMutation({
      mutationFn: (version: number) =>
        apiRequest<Issue>(`/issues/${issueKey}/timer/stop`, {
          method: 'POST',
          headers: { 'If-Match': String(version) },
        }),
      onSuccess: () => {
        invalidate();
        void queryClient.invalidateQueries({ queryKey: ['time-logs', issueKey] });
      },
    }),
    moveToSprint: useMutation({
      mutationFn: (sprintId: string | null) =>
        apiRequest<Issue>(`/issues/${issueKey}/sprint`, {
          method: 'POST',
          body: JSON.stringify({ sprintId }),
        }),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: () => apiRequest<void>(`/issues/${issueKey}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
    rank: useMutation({
      mutationFn: ({ project, body }: { project: string; body: Record<string, unknown> }) =>
        apiRequest<Issue>(`/projects/${project}/backlog/rank`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      onSuccess: invalidate,
    }),
  };
}

export function useIssueLinks(issueKey: string | undefined) {
  return useQuery({
    queryKey: ['links', issueKey],
    queryFn: () => apiRequest<IssueLink[]>(`/issues/${issueKey}/links`),
    enabled: Boolean(issueKey),
  });
}

export function useLinkActions(issueKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['links', issueKey] });
    void queryClient.invalidateQueries({ queryKey: ['issue', issueKey] });
  };

  return {
    create: useMutation({
      mutationFn: (body: { toKey: string; kind: string }) =>
        apiRequest(`/issues/${issueKey}/links`, { method: 'POST', body: JSON.stringify(body) }),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (linkId: string) =>
        apiRequest(`/issues/${issueKey}/links/${linkId}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
  };
}

export function useComments(issueKey: string | undefined) {
  return useQuery({
    queryKey: ['comments', issueKey],
    queryFn: () => apiRequest<Comment[]>(`/issues/${issueKey}/comments`),
    enabled: Boolean(issueKey),
  });
}

export function useCommentActions(issueKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['comments', issueKey] });
    void queryClient.invalidateQueries({ queryKey: ['activity', issueKey] });
  };

  return {
    create: useMutation({
      mutationFn: (body: string) =>
        apiRequest(`/issues/${issueKey}/comments`, {
          method: 'POST',
          body: JSON.stringify({ body }),
        }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: string; body: string }) =>
        apiRequest(`/comments/${id}`, { method: 'PATCH', body: JSON.stringify({ body }) }),
      onSuccess: invalidate,
    }),
  };
}

export function useIssueActivity(issueKey: string | undefined) {
  return useQuery({
    queryKey: ['activity', issueKey],
    queryFn: () => apiRequest<ActivityEntry[]>(`/issues/${issueKey}/activity`),
    enabled: Boolean(issueKey),
  });
}

export function useChecklist(issueKey: string | undefined) {
  return useQuery({
    queryKey: ['checklist', issueKey],
    queryFn: () => apiRequest<ChecklistItem[]>(`/issues/${issueKey}/checklist`),
    enabled: Boolean(issueKey),
  });
}

export function useChecklistActions(issueKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['checklist', issueKey] });

  return {
    create: useMutation({
      mutationFn: (text: string) =>
        apiRequest(`/issues/${issueKey}/checklist`, { method: 'POST', body: JSON.stringify({ text }) }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: string; body: { text?: string; done?: boolean } }) =>
        apiRequest(`/issues/${issueKey}/checklist/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (id: string) => apiRequest(`/issues/${issueKey}/checklist/${id}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
  };
}

export function useAttachments(issueKey: string | undefined) {
  return useQuery({
    queryKey: ['attachments', issueKey],
    queryFn: () => apiRequest<Attachment[]>(`/issues/${issueKey}/attachments`),
    enabled: Boolean(issueKey),
  });
}

export function useAttachmentActions(issueKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['attachments', issueKey] });

  return {
    upload: useMutation({
      mutationFn: async (file: File) => {
        const form = new FormData();
        form.append('file', file);
        const token = window.__stacklistToken?.();
        const response = await fetch(`/api/v1/issues/${issueKey}/attachments`, {
          method: 'POST',
          body: form,
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!response.ok) {
          const problem = await response.json().catch(() => null);
          throw new Error(problem?.detail ?? problem?.title ?? 'The upload failed.');
        }
        return response.json();
      },
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        apiRequest(`/issues/${issueKey}/attachments/${id}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
  };
}

export function useTimeLogs(issueKey: string | undefined) {
  return useQuery({
    queryKey: ['time-logs', issueKey],
    queryFn: () => apiRequest<TimeLog[]>(`/issues/${issueKey}/time-logs`),
    enabled: Boolean(issueKey),
  });
}

export function useTimeLogActions(issueKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['time-logs', issueKey] });

  return {
    create: useMutation({
      mutationFn: (body: { minutes: number; spentOn?: string; note?: string }) =>
        apiRequest(`/issues/${issueKey}/time-logs`, { method: 'POST', body: JSON.stringify(body) }),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (logId: string) =>
        apiRequest(`/issues/${issueKey}/time-logs/${logId}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
  };
}

export function useSprints(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['sprints', projectKey],
    queryFn: () => apiRequest<Sprint[]>(`/projects/${projectKey}/sprints`),
    enabled: Boolean(projectKey),
  });
}

export function useSprint(sprintId: string | undefined) {
  return useQuery({
    queryKey: ['sprint', sprintId],
    queryFn: () => apiRequest<SprintDetail>(`/sprints/${sprintId}`),
    enabled: Boolean(sprintId),
  });
}

export function useSprintActions(projectKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['sprints', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['sprint'] });
    void queryClient.invalidateQueries({ queryKey: ['backlog', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['issues'] });
    void queryClient.invalidateQueries({ queryKey: ['summary', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['board', projectKey] });
  };

  return {
    create: useMutation({
      mutationFn: (body: Record<string, unknown>) =>
        apiRequest<Sprint>(`/projects/${projectKey}/sprints`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
        apiRequest<Sprint>(`/sprints/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
      onSuccess: invalidate,
    }),
    start: useMutation({
      mutationFn: (id: string) => apiRequest<Sprint>(`/sprints/${id}/start`, { method: 'POST' }),
      onSuccess: invalidate,
    }),
    complete: useMutation({
      mutationFn: (id: string) =>
        apiRequest<SprintCompleteResult>(`/sprints/${id}/complete`, { method: 'POST' }),
      onSuccess: invalidate,
    }),
  };
}

export function useBurndown(sprintId: string | undefined) {
  return useQuery({
    queryKey: ['burndown', sprintId],
    queryFn: () => apiRequest<Burndown>(`/sprints/${sprintId}/burndown`),
    enabled: Boolean(sprintId),
  });
}

export function useSprintReport(sprintId: string | undefined) {
  return useQuery({
    queryKey: ['sprint-report', sprintId],
    queryFn: () => apiRequest<SprintReport>(`/sprints/${sprintId}/report`),
    enabled: Boolean(sprintId),
  });
}

export function useProjectSummary(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['summary', projectKey],
    queryFn: () => apiRequest<ProjectSummary>(`/projects/${projectKey}/summary`),
    enabled: Boolean(projectKey),
  });
}

export function useMyWork() {
  return useQuery({
    queryKey: ['my-work'],
    queryFn: () => apiRequest<MyWork>('/my-work'),
  });
}

export function useDashboard(filters: { project?: string; sprint?: string; member?: string; type?: string } = {}) {
  const search = queryString(filters);

  return useQuery({
    queryKey: ['dashboard', search],
    queryFn: () => apiRequest<Dashboard>(`/dashboard${search}`),
  });
}

export function useTeamReport(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['team-report', projectKey],
    queryFn: () => apiRequest<TeamReport>(`/projects/${projectKey}/team-report`),
    enabled: Boolean(projectKey),
  });
}

export function useEpics(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['epics', projectKey],
    queryFn: () => apiRequest<Epic[]>(`/projects/${projectKey}/epics`),
    enabled: Boolean(projectKey),
  });
}

export function useEpic(projectKey: string | undefined, number: string | undefined) {
  return useQuery({
    queryKey: ['epic', projectKey, number],
    queryFn: () => apiRequest<EpicDetail>(`/projects/${projectKey}/epics/${number}`),
    enabled: Boolean(projectKey && number),
  });
}

export function useEpicActions(projectKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['epics', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['epic', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['backlog', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['issues'] });
  };

  return {
    create: useMutation({
      mutationFn: (body: { name: string; description?: string }) =>
        apiRequest(`/projects/${projectKey}/epics`, { method: 'POST', body: JSON.stringify(body) }),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: ({ number, body }: { number: number; body: { name?: string; description?: string } }) =>
        apiRequest(`/projects/${projectKey}/epics/${number}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (number: number) =>
        apiRequest(`/projects/${projectKey}/epics/${number}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
    assign: useMutation({
      mutationFn: ({ number, issueKey }: { number: number; issueKey: string }) =>
        apiRequest(`/projects/${projectKey}/epics/${number}/issues`, {
          method: 'POST',
          body: JSON.stringify({ issueKey }),
        }),
      onSuccess: invalidate,
    }),
    unassign: useMutation({
      mutationFn: ({ number, issueKey }: { number: number; issueKey: string }) =>
        apiRequest(`/projects/${projectKey}/epics/${number}/issues/${issueKey}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
    bulkAssign: useMutation({
      mutationFn: (body: { issueKeys: string[]; epicNumber: number | null }) =>
        apiRequest(`/projects/${projectKey}/epic-assign`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      onSuccess: invalidate,
    }),
  };
}

export function useChat(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['chat', projectKey],
    queryFn: () => apiRequest<{ items: ChatThread[] }>(`/projects/${projectKey}/chat`),
    enabled: Boolean(projectKey),
  });
}

export function useChatActions(projectKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['chat', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  return {
    post: useMutation({
      mutationFn: (body: { body: string; mentionIds?: string[]; parentId?: string }) =>
        apiRequest(`/projects/${projectKey}/chat`, { method: 'POST', body: JSON.stringify(body) }),
      onSuccess: invalidate,
    }),
    edit: useMutation({
      mutationFn: ({ id, body }: { id: string; body: string }) =>
        apiRequest(`/projects/${projectKey}/chat/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ body }),
        }),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (id: string) =>
        apiRequest(`/projects/${projectKey}/chat/${id}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
    markRead: useMutation({
      mutationFn: () => apiRequest(`/projects/${projectKey}/chat/read`, { method: 'POST' }),
      onSuccess: invalidate,
    }),
  };
}

export function useNotifications(projectKey?: string) {
  const search = queryString({ project: projectKey });

  return useQuery({
    queryKey: ['notifications', projectKey],
    queryFn: () => apiRequest<{ items: Notification[]; unread: number }>(`/notifications${search}`),
  });
}

export function useNotificationCount() {
  return useQuery({
    queryKey: ['notification-count'],
    queryFn: () => apiRequest<{ unread: number; byProject: Record<string, number> }>('/notifications/count'),
  });
}

export function useNotificationActions() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    void queryClient.invalidateQueries({ queryKey: ['notification-count'] });
  };

  return {
    readAll: useMutation({
      mutationFn: (project?: string) =>
        apiRequest(`/notifications/read-all${queryString({ project })}`, { method: 'POST' }),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: (id: string) => apiRequest(`/notifications/${id}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
  };
}

export function useProblems(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['problems', projectKey],
    queryFn: () => apiRequest<Problem[]>(`/projects/${projectKey}/problems`),
    enabled: Boolean(projectKey),
  });
}

export function useProblemActions(projectKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['problems', projectKey] });

  return {
    create: useMutation({
      mutationFn: (body: { title: string; details?: string; assigneeId?: string; issueKey?: string }) =>
        apiRequest(`/projects/${projectKey}/problems`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      onSuccess: invalidate,
    }),
    resolve: useMutation({
      mutationFn: ({ id, resolution }: { id: string; resolution?: string }) =>
        apiRequest(`/projects/${projectKey}/problems/${id}/resolve`, {
          method: 'POST',
          body: JSON.stringify({ resolution }),
        }),
      onSuccess: invalidate,
    }),
  };
}

export function useFeedback(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['feedback', projectKey],
    queryFn: () => apiRequest<Feedback[]>(`/projects/${projectKey}/feedback`),
    enabled: Boolean(projectKey),
  });
}

export function useFeedbackActions(projectKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['feedback', projectKey] });

  return {
    create: useMutation({
      mutationFn: (body: { kind: string; body: string }) =>
        apiRequest(`/projects/${projectKey}/feedback`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      onSuccess: invalidate,
    }),
  };
}

export function useOrganizations() {
  return useQuery({
    queryKey: ['organizations'],
    queryFn: () => apiRequest<Organization[]>('/organizations'),
  });
}

export function useOrganization(id: string | undefined) {
  return useQuery({
    queryKey: ['organization', id],
    queryFn: () => apiRequest<OrganizationDetail>(`/organizations/${id}`),
    enabled: Boolean(id),
  });
}

export function useOrganizationActions() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['organizations'] });
    void queryClient.invalidateQueries({ queryKey: ['organization'] });
  };

  return {
    create: useMutation({
      mutationFn: (name: string) =>
        apiRequest('/organizations', { method: 'POST', body: JSON.stringify({ name }) }),
      onSuccess: invalidate,
    }),
  };
}

export function useMyInvitations() {
  return useQuery({
    queryKey: ['invitations'],
    queryFn: () => apiRequest<Invitation[]>('/invitations'),
  });
}

export function useProjectInvitations(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['project-invitations', projectKey],
    queryFn: () => apiRequest<ProjectInvitation[]>(`/projects/${projectKey}/invitations`),
    enabled: Boolean(projectKey),
  });
}

export function useInvitationActions(projectKey: string) {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['invitations'] });
    void queryClient.invalidateQueries({ queryKey: ['project-invitations', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['projects'] });
    void queryClient.invalidateQueries({ queryKey: ['organizations'] });
    void queryClient.invalidateQueries({ queryKey: ['members', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  return {
    invite: useMutation({
      mutationFn: (body: { email: string; role: ProjectRole }) =>
        apiRequest(`/projects/${projectKey}/invitations`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      onSuccess: invalidate,
    }),
    respond: useMutation({
      mutationFn: ({ id, accept }: { id: string; accept: boolean }) =>
        apiRequest(`/invitations/${id}/respond`, {
          method: 'POST',
          body: JSON.stringify({ accept }),
        }),
      onSuccess: invalidate,
    }),
    approve: useMutation({
      mutationFn: (id: string) =>
        apiRequest(`/projects/${projectKey}/invitations/${id}/approve`, { method: 'POST' }),
      onSuccess: invalidate,
    }),
    revoke: useMutation({
      mutationFn: (id: string) =>
        apiRequest(`/projects/${projectKey}/invitations/${id}`, { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
  };
}

export function useBoardConfig(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['board-config', projectKey],
    queryFn: () => apiRequest<BoardConfig>(`/projects/${projectKey}/board-config`),
    enabled: Boolean(projectKey),
  });
}

export function useBoardConfigActions(projectKey: string) {
  const queryClient = useQueryClient();

  return {
    save: useMutation({
      mutationFn: (config: Record<string, unknown>) =>
        apiRequest(`/projects/${projectKey}/board-config`, {
          method: 'PUT',
          body: JSON.stringify({ config }),
        }),
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['board-config', projectKey] }),
    }),
  };
}

export function useAvatarActions() {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['me'] });
    void queryClient.invalidateQueries({ queryKey: ['members'] });
  };

  return {
    upload: useMutation({
      mutationFn: async (file: File) => {
        const form = new FormData();
        form.append('file', file);
        const token = window.__stacklistToken?.();
        const response = await fetch('/api/v1/auth/me/avatar', {
          method: 'POST',
          body: form,
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!response.ok) {
          const problem = await response.json().catch(() => null);
          throw new Error(problem?.detail ?? problem?.title ?? 'The upload failed.');
        }
        return response.json();
      },
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: () => apiRequest('/auth/me/avatar', { method: 'DELETE' }),
      onSuccess: invalidate,
    }),
  };
}
