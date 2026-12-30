import { Link as RouterLink, useParams } from 'react-router-dom';
import { useProjectSummary } from '../api/hooks';
import { STATUS_LABELS, type IssueStatus } from '../api/types';
import { PriorityIcon } from '../components/IssueBadges';
import { ProjectHeader } from '../components/ProjectHeader';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Progress } from '../components/ui/progress';
import { Skeleton } from '../components/ui/skeleton';

const STATUS_TONE: Record<string, string> = {
  TODO: 'bg-slate-300 dark:bg-slate-600',
  IN_PROGRESS: 'bg-sky-500',
  IN_REVIEW: 'bg-violet-500',
  DONE: 'bg-emerald-500',
};

export function ProjectSummaryPage() {
  const { key } = useParams<{ key: string }>();
  const summary = useProjectSummary(key);

  return (
    <ProjectHeader projectKey={key} title="Summary">
      {summary.isLoading && <Skeleton className="h-32 w-full" />}

      {summary.error && (
        <p className="text-sm text-destructive">Could not load the summary.</p>
      )}

      {summary.data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {summary.data.stats.map((tile) => (
              <div key={tile.label} className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
                <p className="text-sm font-medium text-muted-foreground">{tile.label}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{tile.value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{tile.hint}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Issues by status</CardTitle>
              </CardHeader>
              <CardContent>
                {summary.data.byStatus.every((row) => row.count === 0) ? (
                  <p className="text-sm text-muted-foreground">No issues yet.</p>
                ) : (
                  <>
                    <div
                      className="mb-3 flex h-3 overflow-hidden rounded-full"
                      role="img"
                      aria-label="Issue status split"
                    >
                      {summary.data.byStatus.map((row) =>
                        row.count === 0 ? null : (
                          <div
                            key={row.label}
                            className={STATUS_TONE[row.label] ?? 'bg-slate-400'}
                            style={{ width: `${row.count * 100}%` }}
                          />
                        ),
                      )}
                    </div>
                    <dl className="flex flex-col gap-1.5">
                      {summary.data.byStatus.map((row) => (
                        <div key={row.label} className="flex items-center justify-between text-sm">
                          <dt className="text-muted-foreground">
                            {STATUS_LABELS[row.label as IssueStatus] ?? row.label}
                          </dt>
                          <dd className="tabular-nums">{row.count}</dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Active sprint</CardTitle>
              </CardHeader>
              <CardContent>
                {summary.data.activeSprint ? (
                  <div>
                    <div className="mb-1.5 flex justify-between text-sm">
                      <span>{summary.data.activeSprint.name}</span>
                      <span className="text-muted-foreground">
                        {summary.data.activeSprint.donePoints}/{summary.data.activeSprint.totalPoints} done ·{' '}
                        {summary.data.activeSprint.percent}%
                      </span>
                    </div>
                    <Progress
                      value={summary.data.activeSprint.percent}
                      aria-label={`${summary.data.activeSprint.name} progress`}
                    />
                    {summary.data.activeSprint.goal && (
                      <p className="mt-3 text-sm text-muted-foreground">
                        Goal: {summary.data.activeSprint.goal}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {summary.data.activeSprint.startDate} → {summary.data.activeSprint.endDate}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No active sprint.{' '}
                    <RouterLink to={`/projects/${key}/sprints`} className="text-primary hover:underline">
                      Plan one
                    </RouterLink>
                    .
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="mt-4">
            <CardHeader>
              <CardTitle>
                Waiting for review{' '}
                <span className="ml-1 font-normal text-muted-foreground">
                  {summary.data.waitingForReview.length}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {summary.data.waitingForReview.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing is waiting for review.</p>
              ) : (
                <ul className="flex list-none flex-col gap-2 p-0">
                  {summary.data.waitingForReview.map((issue) => (
                    <li key={issue.key}>
                      <RouterLink
                        to={`/issues/${issue.key}`}
                        className="flex items-center gap-3 rounded-lg px-3 py-2 no-underline transition-colors hover:bg-muted"
                      >
                        <span className="w-24 shrink-0 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                          {issue.key}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                          {issue.title}
                        </span>
                        <PriorityIcon priority={issue.priority} />
                        <span className="hidden w-32 shrink-0 truncate text-xs text-muted-foreground sm:inline">
                          {issue.assigneeName ?? 'Unassigned'}
                        </span>
                      </RouterLink>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </ProjectHeader>
  );
}
