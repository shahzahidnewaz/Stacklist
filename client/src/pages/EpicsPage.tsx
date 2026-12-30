import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useEpic, useEpicActions, useEpics, useProject } from '../api/hooks';
import { epicStyle } from '../components/EpicChip';
import { IssueTypeIcon, StatusLozenge } from '../components/IssueBadges';
import { ProjectTabs } from '../components/ProjectTabs';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';
import { Textarea } from '../components/ui/textarea';

export function EpicsPage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const epics = useEpics(key);
  const actions = useEpicActions(key ?? '');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (project.isLoading) {
    return (
      <main className="p-6">
        <Skeleton className="mb-4 h-9 w-48" />
        <Skeleton className="h-64 w-full" />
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

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await actions.create.mutateAsync({ name, description: description || undefined });
      setName('');
      setDescription('');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not create the epic.',
      );
    }
  }

  return (
    <main className="p-6">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">Epics</h1>
        <RouterLink to={`/projects/${key}/sprints`} className="text-sm text-primary hover:underline">
          Make a sprint from an epic
        </RouterLink>
      </div>

      <ProjectTabs projectKey={key ?? ''} />

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {!project.data.isArchived && (
        <section aria-label="New epic" className="mt-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="mb-2 text-base font-semibold">New epic</h2>
          <form className="flex flex-col gap-3 md:flex-row md:items-start" onSubmit={handleCreate}>
            <div className="flex w-full flex-col gap-1.5 md:w-72">
              <Label htmlFor="epic-name">Name</Label>
              <Input
                id="epic-name"
                required
                maxLength={120}
                placeholder="What will this Epic be? (it becomes Epic 1, 2 …)"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="flex w-full flex-1 flex-col gap-1.5">
              <Label htmlFor="epic-description">Description</Label>
              <Textarea
                id="epic-description"
                maxLength={5000}
                rows={1}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <Button type="submit" className="md:mt-6" disabled={actions.create.isPending}>
              Create epic
            </Button>
          </form>
        </section>
      )}

      {epics.isLoading && <Skeleton className="mt-6 h-48 w-full" />}

      {epics.data && epics.data.length === 0 && (
        <p className="mt-6 rounded-xl bg-card p-6 text-center text-muted-foreground ring-1 ring-foreground/10">
          No epics yet. Make the first one above.
        </p>
      )}

      {epics.data?.map((epic) => (
        <section
          key={epic.key}
          aria-label={`Epic ${epic.number}`}
          className="mt-6 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"
        >
          <div className="epic-head px-4 py-3" style={epicStyle(epic.number)}>
            <h2 className="text-lg font-bold">
              Epic-{epic.number}: {epic.name}{' '}
              <span className="text-sm font-normal text-muted-foreground">
                {epic.issueCount} {epic.issueCount === 1 ? 'task' : 'tasks'} · {epic.doneCount} done
              </span>
            </h2>
            {epic.description && (
              <p className="text-sm text-muted-foreground">{epic.description}</p>
            )}
          </div>

          <EpicTaskList projectKey={key ?? ''} epicNumber={epic.number} />
        </section>
      ))}
    </main>
  );
}

function EpicTaskList({ projectKey, epicNumber }: { projectKey: string; epicNumber: number }) {
  const { data, isLoading } = useEpic(projectKey, String(epicNumber));

  if (isLoading) return <Skeleton className="m-4 h-24" />;

  if (!data || data.issues.length === 0) {
    return (
      <p className="px-4 py-3 text-sm text-muted-foreground">
        No tasks yet. Choose this epic on a task in the Backlog.
      </p>
    );
  }

  return (
    <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
      {data.issues.map((issue) => (
        <li key={issue.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
          <IssueTypeIcon type={issue.type} />
          <span className="text-sm font-semibold text-muted-foreground">{issue.key}</span>
          <RouterLink
            to={`/issues/${issue.key}`}
            className="min-w-0 grow truncate hover:text-primary"
          >
            {issue.title}
          </RouterLink>
          <StatusLozenge status={issue.status} />
          <span className="text-xs text-muted-foreground">
            {issue.assignee?.fullName ?? 'Unassigned'}
          </span>
          <span className="text-xs text-muted-foreground">
            {issue.sprint?.name ?? 'In the backlog'}
          </span>
        </li>
      ))}
    </ul>
  );
}
