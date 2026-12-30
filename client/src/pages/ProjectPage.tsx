import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useBacklog, useCreateIssue, useEpicActions, useEpics, useProject, useRankIssue } from '../api/hooks';
import { STORY_POINTS, TYPE_LABELS, type Issue, type IssueType } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { EpicPanel } from '../components/EpicPanel';
import { EpicSelect } from '../components/EpicSelect';
import { IssueTypeIcon, StatusLozenge } from '../components/IssueBadges';
import { ProjectTabs } from '../components/ProjectTabs';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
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

interface RankRequest {
  issueKey: string;
  beforeKey?: string;
  afterKey?: string;
}

const SELECT_CLASS =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30';

function BacklogRow({
  issue,
  canRank,
  pending,
  previousKey,
  nextKey,
  onRank,
  projectKey,
  epics,
  onAssignEpic,
}: {
  issue: Issue;
  canRank: boolean;
  pending: boolean;
  previousKey: string | null;
  nextKey: string | null;
  onRank: (request: RankRequest) => void;
  projectKey: string;
  epics: { number: number; name: string }[];
  onAssignEpic: (issueKey: string, epicNumber: number | null) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: issue.key,
    data: { issue },
    disabled: !canRank,
  });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: issue.key,
    data: { issue },
    disabled: !canRank,
  });

  return (
    <TableRow
      ref={(element: HTMLTableRowElement | null) => {
        setNodeRef(element);
        setDropRef(element);
      }}
      data-key={issue.key}
      className={`transition-colors ${isDragging ? 'opacity-40' : ''} ${
        isOver ? 'bg-accent' : ''
      }`}
    >
      <TableCell>
        <span className="flex items-center gap-2">
          <IssueTypeIcon type={issue.type} />
          <RouterLink
            to={`/issues/${issue.key}`}
            className="text-sm font-semibold text-primary hover:underline"
          >
            {issue.key}
          </RouterLink>
        </span>
      </TableCell>
      <TableCell className="max-w-md truncate">{issue.title}</TableCell>
      <TableCell>
        <StatusLozenge status={issue.status} />
      </TableCell>
      <TableCell>{issue.storyPoints ?? '—'}</TableCell>
      <TableCell className="text-muted-foreground">{issue.assignee?.fullName ?? 'Unassigned'}</TableCell>
      <TableCell>
        <EpicSelect
          projectKey={projectKey}
          issueKey={issue.key}
          epic={issue.epic ? { number: issue.epic.number, name: issue.epic.name } : null}
          epics={epics}
          onChoose={(epicNumber) => onAssignEpic(issue.key, epicNumber)}
          disabled={pending}
        />
      </TableCell>

      {canRank && (
        <TableCell>
          <div role="group" aria-label={`Rank ${issue.key}`} className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              ref={setActivatorNodeRef}
              {...listeners}
              {...attributes}
              className="cursor-grab text-muted-foreground"
            >
              <GripVertical />
              <span className="sr-only">Drag {issue.key}</span>
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={pending || !previousKey}
              onClick={() => previousKey && onRank({ issueKey: issue.key, beforeKey: previousKey })}
            >
              <ArrowUp />
              <span className="sr-only">
                Move {issue.key} above {previousKey ?? 'the first issue'}
              </span>
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              disabled={pending || !nextKey}
              onClick={() => nextKey && onRank({ issueKey: issue.key, afterKey: nextKey })}
            >
              <ArrowDown />
              <span className="sr-only">
                Move {issue.key} below {nextKey ?? 'the last issue'}
              </span>
            </Button>
          </div>
        </TableCell>
      )}
    </TableRow>
  );
}

