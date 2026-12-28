import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import type { Issue, Page, Project } from './types';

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
          throw new VersionConflictError(problem.issue, problem.changedSince ?? []);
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
