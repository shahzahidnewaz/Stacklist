import { useState, type ReactNode } from 'react';
import { useDashboard } from '../api/hooks';
import { STATUS_LABELS, TYPE_LABELS, type IssueStatus } from '../api/types';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Card, CardContent } from '../components/ui/card';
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
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';

const WIDGET_CLASS = 'widget rounded-xl bg-card text-sm text-card-foreground ring-1 ring-foreground/10';

function Widget({
  title,
  children,
  className = '',
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${WIDGET_CLASS} ${className}`}>
      <div className="px-4 pt-4">
        <h2 className="font-heading text-base leading-snug font-medium">{title}</h2>
      </div>
      <div className="px-4 pt-4 pb-4">{children}</div>
    </section>
  );
}

function Tally({ title, data }: { title: string; data: Record<string, number> }) {
  const entries = Object.entries(data);

  return (
    <Widget title={title} className="h-full">
      {entries.length === 0 && <p className="text-sm text-muted-foreground">No data</p>}
      <ul className="m-0 flex list-none flex-col p-0">
        {entries.map(([key, count]) => (
          <li
            key={key}
            className="flex items-center justify-between border-b border-border py-2 text-sm last:border-b-0"
          >
            <span>
              {STATUS_LABELS[key as IssueStatus] ?? TYPE_LABELS[key as keyof typeof TYPE_LABELS] ?? key}
            </span>
            <span className="text-muted-foreground">{count}</span>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

export function DashboardPage() {
  const [project, setProject] = useState('');
  const [type, setType] = useState('');
  const [member, setMember] = useState('');

  const filters: Record<string, string | undefined> = {};
  if (project) filters.project = project;
  if (type) filters.type = type;
  if (member) filters.member = member;

  const { data, isLoading, error } = useDashboard(filters);

  if (isLoading) {
    return (
      <main className="p-6">
        <Skeleton className="mb-4 h-9 w-48" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="p-6">
        <Alert>
          <AlertDescription>
            The dashboard is available to project managers and administrators.
          </AlertDescription>
        </Alert>
      </main>
    );
  }

  const maxHistory = Math.max(...data.sprintHistory.map((s) => s.committedPoints), 1);

  const stats = [
    { label: 'Issues', value: data.totals.issues },
    { label: 'Open', value: data.totals.openIssues },
    { label: 'Completed points', value: data.completedPoints },
    { label: 'Remaining points', value: data.remainingPoints },
  ];

  return (
    <main className="p-6">
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex flex-col gap-1.5 sm:w-40">
            <Label htmlFor="dash-project">Project</Label>
            <select
              id="dash-project"
              className={SELECT_CLASS}
              value={project}
              onChange={(e) => setProject(e.target.value)}
            >
              <option value="">All projects</option>
              {data.activeProjects.map((p) => (
                <option key={p.key} value={p.key}>{p.key}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5 sm:w-40">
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

          <div className="flex flex-col gap-1.5 sm:w-40">
            <Label htmlFor="dash-member">Member</Label>
            <select
              id="dash-member"
              className={SELECT_CLASS}
              value={member}
              onChange={(e) => setMember(e.target.value)}
            >
              <option value="">Everyone</option>
              <option value="me">Assigned to me</option>
            </select>
          </div>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardContent>
              <p className="text-3xl font-semibold tabular-nums">{stat.value}</p>
              <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                {stat.label}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Tally title="Issues by project" data={Object.fromEntries(data.issuesByProject.map((p) => [p.key, p.count]))} />
        <Tally title="Issues by type" data={data.issuesByType} />
        <Tally title="Issues by priority" data={data.issuesByPriority} />
        <Tally title="Issues by status" data={data.issuesByStatus} />
        <Tally title="Bugs by severity" data={data.bugsBySeverity} />
        <Tally title="Bugs by status" data={data.bugsByStatus} />
      </div>

      <Widget title="Active sprint progress" className="mb-4">
        <div className="flex flex-col gap-4">
          {data.activeSprintProgress.length === 0 && (
            <p className="text-sm text-muted-foreground">No active sprints</p>
          )}
          {data.activeSprintProgress.map((sprint) => {
            const percent =
              sprint.totalPoints > 0 ? Math.round((sprint.completedPoints / sprint.totalPoints) * 100) : 0;
            return (
              <div key={sprint.sprintId}>
                <div className="mb-1.5 flex justify-between text-sm">
                  <span>{sprint.name}</span>
                  <span className="text-muted-foreground">
                    {sprint.completedPoints}/{sprint.totalPoints}
                  </span>
                </div>
                <Progress value={percent} aria-label={`${sprint.name} progress`} />
              </div>
            );
          })}
        </div>
      </Widget>

      <Widget title="Sprint completion history" className="mb-4">
        <div className="flex flex-col gap-4">
          {data.sprintHistory.length === 0 && (
            <p className="text-sm text-muted-foreground">No closed sprints</p>
          )}
          {data.sprintHistory.map((sprint) => (
            <div key={sprint.sprintId}>
              <div className="mb-1.5 flex justify-between text-sm">
                <span>{sprint.name}</span>
                <span className="text-muted-foreground">{sprint.completionPercent}%</span>
              </div>
              <Progress
                value={Math.round((sprint.committedPoints / maxHistory) * 100)}
                aria-label={`${sprint.name} committed points`}
              />
            </div>
          ))}
        </div>
      </Widget>

      <Widget title="Workload per member">
        <Table className="backlog">
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead>Open issues</TableHead>
              <TableHead>Open points</TableHead>
              <TableHead>By status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.workload.members.map((row) => (
              <TableRow key={row.user.id}>
                <TableCell>{row.user.fullName}</TableCell>
                <TableCell>{row.openIssues}</TableCell>
                <TableCell>{row.openPoints}</TableCell>
                <TableCell className="text-muted-foreground">
                  {Object.entries(row.byStatus)
                    .map(([status, count]) => `${STATUS_LABELS[status as IssueStatus] ?? status}: ${count}`)
                    .join(', ') || '—'}
                </TableCell>
              </TableRow>
            ))}
            {data.workload.unassigned.openIssues > 0 && (
              <TableRow>
                <TableCell>Unassigned</TableCell>
                <TableCell>{data.workload.unassigned.openIssues}</TableCell>
                <TableCell>{data.workload.unassigned.openPoints}</TableCell>
                <TableCell className="text-muted-foreground">—</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Widget>
    </main>
  );
}
