import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type {
  ActivityEntry,
  Board,
  Burndown,
  Comment,
  Dashboard,
  Issue,
  IssueLink,
  Page,
  Project,
  Sprint,
  SprintReport,
} from './types';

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

export function useBacklog(projectKey: string | undefined) {
  return useQuery({
    queryKey: ['backlog', projectKey],
    queryFn: () => apiRequest<Page<Issue>>(`/projects/${projectKey}/backlog?size=200`),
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

export function useSearchIssues(query: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value) params.set(name, value);
  }

  return useQuery({
    queryKey: ['issues', query],
    queryFn: () => apiRequest<Page<Issue>>(`/issues?${params.toString()}`),
  });
}

export function useCreateIssue(projectKey: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest<Issue>(`/projects/${projectKey}/issues`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['backlog', projectKey] });
      void queryClient.invalidateQueries({ queryKey: ['issues'] });
    },
  });
}

export class VersionConflictError extends Error {
  constructor(
    readonly current: Issue,
    readonly changedSince: string[],
    readonly attempted: Record<string, unknown>,
  ) {
    super('Someone else changed this issue first.');
    this.name = 'VersionConflictError';
  }
}

export function useUpdateIssue(key: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ version, body }: { version: number; body: Record<string, unknown> }) => {
      try {
        return await apiRequest<Issue>(`/issues/${key}`, {
          method: 'PATCH',
          headers: { 'If-Match': `"${version}"` },
          body: JSON.stringify(body),
        });
      } catch (error) {
        if (
          error instanceof Error &&
          'problem' in error &&
          (error as { problem?: { code?: string; issue?: Issue; changedSince?: string[] } }).problem?.code ===
            'VERSION_CONFLICT'
        ) {
          const problem = (error as { problem: { issue: Issue; changedSince?: string[] } }).problem;
          throw new VersionConflictError(problem.issue, problem.changedSince ?? [], body);
        }
        throw error;
      }
    },
    onSuccess: (issue) => {
      queryClient.setQueryData(['issue', key], issue);
      void queryClient.invalidateQueries({ queryKey: ['backlog'] });
      void queryClient.invalidateQueries({ queryKey: ['issues'] });
    },
  });
}

export function useTransitionIssue(key: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ version, to }: { version: number; to: string }) =>
      apiRequest<Issue>(`/issues/${key}/transitions`, {
        method: 'POST',
        headers: { 'If-Match': `"${version}"` },
        body: JSON.stringify({ to }),
      }),
    onSuccess: (issue) => {
      queryClient.setQueryData(['issue', key], issue);
      void queryClient.invalidateQueries({ queryKey: ['backlog'] });
      void queryClient.invalidateQueries({ queryKey: ['issues'] });
    },
  });
}

export function useRankIssue(projectKey: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: { issueKey: string; beforeKey?: string; afterKey?: string }) =>
      apiRequest<Issue>(`/projects/${projectKey}/backlog/rank`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['backlog', projectKey] });
      void queryClient.invalidateQueries({ queryKey: ['issues'] });
    },
  });
}

export function useSprints(projectKey: string | undefined, status?: string) {
  return useQuery({
    queryKey: ['sprints', projectKey, status],
    queryFn: () =>
      apiRequest<Page<Sprint>>(
        `/projects/${projectKey}/sprints${status ? `?status=${status}` : ''}`,
      ),
    enabled: Boolean(projectKey),
  });
}

export function useBoard(projectKey: string | undefined, filters: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
  }
  const query = params.toString();

  return useQuery({
    queryKey: ['board', projectKey, filters],
    queryFn: () => apiRequest<Board>(`/projects/${projectKey}/board${query ? `?${query}` : ''}`),
    enabled: Boolean(projectKey),

    refetchInterval: 5_000,
  });
}

export function useCreateSprint(projectKey: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: { name: string; startDate: string; goal?: string }) =>
      apiRequest<Sprint>(`/projects/${projectKey}/sprints`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['sprints', projectKey] });
    },
  });
}

export function useSprintAction(projectKey: string) {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['sprints', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['board', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['backlog', projectKey] });
    void queryClient.invalidateQueries({ queryKey: ['issues'] });
  };

  const addIssue = useMutation({
    mutationFn: ({ sprintId, issueKey }: { sprintId: string; issueKey: string }) =>
      apiRequest<Sprint>(`/sprints/${sprintId}/issues`, {
        method: 'POST',
        body: JSON.stringify({ issueKey }),
      }),
    onSuccess: invalidate,
  });

  const removeIssue = useMutation({
    mutationFn: ({ sprintId, issueKey }: { sprintId: string; issueKey: string }) =>
      apiRequest<Sprint>(`/sprints/${sprintId}/issues/${issueKey}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });

  const start = useMutation({
    mutationFn: (sprintId: string) =>
      apiRequest<Sprint>(`/sprints/${sprintId}/start`, { method: 'POST' }),
    onSuccess: invalidate,
  });

  const close = useMutation({
    mutationFn: (sprintId: string) =>
      apiRequest<Sprint>(`/sprints/${sprintId}/close`, { method: 'POST' }),
    onSuccess: invalidate,
  });

  return { addIssue, removeIssue, start, close };
}

export function useComments(issueKey: string | undefined) {
  return useQuery({
    queryKey: ['comments', issueKey],
    queryFn: () => apiRequest<Comment[]>(`/issues/${issueKey}/comments`),
    enabled: Boolean(issueKey),
  });
}

export function useCreateComment(issueKey: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: string) =>
      apiRequest<Comment>(`/issues/${issueKey}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['comments', issueKey] });
      void queryClient.invalidateQueries({ queryKey: ['activity', issueKey] });
    },
  });
}

export function useEditComment(issueKey: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      apiRequest<Comment>(`/comments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ body }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['comments', issueKey] });
      void queryClient.invalidateQueries({ queryKey: ['activity', issueKey] });
    },
  });
}

export function useIssueActivity(issueKey: string | undefined) {
  return useQuery({
    queryKey: ['activity', issueKey],
    queryFn: () => apiRequest<ActivityEntry[]>(`/issues/${issueKey}/activity`),
    enabled: Boolean(issueKey),
  });
}

export function useIssueLinks(issueKey: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['links', issueKey],
    queryFn: () => apiRequest<IssueLink[]>(`/issues/${issueKey}/links`),
    enabled: Boolean(issueKey) && enabled,
  });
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

export function useDashboard(filters: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
  }
  const query = params.toString();

  return useQuery({
    queryKey: ['dashboard', filters],
    queryFn: () => apiRequest<Dashboard>(`/dashboard${query ? `?${query}` : ''}`),
  });
}

export function useUpdateMemberFunction(projectKey: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ userId, memberFunction }: { userId: string; memberFunction: string }) =>
      apiRequest(`/projects/${projectKey}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ function: memberFunction }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['project', projectKey] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });
}
