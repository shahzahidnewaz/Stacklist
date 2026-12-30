import { useState } from 'react';
import { useDashboard, useProjects, useSprints } from '../api/hooks';
import { STATUS_LABELS, TYPE_LABELS, type IssueStatus, type IssueType } from '../api/types';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Label } from '../components/ui/label';
import { Progress } from '../components/ui/progress';
import { Skeleton } from '../components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';

const SELECT_CLASS =
  'h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-sm outline-none transition-colors hover:border-foreground/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';

const TYPE_TONE: Record<string, string> = {
  STORY: 'bg-sky-500',
  TASK: 'bg-violet-500',
  BUG: 'bg-rose-500',
};

const STATUS_TONE: Record<string, string> = {
  TODO: 'bg-slate-300 dark:bg-slate-600',
  IN_PROGRESS: 'bg-sky-500',
  IN_REVIEW: 'bg-violet-500',
  DONE: 'bg-emerald-500',
};

const PRIORITY_TONE: Record<string, string> = {
  CRITICAL: 'bg-rose-500',
  HIGH: 'bg-orange-500',
  MEDIUM: 'bg-amber-500',
  LOW: 'bg-emerald-500',
};

function Bar({
  rows,
  tone,
  labelFor,
}: {
  rows: { label: string; count: number }[];
  tone: Record<string, string>;
  labelFor: (label: string) => string;
}) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);

  if (total === 0) {
    return <p className="text-sm text-muted-foreground">Nothing to show.</p>;
  }

  return (
    <>
      <div className="mb-3 flex h-2 overflow-hidden rounded-full" role="img" aria-label="Split">
        {rows.map((row) =>
          row.count === 0 ? null : (
            <div
              key={row.label}
              className={tone[row.label] ?? 'bg-slate-400'}
              style={{ width: `${(row.count / total) * 100}%` }}
            />
          ),
        )}
      </div>
      <dl className="flex flex-col gap-1.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between text-sm">
            <dt className="flex items-center gap-2 text-muted-foreground">
              <span aria-hidden className={`size-2 rounded-xs ${tone[row.label] ?? 'bg-slate-400'}`} />
              {labelFor(row.label)}
            </dt>
            <dd className="tabular-nums">{row.count}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export function DashboardPage() {
  const [project, setProject] = useState('');
  const [sprint, setSprint] = useState('');
  const [member, setMember] = useState('');
  const [type, setType] = useState('');

  const projects = useProjects(true);
  const sprints = useSprints(project || undefined);
  const dashboard = useDashboard({
    project: project || undefined,
    sprint: sprint || undefined,
    member: member || undefined,
    type: type || undefined,
  });

  const data = dashboard.data;

  return (
    <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">Every figure honours the filters below.</p>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="dash-project">Project</Label>
          <select
            id="dash-project"
            className={SELECT_CLASS}
            value={project}
            onChange={(e) => {
              setProject(e.target.value);
              setSprint('');
            }}
          >
            <option value="">All projects</option>
            {(projects.data?.items ?? []).map((p) => (
              <option key={p.key} value={p.key}>{p.name}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="dash-sprint">Sprint</Label>
          <select
            id="dash-sprint"
            className={SELECT_CLASS}
            value={sprint}
            disabled={!project}
            onChange={(e) => setSprint(e.target.value)}
          >
            <option value="">All sprints</option>
            {(sprints.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="dash-member">Member</Label>
          <select
            id="dash-member"
            className={SELECT_CLASS}
            value={member}
            onChange={(e) => setMember(e.target.value)}
          >
            <option value="">Everyone</option>
            <option value="me">Me</option>
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="dash-type">Type</Label>
          <select
            id="dash-type"
            className={SELECT_CLASS}
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">All types</option>
            {Object.entries(TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      {dashboard.isLoading && <Skeleton className="h-48 w-full" />}

      {dashboard.error && <p className="text-sm text-destructive">Could not load the dashboard.</p>}

      {data && (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[
              { label: 'Issues', value: data.totals.issues },
              { label: 'Open', value: data.totals.openIssues },
              { label: 'Done this week', value: data.totals.completedThisWeek },
              { label: 'New this week', value: data.totals.createdThisWeek },
              { label: 'Unassigned', value: data.totals.unassigned },
            ].map((tile) => (
              <div key={tile.label} className="rounded-lg border border-border bg-card p-4">
                <p className="text-sm font-medium text-muted-foreground">{tile.label}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{tile.value}</p>
              </div>
            ))}
          </div>

          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>By status</CardTitle>
              </CardHeader>
              <CardContent>
                <Bar
                  rows={data.byStatus}
                  tone={STATUS_TONE}
                  labelFor={(label) => STATUS_LABELS[label as IssueStatus] ?? label}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>By type</CardTitle>
              </CardHeader>
              <CardContent>
                <Bar
                  rows={data.byType}
                  tone={TYPE_TONE}
                  labelFor={(label) => TYPE_LABELS[label as IssueType] ?? label}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>By priority</CardTitle>
              </CardHeader>
              <CardContent>
                <Bar
                  rows={data.byPriority}
                  tone={PRIORITY_TONE}
                  labelFor={(label) => label.charAt(0) + label.slice(1).toLowerCase()}
                />
              </CardContent>
            </Card>
          </div>

          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Team overview</CardTitle>
            </CardHeader>
            {data.overview.length === 0 ? (
              <CardContent>
                <p className="text-sm text-muted-foreground">Nobody has any work yet.</p>
              </CardContent>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Person</TableHead>
                    <TableHead className="text-right">To do</TableHead>
                    <TableHead className="text-right">In progress</TableHead>
                    <TableHead className="text-right">In review</TableHead>
                    <TableHead className="text-right">Done</TableHead>
                    <TableHead className="text-right">Done this week</TableHead>
                    <TableHead className="w-48">Completion</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.overview.map((row) => (
                    <TableRow key={row.id || row.name}>
                      <TableCell>{row.name}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.todo}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.inProgress}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.inReview}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.done}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.doneThisWeek}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Progress value={row.donePercent} aria-label={`${row.name} completion`} />
                          <span className="w-10 shrink-0 text-right text-xs tabular-nums">
                            {row.donePercent}%
                          </span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Active sprints</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {data.activeSprints.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No active sprint.</p>
                ) : (
                  data.activeSprints.map((s) => (
                    <div key={s.id}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{s.name}</span>
                        <span className="text-muted-foreground">
                          {s.doneCount}/{s.issueCount} · {s.percent}%
                        </span>
                      </div>
                      <Progress value={s.percent} aria-label={`${s.name} progress`} />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Finished sprints</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {data.sprintHistory.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No finished sprint yet.</p>
                ) : (
                  data.sprintHistory.map((s) => (
                    <div key={s.id}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{s.name}</span>
                        <span className="text-muted-foreground">
                          {s.doneCount}/{s.issueCount} · {s.percent}%
                        </span>
                      </div>
                      <Progress value={s.percent} aria-label={`${s.name} completion`} />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </main>
  );
}
