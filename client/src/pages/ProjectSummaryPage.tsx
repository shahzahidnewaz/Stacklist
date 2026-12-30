import { ArrowRight } from 'lucide-react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { useDashboard, useProject } from '../api/hooks';
import { STATUS_LABELS, TYPE_LABELS, type IssueStatus } from '../api/types';
import { ProjectTabs } from '../components/ProjectTabs';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Progress } from '../components/ui/progress';
import { Skeleton } from '../components/ui/skeleton';

const STATUS_ORDER: IssueStatus[] = ['TO_DO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];

export function ProjectSummaryPage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const dashboard = useDashboard({ project: key });

  if (project.isLoading) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Skeleton className="mb-4 h-9 w-72" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (project.error || !project.data) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No project with the key {key}.</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <RouterLink to="/projects">Back to projects</RouterLink>
        </Button>
      </main>
    );
  }

  const data = dashboard.data;
  const total = data?.totals.issues ?? 0;

  const tiles = [
    { label: 'Issues', value: total, to: `/projects/${key}` },
    { label: 'Open', value: data?.totals.openIssues ?? 0, to: `/projects/${key}` },
    { label: 'Completed points', value: data?.completedPoints ?? 0, to: `/projects/${key}/board` },
    { label: 'Remaining points', value: data?.remainingPoints ?? 0, to: `/projects/${key}/board` },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-2">
        <h1 className="text-2xl font-semibold">
          <span className="mr-2 text-sm text-muted-foreground">{project.data.key}</span>
          {project.data.name}
        </h1>
        {project.data.description && (
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{project.data.description}</p>
        )}
      </div>

      <ProjectTabs projectKey={key ?? ''} />

      {dashboard.isLoading && <Skeleton className="mt-4 h-32 w-full" />}

      {dashboard.error && (
        <Alert className="mt-4">
          <AlertDescription>
            The summary is available to project managers and administrators.
          </AlertDescription>
        </Alert>
      )}

      {data && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map((tile) => (
              <RouterLink
                key={tile.label}
                to={tile.to}
                className="group rounded-xl bg-card p-5 ring-1 ring-foreground/10 transition-shadow hover:shadow-md"
              >
                <p className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
                  {tile.label}
                  <ArrowRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{tile.value}</p>
              </RouterLink>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
              <h2 className="mb-3 text-base font-semibold">Issues by status</h2>
              {total === 0 ? (
                <p className="text-sm text-muted-foreground">No issues yet.</p>
              ) : (
                <>
                  <div
                    className="mb-3 flex h-3 overflow-hidden rounded-full"
                    role="img"
                    aria-label="Issue status split"
                  >
                    {STATUS_ORDER.map((status) => {
                      const count = data.issuesByStatus[status] ?? 0;
                      if (count === 0) return null;
                      const tone =
                        status === 'DONE'
                          ? 'bg-emerald-500'
                          : status === 'IN_REVIEW'
                            ? 'bg-violet-500'
                            : status === 'IN_PROGRESS'
                              ? 'bg-sky-500'
                              : 'bg-slate-300 dark:bg-slate-600';
                      return (
                        <div
                          key={status}
                          className={tone}
                          style={{ width: `${(count / total) * 100}%` }}
                        />
                      );
                    })}
                  </div>
                  <dl className="flex flex-col gap-1.5">
                    {STATUS_ORDER.map((status) => (
                      <div key={status} className="flex items-center justify-between text-sm">
                        <dt className="text-muted-foreground">{STATUS_LABELS[status]}</dt>
                        <dd className="tabular-nums">{data.issuesByStatus[status] ?? 0}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
            </section>

            <section className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
              <h2 className="mb-3 text-base font-semibold">Issues by type</h2>
              {Object.keys(data.issuesByType).length === 0 ? (
                <p className="text-sm text-muted-foreground">No issues yet.</p>
              ) : (
                <dl className="flex flex-col gap-1.5">
                  {Object.entries(data.issuesByType).map(([type, count]) => (
                    <div key={type} className="flex items-center justify-between text-sm">
                      <dt className="text-muted-foreground">
                        {TYPE_LABELS[type as keyof typeof TYPE_LABELS] ?? type}
                      </dt>
                      <dd className="tabular-nums">{count}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          </div>

          <section className="mt-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
            <h2 className="mb-3 text-base font-semibold">Active sprint progress</h2>
            {data.activeSprintProgress.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No active sprint.{' '}
                <RouterLink to={`/projects/${key}/sprints`} className="text-primary hover:underline">
                  Plan one
                </RouterLink>
                .
              </p>
            ) : (
              <div className="flex flex-col gap-4">
                {data.activeSprintProgress.map((sprint) => {
                  const percent =
                    sprint.totalPoints > 0
                      ? Math.round((sprint.completedPoints / sprint.totalPoints) * 100)
                      : 0;
                  return (
                    <div key={sprint.sprintId}>
                      <div className="mb-1.5 flex justify-between text-sm">
                        <span>{sprint.name}</span>
                        <span className="text-muted-foreground">
                          {sprint.completedPoints}/{sprint.totalPoints} points · {percent}%
                        </span>
                      </div>
                      <Progress value={percent} aria-label={`${sprint.name} progress`} />
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="mt-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
            <h2 className="mb-3 text-base font-semibold">Team workload</h2>
            {data.workload.members.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nobody has open work.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {data.workload.members.map((row) => {
                  const top = Math.max(...data.workload.members.map((m) => m.openPoints), 1);
                  return (
                    <div key={row.user.id}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{row.user.fullName}</span>
                        <span className="text-muted-foreground">
                          {row.openIssues} open · {row.openPoints} points
                        </span>
                      </div>
                      <Progress
                        value={Math.round((row.openPoints / top) * 100)}
                        aria-label={`${row.user.fullName} workload`}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
