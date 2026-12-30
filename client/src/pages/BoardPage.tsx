import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { GripVertical } from 'lucide-react';
import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useIssueActions, useSearchIssues, useSprints } from '../api/hooks';
import {
  STATUS_LABELS,
  STATUS_ORDER,
  TYPE_LABELS,
  type Issue,
  type IssueStatus,
} from '../api/types';
import { IssueTypeIcon, PriorityIcon } from '../components/IssueBadges';
import { ProjectHeader } from '../components/ProjectHeader';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';

const SELECT_CLASS =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';

function BoardCardItem({
  issue,
  onMove,
  disabled,
}: {
  issue: Issue;
  onMove: (issue: Issue, to: IssueStatus) => void;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: issue.key,
    data: { issue },
  });

  const destinations = STATUS_ORDER.filter((status) => status !== issue.status);

  return (
    <li
      ref={setNodeRef}
      className={`card list-none rounded-lg border border-border bg-card p-2.5 shadow-xs transition-shadow hover:shadow-md ${
        isDragging ? 'dragging' : ''
      }`}
      data-key={issue.key}
      aria-label={`${issue.key} ${issue.title}, ${STATUS_LABELS[issue.status]}`}
      {...listeners}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <IssueTypeIcon type={issue.type} />
          <RouterLink
            to={`/issues/${issue.key}`}
            className="text-xs font-bold tracking-wide text-muted-foreground uppercase hover:underline"
          >
            {issue.key}
          </RouterLink>
        </span>
        <span className="text-xs text-muted-foreground">{issue.storyPoints ?? '—'}</span>
      </div>

      <p className="mb-2 text-sm leading-snug">{issue.title}</p>

      <div className="flex items-center gap-1.5">
        <PriorityIcon priority={issue.priority} />
        <span className="ml-auto text-xs text-muted-foreground">
          {issue.assignee?.fullName ?? 'Unassigned'}
        </span>
      </div>

      <Button
        variant="ghost"
        size="icon-sm"
        ref={setActivatorNodeRef}
        {...attributes}
        className="mt-1.5 cursor-grab text-muted-foreground"
      >
        <GripVertical />
        <span className="sr-only">Drag {issue.key}</span>
      </Button>

      <div role="group" aria-label={`Move ${issue.key}`} className="mt-1.5 flex flex-wrap gap-1">
        {destinations.map((to) => (
          <Button key={to} variant="outline" size="xs" disabled={disabled} onClick={() => onMove(issue, to)}>
            <span aria-hidden="true">→</span> {STATUS_LABELS[to]}
            <span className="sr-only">Move {issue.key} to {STATUS_LABELS[to]}</span>
          </Button>
        ))}
      </div>
    </li>
  );
}

function Column({
  status,
  issues,
  onMove,
  disabled,
}: {
  status: IssueStatus;
  issues: Issue[];
  onMove: (issue: Issue, to: IssueStatus) => void;
  disabled: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: status,
    data: { status },
  });

  return (
    <section
      ref={setNodeRef}
      aria-label={STATUS_LABELS[status]}
      className={`min-h-56 rounded-lg border p-2 transition-colors ${
        isOver ? 'border-primary bg-accent' : 'border-transparent bg-muted'
      }`}
    >
      <div className="mb-2 flex items-center justify-between px-1">
        <h3 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
          {STATUS_LABELS[status]}
        </h3>
        <Badge variant="secondary" className="rounded-full">
          {issues.length}
        </Badge>
      </div>

      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {issues.map((issue) => (
          <BoardCardItem key={issue.key} issue={issue} onMove={onMove} disabled={disabled} />
        ))}
      </ul>

      {issues.length === 0 && <p className="px-1 py-2 text-sm text-muted-foreground">No cards</p>}
    </section>
  );
}

export function BoardPage() {
  const { key } = useParams<{ key: string }>();
  const sprints = useSprints(key);
  const [movingKey, setMovingKey] = useState<string>('');
  const issues = useIssueActions(movingKey);

  const [assignee, setAssignee] = useState('');
  const [type, setType] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<Issue | null>(null);
  const [pending, setPending] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  const activeSprint = (sprints.data ?? []).find((sprint) => sprint.status === 'ACTIVE');

  const cards = useSearchIssues({
    sprint: activeSprint?.id,
    assignee: assignee || undefined,
    type: type || undefined,
    size: 200,
  });

  const all = cards.data?.items ?? [];

  async function move(issue: Issue, to: IssueStatus) {
    if (issue.status === to) return;
    setError(null);
    setPending(true);
    setMovingKey(issue.key);
    try {
      await issues.transition.mutateAsync({ version: issue.version, to });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'The card could not be moved.',
      );
    } finally {
      setPending(false);
      setMovingKey('');
    }
  }

  function handleDragStart(event: DragStartEvent) {
    setActive((event.active.data.current as { issue: Issue } | undefined)?.issue ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActive(null);
    const dragged = event.active.data.current as { issue: Issue } | undefined;
    const to = event.over?.data.current as { status: IssueStatus } | undefined;
    if (dragged && to) void move(dragged.issue, to.status);
  }

  return (
    <ProjectHeader projectKey={key} title="Board">
      {!activeSprint && !sprints.isLoading && (
        <Alert>
          <AlertDescription>
            No active sprint.{' '}
            <RouterLink to={`/projects/${key}/sprints`} className="text-primary hover:underline">
              Plan one
            </RouterLink>
            .
          </AlertDescription>
        </Alert>
      )}

      {activeSprint && (
        <>
          <p className="mb-4 text-sm text-muted-foreground">
            {activeSprint.name} · {activeSprint.startDate} to {activeSprint.endDate} ·{' '}
            {activeSprint.doneCount}/{activeSprint.issueCount} done
            {activeSprint.goal && ` · ${activeSprint.goal}`}
          </p>

          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <div className="flex flex-col gap-1.5 sm:w-40">
              <Label htmlFor="filter-assignee">Assignee</Label>
              <select
                id="filter-assignee"
                className={SELECT_CLASS}
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
              >
                <option value="">Everyone</option>
                <option value="me">Assigned to me</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5 sm:w-40">
              <Label htmlFor="filter-type">Type</Label>
              <select
                id="filter-type"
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
        </>
      )}

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {cards.isLoading && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      )}

      {activeSprint && !cards.isLoading && (
        <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STATUS_ORDER.map((status) => (
              <Column
                key={status}
                status={status}
                issues={all.filter((issue) => issue.status === status)}
                onMove={(issue, to) => void move(issue, to)}
                disabled={pending}
              />
            ))}
          </div>

          <DragOverlay>
            {active && (
              <Card className="card overlay w-64 p-2.5 shadow-lg" data-key={active.key}>
                <span className="flex items-center gap-1.5">
                  <IssueTypeIcon type={active.type} />
                  <span className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    {active.key}
                  </span>
                </span>
                <p className="mt-1 text-sm leading-snug">{active.title}</p>
              </Card>
            )}
          </DragOverlay>
        </DndContext>
      )}
    </ProjectHeader>
  );
}
