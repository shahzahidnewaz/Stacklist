import { useMemo } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useSearchIssues } from '../api/hooks';
import type { Issue, IssueStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { IssueTypeIcon, PriorityIcon, StatusLozenge } from '../components/IssueBadges';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Card } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';

const SECTIONS: { label: string; hint: string; statuses: IssueStatus[] }[] = [
  {
    label: 'In progress and in review',
    hint: 'Work you have started.',
    statuses: ['IN_PROGRESS', 'IN_REVIEW'],
  },
  { label: 'To do', hint: 'Not started yet.', statuses: ['TO_DO'] },
  { label: 'Done', hint: 'Finished work.', statuses: ['DONE'] },
];

export function MyWorkPage() {
  const { user } = useAuth();
  const issues = useSearchIssues({ assignee: user?.id, size: '100' });

  const grouped = useMemo(() => {
    const items = issues.data?.items ?? [];
    return SECTIONS.map((section) => ({
      ...section,
      items: items.filter((issue) => section.statuses.includes(issue.status)),
    }));
  }, [issues.data]);

  const total = issues.data?.total ?? 0;

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">My work</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {total} {total === 1 ? 'issue' : 'issues'} assigned to {user?.fullName ?? 'you'}.
        </p>
      </div>

      {issues.isLoading && (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}

      {issues.error && (
        <Alert variant="destructive">
          <AlertDescription>Could not load your work.</AlertDescription>
        </Alert>
      )}

      {issues.data && total === 0 && (
        <p className="text-sm text-muted-foreground">Nothing is assigned to you yet.</p>
      )}

      {issues.data &&
        total > 0 &&
        grouped.map((section) => (
          <section key={section.label} className="mb-6">
            <h2 className="mb-1 text-lg font-semibold">
              {section.label}{' '}
              <span className="ml-1 font-normal text-muted-foreground">{section.items.length}</span>
            </h2>
            <p className="mb-3 text-sm text-muted-foreground">{section.hint}</p>

            {section.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing here.</p>
            ) : (
              <Card className="divide-y divide-border overflow-hidden">
                {section.items.map((issue: Issue) => (
                  <RouterLink
                    key={issue.key}
                    to={`/issues/${issue.key}`}
                    className="flex items-center gap-3 px-4 py-3 no-underline transition-colors hover:bg-muted"
                  >
                    <IssueTypeIcon type={issue.type} />
                    <span className="w-24 shrink-0 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                      {issue.key}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                      {issue.title}
                    </span>
                    <PriorityIcon priority={issue.priority} />
                    <span className="hidden w-36 shrink-0 truncate text-xs text-muted-foreground sm:inline">
                      {issue.sprint?.name ?? 'Backlog'}
                    </span>
                    <span className="w-8 shrink-0 text-right text-xs text-muted-foreground">
                      {issue.storyPoints ?? '—'}
                    </span>
                    <StatusLozenge status={issue.status} />
                  </RouterLink>
                ))}
              </Card>
            )}
          </section>
        ))}
    </main>
  );
}
