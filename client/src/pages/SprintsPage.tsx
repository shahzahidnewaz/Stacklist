import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useBacklog, useCreateSprint, useProject, useSprintAction, useSprints } from '../api/hooks';
import { STATUS_LABELS, type Issue, type Sprint } from '../api/types';
import { ProjectTabs } from '../components/ProjectTabs';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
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

export function SprintsPage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const sprints = useSprints(key);
  const backlog = useBacklog(key);
  const createSprint = useCreateSprint(key ?? '');
  const actions = useSprintAction(key ?? '');

  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('2026-11-08');
  const [goal, setGoal] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>('');

  if (project.isLoading) {
    return (
      <main className="p-6">
        <Skeleton className="mb-4 h-9 w-64" />
        <Skeleton className="h-32 w-full" />
      </main>
    );
  }

  if (project.error || !project.data) {
    return (
      <main className="p-6">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No project with the key {key}.</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <RouterLink to="/projects">Back to projects</RouterLink>
        </Button>
      </main>
    );
  }

  const planned = (sprints.data?.items ?? []).filter((s: Sprint) => s.status === 'PLANNED');
  const active = (sprints.data?.items ?? []).find((s: Sprint) => s.status === 'ACTIVE');
  const closed = (sprints.data?.items ?? []).filter((s: Sprint) => s.status === 'CLOSED');
  const target = planned.find((s: Sprint) => s.id === selected) ?? planned[0];

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await createSprint.mutateAsync({ name, startDate, goal: goal || undefined });
      setName('');
      setGoal('');
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'Could not create the sprint.');
    }
  }

  async function run(action: 'add' | 'remove' | 'start' | 'close', args: { sprintId: string; issueKey?: string }) {
    setError(null);
    try {
      if (action === 'add' && args.issueKey) {
        await actions.addIssue.mutateAsync({ sprintId: args.sprintId, issueKey: args.issueKey });
      } else if (action === 'remove' && args.issueKey) {
        await actions.removeIssue.mutateAsync({ sprintId: args.sprintId, issueKey: args.issueKey });
      } else if (action === 'start') {
        await actions.start.mutateAsync(args.sprintId);
      } else {
        await actions.close.mutateAsync(args.sprintId);
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'The action failed.');
    }
  }

  return (
    <main className="p-6">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">Sprint planning</h1>
        <Button asChild variant="outline">
          <RouterLink to={`/projects/${key}/board`}>Open board</RouterLink>
        </Button>
      </div>

      <ProjectTabs projectKey={key ?? ''} />

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card className="mb-6">
        <CardContent>
          <form className="flex flex-col items-start gap-4 md:flex-row" onSubmit={handleCreate}>
            <div className="flex w-full flex-col gap-1.5 md:w-52">
              <Label htmlFor="sprint-name">Name</Label>
              <Input
                id="sprint-name"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="flex w-full flex-col gap-1.5 md:w-44">
              <Label htmlFor="sprint-start">Start date</Label>
              <Input
                id="sprint-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>

            <div className="flex w-full flex-1 flex-col gap-1.5">
              <Label htmlFor="sprint-goal">Goal</Label>
              <Input
                id="sprint-goal"
                maxLength={255}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
              />
            </div>

            <Button type="submit" className="md:mt-6" disabled={createSprint.isPending}>
              Create sprint
            </Button>
          </form>
        </CardContent>
      </Card>

      {active && (
        <Card className="mb-6 border-l-4 border-l-primary">
          <CardHeader>
            <CardTitle>Active: {active.name}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-sm text-muted-foreground">
              {active.startDate} to {active.endDate} · committed {active.committedPoints} points
              {active.scopeAddedPoints > 0 && ` · +${active.scopeAddedPoints} added after start`}
            </p>

            <Table className="backlog">
              <TableHeader>
                <TableRow>
                  <TableHead>Key</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Points</TableHead>
                  <TableHead>Scope</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {active.issues.map((issue) => (
                  <TableRow key={issue.key}>
                    <TableCell>
                      <RouterLink
                        to={`/issues/${issue.key}`}
                        className="text-sm font-semibold text-primary hover:underline"
                      >
                        {issue.key}
                      </RouterLink>
                    </TableCell>
                    <TableCell>{issue.title}</TableCell>
                    <TableCell>{STATUS_LABELS[issue.status]}</TableCell>
                    <TableCell>{issue.storyPoints ?? '—'}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {issue.addedAfterStart ? 'Added after start' : 'At start'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <Button className="mt-4" onClick={() => void run('close', { sprintId: active.id })}>
              Close sprint
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="h-full">
          <CardHeader>
            <CardTitle>Backlog</CardTitle>
          </CardHeader>
          <CardContent>
            {backlog.data?.items.length === 0 && (
              <p className="text-sm text-muted-foreground">The backlog is empty.</p>
            )}
            <ul className="m-0 flex list-none flex-col p-0">
              {backlog.data?.items.map((issue: Issue) => (
                <li
                  key={issue.key}
                  className="flex items-center gap-3 border-b border-border py-2.5 last:border-b-0"
                >
                  <span className="w-20 shrink-0 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    {issue.key}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm">{issue.title}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{issue.storyPoints ?? '—'}</span>
                  {target && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void run('add', { sprintId: target.id, issueKey: issue.key })}
                    >
                      Add
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className="h-full">
          <CardHeader>
            <CardTitle>Planned sprints</CardTitle>
          </CardHeader>
          <CardContent>
            {planned.length === 0 && (
              <p className="text-sm text-muted-foreground">No planned sprints.</p>
            )}

            {planned.length > 0 && (
              <>
                <div className="my-4 flex flex-col gap-1.5">
                  <Label htmlFor="select-sprint">Planning into</Label>
                  <select
                    id="select-sprint"
                    className={SELECT_CLASS}
                    value={target?.id ?? ''}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    {planned.map((s: Sprint) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>

                {target && (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {target.issueCount} issues ·{' '}
                      {target.issues.reduce((total, i) => total + (i.storyPoints ?? 0), 0)} planned points
                      {target.unestimatedCount > 0 && ` · ${target.unestimatedCount} issue not estimated`}
                    </p>

                    <ul className="m-0 mb-4 flex list-none flex-col p-0">
                      {target.issues.map((issue) => (
                        <li
                          key={issue.key}
                          className="flex items-center gap-3 border-b border-border py-2.5 last:border-b-0"
                        >
                          <span className="w-20 shrink-0 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                            {issue.key}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-sm">{issue.title}</span>
                          <span className="shrink-0 text-sm text-muted-foreground">
                            {issue.storyPoints ?? '—'}
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void run('remove', { sprintId: target.id, issueKey: issue.key })}
                          >
                            Remove
                          </Button>
                        </li>
                      ))}
                    </ul>

                    <Button onClick={() => void run('start', { sprintId: target.id })}>
                      Start sprint
                    </Button>
                  </>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {closed.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>History</CardTitle>
          </CardHeader>
          <CardContent>
            <Table className="backlog">
              <TableHeader>
                <TableRow>
                  <TableHead>Sprint</TableHead>
                  <TableHead>Dates</TableHead>
                  <TableHead>Committed</TableHead>
                  <TableHead>Completed</TableHead>
                  <TableHead>Report</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {closed.map((sprint: Sprint) => (
                  <TableRow key={sprint.id}>
                    <TableCell>{sprint.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {sprint.startDate} to {sprint.endDate}
                    </TableCell>
                    <TableCell>{sprint.committedPoints ?? '—'}</TableCell>
                    <TableCell>{sprint.completedPoints ?? '—'}</TableCell>
                    <TableCell>
                      <RouterLink
                        to={`/sprints/${sprint.id}/report`}
                        className="text-sm text-primary hover:underline"
                      >
                        Report
                      </RouterLink>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