export function ProjectPage() {
  const { key } = useParams<{ key: string }>();
  const { user } = useAuth();
  const project = useProject(key);
  const backlog = useBacklog(key);
  const createIssue = useCreateIssue(key ?? '');
  const rankIssue = useRankIssue(key ?? '');
  const epics = useEpics(key);
  const epicActions = useEpicActions(key ?? '');

  const [open, setOpen] = useState(false);
  const [type, setType] = useState<IssueType>('STORY');
  const [title, setTitle] = useState('');
  const [storyPoints, setStoryPoints] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [rankError, setRankError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [active, setActive] = useState<Issue | null>(null);
  const [epicFilter, setEpicFilter] = useState<number | 'none' | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  const canRank = user?.role === 'ADMIN' || user?.role === 'PROJECT_MANAGER';

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setFormError(null);

    const body: Record<string, unknown> = { type, title };
    if (storyPoints) body.storyPoints = Number(storyPoints);

    if (type === 'BUG') {
      body.bugDetails = {
        environment: 'Staging, Chrome 130',
        stepsToReproduce: '1. Reproduce the problem',
        expectedResult: 'The action succeeds',
        actualResult: 'The action fails',
        severity: 'MAJOR',
      };
    }

    try {
      await createIssue.mutateAsync(body);
      setTitle('');
      setStoryPoints('');
      setType('STORY');
      setOpen(false);
    } catch (caught) {
      setFormError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'Failed to create the issue.');
    }
  }

  async function handleRank(request: RankRequest) {
    setRankError(null);
    setPending(true);
    try {
      await rankIssue.mutateAsync(request);
    } catch (caught) {
      setRankError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'The issue could not be ranked.',
      );
    } finally {
      setPending(false);
    }
  }

  async function handleAssignEpic(issueKey: string, epicNumber: number | null) {
    setRankError(null);
    try {
      await epicActions.assign.mutateAsync({ issueKeys: [issueKey], epicNumber });
    } catch (caught) {
      setRankError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not change the epic.',
      );
    }
  }

  function handleDragStart(event: DragStartEvent) {
    setActive((event.active.data.current as { issue: Issue } | undefined)?.issue ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActive(null);

    const moved = event.active.data.current as { issue: Issue } | undefined;
    const target = event.over?.data.current as { issue: Issue } | undefined;
    if (!moved || !target || moved.issue.key === target.issue.key) return;

    const translated = event.active.rect.current.translated;
    const overRect = event.over?.rect;
    const movedCentre = translated ? translated.top + translated.height / 2 : 0;
    const targetCentre = overRect ? overRect.top + overRect.height / 2 : 0;

    void handleRank(
      movedCentre < targetCentre
        ? { issueKey: moved.issue.key, beforeKey: target.issue.key }
        : { issueKey: moved.issue.key, afterKey: target.issue.key },
    );
  }

  if (project.isLoading) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Skeleton className="mb-4 h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (project.error || !project.data) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Alert variant="destructive">
          <AlertDescription>No project with the key {key}.</AlertDescription>
        </Alert>
      </main>
    );
  }

  const allItems = backlog.data?.items ?? [];
  const items =
    epicFilter === null
      ? allItems
      : epicFilter === 'none'
        ? allItems.filter((issue) => !issue.epic)
        : allItems.filter((issue) => issue.epic?.number === epicFilter);

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">
            <span className="mr-2 text-sm text-muted-foreground">{project.data.key}</span>
            {project.data.name}
          </h1>
          {project.data.description && (
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{project.data.description}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button onClick={() => setOpen((value) => !value)}>
            {open ? 'Cancel' : 'New issue'}
          </Button>
        </div>
      </div>

      <ProjectTabs projectKey={key ?? ''} />

      <h2 className="mt-4 mb-3 text-lg font-semibold">
        Backlog{' '}
        <span className="ml-1 font-normal text-muted-foreground">{backlog.data?.total ?? 0}</span>
      </h2>

      {open && (
        <Card className="mb-6">
          <CardContent>
            <form className="flex flex-col gap-4" onSubmit={handleCreate}>
              <div className="flex flex-col gap-4 sm:flex-row">
                <div className="flex flex-col gap-1.5 sm:w-40">
                  <Label htmlFor="issue-type">Type</Label>
                  <select
                    id="issue-type"
                    className={SELECT_CLASS}
                    value={type}
                    onChange={(e) => setType(e.target.value as IssueType)}
                  >
                    {Object.entries(TYPE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-1 flex-col gap-1.5">
                  <Label htmlFor="issue-title">Title</Label>
                  <Input
                    id="issue-title"
                    required
                    maxLength={200}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="flex flex-col gap-1.5 sm:w-40">
                  <Label htmlFor="issue-points">Story points</Label>
                  <select
                    id="issue-points"
                    className={SELECT_CLASS}
                    value={storyPoints}
                    onChange={(e) => setStoryPoints(e.target.value)}
                  >
                    <option value="">Unestimated</option>
                    {STORY_POINTS.map((points) => (
                      <option key={points} value={points}>{points}</option>
                    ))}
                  </select>
                </div>
              </div>

              {formError && (
                <Alert variant="destructive">
                  <AlertDescription>{formError}</AlertDescription>
                </Alert>
              )}

              <div>
                <Button type="submit" disabled={createIssue.isPending}>
                  {createIssue.isPending ? 'Creating…' : 'Create issue'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {backlog.isLoading && <Skeleton className="h-48 w-full" />}

      {backlog.data && backlog.data.items.length === 0 && (
        <p className="text-sm text-muted-foreground">The backlog is empty.</p>
      )}

      <EpicPanel
        projectKey={key ?? ''}
        epics={(epics.data ?? []).map((epic) => ({
          number: epic.number,
          name: epic.name,
          issueCount: epic.issueCount,
          doneCount: epic.doneCount,
          tasks: [],
        }))}
        selected={epicFilter}
        onSelect={setEpicFilter}
        onCreate={async (name) => {
          await epicActions.create.mutateAsync({ name });
        }}
        canCreate={!project.data.isArchived}
      />

      {rankError && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{rankError}</AlertDescription>
        </Alert>
      )}

      {items.length > 0 && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <Card className="overflow-hidden">
            <Table className="backlog">
              <TableHeader>
                <TableRow>
                  <TableHead>Key</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Points</TableHead>
                  <TableHead>Assignee</TableHead>
                  <TableHead>Epic</TableHead>
                  {canRank && <TableHead>Rank</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((issue, index) => (
                  <BacklogRow
                    key={issue.key}
                    issue={issue}
                    canRank={canRank}
                    pending={pending}
                    previousKey={items[index - 1]?.key ?? null}
                    nextKey={items[index + 1]?.key ?? null}
                    onRank={(request) => void handleRank(request)}
                    projectKey={key ?? ''}
                    epics={(epics.data ?? []).map((epic) => ({ number: epic.number, name: epic.name }))}
                    onAssignEpic={(issueKey, epicNumber) => void handleAssignEpic(issueKey, epicNumber)}
                  />
                ))}
              </TableBody>
            </Table>
          </Card>

          <DragOverlay>
            {active && (
              <Card className="card overlay w-72 p-3 shadow-lg" data-key={active.key}>
                <span className="flex items-center gap-2">
                  <IssueTypeIcon type={active.type} />
                  <span className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    {active.key}
                  </span>
                </span>
                <p className="mt-1 text-sm">{active.title}</p>
              </Card>
            )}
          </DragOverlay>
        </DndContext>
      )}
    </main>
  );
}
