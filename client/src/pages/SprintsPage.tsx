import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useProject, useSprintActions, useSprints } from '../api/hooks';
import type { SprintStatus } from '../api/types';
import { ProjectHeader } from '../components/ProjectHeader';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';

const STATUS_TONE: Record<SprintStatus, string> = {
  PLANNED: 'bg-muted text-muted-foreground',
  ACTIVE: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  COMPLETED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
};

function todayPlus(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export function SprintsPage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const sprints = useSprints(key);
  const actions = useSprintActions(key ?? '');

  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [goal, setGoal] = useState('');
  const [startDate, setStartDate] = useState(todayPlus(0));
  const [endDate, setEndDate] = useState(todayPlus(13));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isPm = project.data?.myRole === 'PM';

  async function create(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await actions.create.mutateAsync({ name: name.trim(), goal: goal.trim(), startDate, endDate });
      setName('');
      setGoal('');
      setOpen(false);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not create the sprint.',
      );
    }
  }

  async function run(label: string, work: () => Promise<unknown>) {
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? `${label}: ${caught.problem.detail ?? caught.problem.title}`
          : `${label} failed.`,
      );
    }
  }

  async function complete(id: string) {
    await run('Completing the sprint', async () => {
      const result = await actions.complete.mutateAsync(id);
      setNotice(
        result.carriedCount > 0
          ? `Sprint completed. ${result.carriedCount} unfinished issue(s) moved to ${result.nextSprint.name}.`
          : `Sprint completed. Nothing was carried over.`,
      );
    });
  }

  const rows = sprints.data ?? [];

  return (
    <ProjectHeader
      projectKey={key}
      title="Sprints"
      actions={
        isPm ? (
          <Button onClick={() => setOpen((value) => !value)}>
            {open ? 'Cancel' : 'New sprint'}
          </Button>
        ) : undefined
      }
    >
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert className="mb-4">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {open && (
        <Card className="mb-6">
          <CardContent>
            <form className="flex flex-col gap-4" onSubmit={create}>
              <div className="flex flex-col gap-4 sm:flex-row">
                <div className="flex flex-1 flex-col gap-1.5">
                  <Label htmlFor="sprint-name">Name</Label>
                  <Input
                    id="sprint-name"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:w-44">
                  <Label htmlFor="sprint-start">Start date</Label>
                  <Input
                    id="sprint-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:w-44">
                  <Label htmlFor="sprint-end">End date</Label>
                  <Input
                    id="sprint-end"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sprint-goal">Goal</Label>
                <Input
                  id="sprint-goal"
                  maxLength={255}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                />
              </div>

              <div>
                <Button type="submit" disabled={actions.create.isPending || !name.trim()}>
                  {actions.create.isPending ? 'Creating…' : 'Create sprint'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {sprints.isLoading && <Skeleton className="h-48 w-full" />}

      {rows.length === 0 && !sprints.isLoading && (
        <p className="text-sm text-muted-foreground">No sprints yet.</p>
      )}

      <div className="flex flex-col gap-3">
        {rows.map((sprint) => {
          const percent = sprint.issueCount
            ? Math.round((sprint.doneCount / sprint.issueCount) * 100)
            : 0;

          return (
            <Card key={sprint.id} className="gap-3">
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <RouterLink
                    to={`/projects/${key}/sprints/${sprint.id}`}
                    className="text-base font-semibold text-foreground no-underline transition-colors hover:text-primary"
                  >
                    {sprint.name}
                  </RouterLink>
                  <Badge className={`border-transparent uppercase ${STATUS_TONE[sprint.status]}`}>
                    {sprint.status}
                  </Badge>
                  <span className="text-sm text-muted-foreground">
                    {sprint.startDate} to {sprint.endDate} · {sprint.dayCount} days
                  </span>
                </div>

                {sprint.goal && <p className="text-sm text-muted-foreground">Goal: {sprint.goal}</p>}

                <div className="flex items-center gap-3">
                  <span aria-hidden className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-emerald-500"
                      style={{ width: `${percent}%` }}
                    />
                  </span>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {sprint.doneCount}/{sprint.issueCount} done · {percent}%
                    {sprint.unestimatedCount > 0 && ` · ${sprint.unestimatedCount} unestimated`}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {isPm && sprint.status === 'PLANNED' && (
                    <Button
                      size="sm"
                      disabled={actions.start.isPending}
                      onClick={() => void run('Starting the sprint', () => actions.start.mutateAsync(sprint.id))}
                    >
                      Start sprint
                    </Button>
                  )}
                  {isPm && sprint.status === 'ACTIVE' && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={actions.complete.isPending}
                      onClick={() => void complete(sprint.id)}
                    >
                      Complete sprint
                    </Button>
                  )}
                  <Button asChild size="sm" variant="ghost">
                    <RouterLink to={`/projects/${key}/sprints/${sprint.id}`}>Open</RouterLink>
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </ProjectHeader>
  );
}
