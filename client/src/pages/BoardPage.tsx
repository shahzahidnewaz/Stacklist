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
import { useBoard } from '../api/hooks';
import {
  ALLOWED_TRANSITIONS,
  STATUS_LABELS,
  TYPE_LABELS,
  type BoardCard,
  type BoardColumn,
  type IssueStatus,
} from '../api/types';
import { IssueTypeIcon, PriorityIcon } from '../components/IssueBadges';
import { ProjectTabs } from '../components/ProjectTabs';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';

const SELECT_CLASS =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';

function BoardCardItem({
  card,
  onMove,
  disabled,
}: {
  card: BoardCard;
  onMove: (card: BoardCard, to: IssueStatus) => void;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: card.key,
    data: { card },
  });

  const destinations = ALLOWED_TRANSITIONS[card.status];

  return (
    <li
      ref={setNodeRef}
      className={`card list-none rounded-lg border border-border bg-card p-2.5 shadow-xs transition-shadow hover:shadow-md ${
        isDragging ? 'dragging' : ''
      }`}
      data-key={card.key}
      aria-label={`${card.key} ${card.title}, ${STATUS_LABELS[card.status]}`}
      {...listeners}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <IssueTypeIcon type={card.type} />
          <RouterLink
            to={`/issues/${card.key}`}
            className="text-xs font-bold tracking-wide text-muted-foreground uppercase hover:underline"
          >
            {card.key}
          </RouterLink>
        </span>
        <span className="text-xs text-muted-foreground">{card.storyPoints ?? '—'}</span>
      </div>

      <p className="mb-2 text-sm leading-snug">{card.title}</p>

      <div className="flex items-center gap-1.5">
        <PriorityIcon priority={card.priority} />
        <span className="ml-auto text-xs text-muted-foreground">
          {card.assignee?.fullName ?? 'Unassigned'}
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
        <span className="sr-only">Drag {card.key}</span>
      </Button>

      <div role="group" aria-label={`Move ${card.key}`} className="mt-1.5 flex flex-wrap gap-1">
        {destinations.map((to) => (
          <Button key={to} variant="outline" size="xs" disabled={disabled} onClick={() => onMove(card, to)}>
            <span aria-hidden="true">→</span> {STATUS_LABELS[to]}
            <span className="sr-only">Move {card.key} to {STATUS_LABELS[to]}</span>
          </Button>
        ))}
      </div>
    </li>
  );
}

function Column({
  column,
  onMove,
  disabled,
}: {
  column: BoardColumn;
  onMove: (card: BoardCard, to: IssueStatus) => void;
  disabled: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: column.status,
    data: { status: column.status },
  });

  return (
    <section
      ref={setNodeRef}
      aria-label={column.label}
      className={`min-h-56 rounded-lg border p-2 transition-colors ${
        isOver ? 'border-primary bg-accent' : 'border-transparent bg-muted'
      }`}
    >
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
          {column.label}
        </h2>
        <Badge variant="secondary" className="rounded-full">
          {column.cards.length}
        </Badge>
      </div>

      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {column.cards.map((card) => (
          <BoardCardItem key={card.key} card={card} onMove={onMove} disabled={disabled} />
        ))}
      </ul>

      {column.cards.length === 0 && (
        <p className="px-1 py-2 text-sm text-muted-foreground">No cards</p>
      )}
    </section>
  );
}

export function BoardPage() {
  const { key } = useParams<{ key: string }>();
  const [assignee, setAssignee] = useState('');
  const [type, setType] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<BoardCard | null>(null);
  const [reapply, setReapply] = useState<{ key: string; to: IssueStatus; version: number } | null>(null);
  const [pending, setPending] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  const filters: Record<string, string | undefined> = {};
  if (assignee) filters.assignee = assignee;
  if (type) filters.type = type;

  const board = useBoard(key, filters);

  if (board.isLoading) {
    return (
      <main className="p-6">
        <Skeleton className="mb-4 h-9 w-64" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </main>
    );
  }

  if (board.error || !board.data) {
    return (
      <main className="p-6">
        <Alert variant="destructive">
          <AlertDescription>No project with the key {key}.</AlertDescription>
        </Alert>
      </main>
    );
  }

  if (!board.data.sprint) {
    return (
      <main className="p-6">
        <h1 className="mb-3 text-2xl font-semibold">Board</h1>
        <Alert>
          <AlertDescription>No active sprint. Plan a sprint to see the board.</AlertDescription>
        </Alert>
      </main>
    );
  }

  const sprint = board.data.sprint;
  const columns = board.data.columns;

  async function fetchTransition(cardKey: string, to: IssueStatus, version: number) {
    const { apiRequest } = await import('../api/client');
    return apiRequest(`/issues/${cardKey}/transitions`, {
      method: 'POST',
      headers: { 'If-Match': `"${version}"` },
      body: JSON.stringify({ to }),
    });
  }

  async function move(card: BoardCard, to: IssueStatus) {
    if (card.status === to) return;
    setError(null);
    setPending(true);

    try {
      await fetchTransition(card.key, to, card.version);
      setReapply(null);
    } catch (caught) {
      if (caught instanceof ApiError && caught.problem.code === 'VERSION_CONFLICT') {
        const current = caught.problem.issue as { version: number } | undefined;
        setError('Someone else moved this card first.');
        setReapply({ key: card.key, to, version: current?.version ?? card.version + 1 });
      } else {
        setError(
          caught instanceof ApiError
            ? (caught.problem.detail ?? caught.problem.title)
            : 'The card could not be moved.',
        );
      }
    } finally {
      setPending(false);
      void board.refetch();
    }
  }

  async function reapplyMove() {
    if (!reapply) return;
    setError(null);
    setPending(true);
    try {
      await fetchTransition(reapply.key, reapply.to, reapply.version);
      setReapply(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'Re-applying failed.');
    } finally {
      setPending(false);
      void board.refetch();
    }
  }

  function handleDragStart(event: DragStartEvent) {
    setActive((event.active.data.current as { card: BoardCard } | undefined)?.card ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActive(null);
    const card = event.active.data.current as { card: BoardCard } | undefined;
    const to = event.over?.data.current as { status: IssueStatus } | undefined;
    if (card && to) void move(card.card, to.status);
  }

  return (
    <main className="p-6">
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{sprint.name}</h1>
          <p className="text-sm text-muted-foreground">
            {sprint.startDate} to {sprint.endDate} · committed {sprint.committedPoints ?? '—'} points
            {sprint.scopeAddedPoints > 0 && ` · +${sprint.scopeAddedPoints} added after start`}
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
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
      </div>

      <ProjectTabs projectKey={key ?? ''} />

      {error && (
        <Alert className="mb-4">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {error}
            {reapply && (
              <Button size="sm" onClick={() => void reapplyMove()}>
                Re-apply my move
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {columns.map((column) => (
            <Column key={column.status} column={column} onMove={move} disabled={pending} />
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
    </main>
  );
}
