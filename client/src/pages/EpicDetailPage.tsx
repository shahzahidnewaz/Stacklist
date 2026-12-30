import { Pencil } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useEpic, useEpicActions, useProject } from '../api/hooks';
import { epicStyle } from '../components/EpicChip';
import { IssueTypeIcon, StatusLozenge } from '../components/IssueBadges';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Skeleton } from '../components/ui/skeleton';

export function EpicDetailPage() {
  const { key, number } = useParams<{ key: string; number: string }>();
  const epicNumber = Number(number);
  const project = useProject(key);
  const detail = useEpic(key, Number.isInteger(epicNumber) && epicNumber > 0 ? String(epicNumber) : undefined);
  const actions = useEpicActions(key ?? '');

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (project.isLoading || detail.isLoading) {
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

  if (detail.error || !detail.data) {
    return (
      <main className="p-6">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No epic numbered {number}.</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <RouterLink to={`/projects/${key}/epics`}>Back to epics</RouterLink>
        </Button>
      </main>
    );
  }

  const epic = detail.data;

  async function rename(event: FormEvent) {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setError(null);
    try {
      await actions.update.mutateAsync({ number: epic.number, body: { name: trimmed } });
      setEditing(false);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not rename the epic.',
      );
    }
  }

  return (
    <main className="p-6">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">Epic {epic.number}</h1>
        <RouterLink to={`/projects/${key}/epics`} className="text-sm text-primary hover:underline">
          ← Epics
        </RouterLink>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <section className="mt-4 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <div className="epic-head px-4 py-3" style={epicStyle(epic.number)}>
          <h2 className="flex items-center gap-3 text-lg font-bold">
            <span className="epic-chip" style={epicStyle(epic.number)}>
              Epic {epic.number}
            </span>
            <span className="min-w-0 break-words">{epic.name}</span>
            {!editing && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Rename Epic ${epic.number}`}
                title="Rename"
                onClick={() => {
                  setDraft(epic.name);
                  setEditing(true);
                }}
              >
                <Pencil />
              </Button>
            )}
          </h2>

          {editing && (
            <form className="mt-2 flex gap-2" onSubmit={rename}>
              <Input
                required
                maxLength={120}
                aria-label="Epic name"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="max-w-sm"
              />
              <Button type="submit" size="sm" disabled={actions.update.isPending}>
                Save
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </form>
          )}

          <p className="text-sm text-muted-foreground">
            {epic.issueCount} {epic.issueCount === 1 ? 'task' : 'tasks'} · {epic.doneCount} done
          </p>
          {epic.description && <p className="text-sm text-muted-foreground">{epic.description}</p>}
        </div>

        {epic.issues.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            No tasks yet. Choose this epic on a task in the Backlog.
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
            {epic.issues.map((issue) => (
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
        )}
      </section>
    </main>
  );
}
