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
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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

function Card({
  card,
  onMove,
  disabled,
}: {
  card: BoardCard;
  onMove: (card: BoardCard, to: IssueStatus) => void;
  disabled: boolean;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    isDragging,
  } = useDraggable({ id: card.key, data: { card } });

  const destinations = ALLOWED_TRANSITIONS[card.status];

  return (
    <li
      ref={setNodeRef}
      className={`card${isDragging ? ' dragging' : ''}`}
      data-key={card.key}
      aria-label={`${card.key} ${card.title}, ${STATUS_LABELS[card.status]}`}
      {...listeners}
    >
      <div className="card-head">
        <Link to={`/issues/${card.key}`} className="key">{card.key}</Link>
        <span className="points">{card.storyPoints ?? '—'}</span>
      </div>
      <p className="card-title">{card.title}</p>

      <div className="card-foot">
        <span className="tag">{TYPE_LABELS[card.type]}</span>
        <span className="tag">{card.priority}</span>
        <span className="assignee">{card.assignee?.fullName ?? 'Unassigned'}</span>
      </div>

      <button type="button" className="drag-handle" ref={setActivatorNodeRef} {...attributes}>
        Drag {card.key}
      </button>

      <div className="card-move" role="group" aria-label={`Move ${card.key}`}>
        {destinations.map((to) => (
          <button
            key={to}
            type="button"
            className="move-button"
            disabled={disabled}
            onClick={() => onMove(card, to)}
          >
            <span aria-hidden="true">→</span> {STATUS_LABELS[to]}
            <span className="sr-only"> Move {card.key} to {STATUS_LABELS[to]}</span>
          </button>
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
      className={`column${isOver ? ' over' : ''}`}
      aria-label={column.label}
    >
      <h2>
        {column.label} <span className="count">{column.cards.length}</span>
      </h2>
      <ul>
        {column.cards.map((card) => (
          <Card key={card.key} card={card} onMove={onMove} disabled={disabled} />
        ))}
      </ul>
      {column.cards.length === 0 && <p className="empty-column">No cards</p>}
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

  if (board.isLoading) return <main className="board"><p>Loading board…</p></main>;
  if (board.error || !board.data) {
    return (
      <main className="board">
        <p className="error">No project with the key {key}.</p>
        <Link to="/projects">Back to projects</Link>
      </main>
    );
  }

  if (!board.data.sprint) {
    return (
      <main className="board">
        <header>
          <Link to={`/projects/${key}`} className="back">{key}</Link>
          <h1>Board</h1>
        </header>
        <p className="empty">
          No active sprint. <Link to={`/projects/${key}/sprints`}>Plan a sprint</Link> to see the board.
        </p>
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
    <main className="board">
      <header>
        <div>
          <Link to={`/projects/${key}`} className="back">{key}</Link>
          <h1>{sprint.name}</h1>
          <p className="meta">
            {sprint.startDate} to {sprint.endDate} · committed {sprint.committedPoints ?? '—'} points
            {sprint.scopeAddedPoints > 0 && ` · +${sprint.scopeAddedPoints} added after start`}
          </p>
        </div>

        <div className="filters">
          <label htmlFor="filter-assignee">
            Assignee
            <select id="filter-assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Everyone</option>
              <option value="me">Assigned to me</option>
            </select>
          </label>

          <label htmlFor="filter-type">
            Type
            <select id="filter-type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All types</option>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {error && (
        <div role="alert" className="notice">
          {error}
          {reapply && (
            <button type="button" onClick={() => void reapplyMove()}>Re-apply my move</button>
          )}
        </div>
      )}

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="columns">
          {columns.map((column) => (
            <Column key={column.status} column={column} onMove={move} disabled={pending} />
          ))}
        </div>

        <DragOverlay>
          {active && (
            <div className="card overlay" data-key={active.key}>
              <div className="card-head">
                <span className="key">{active.key}</span>
                <span className="points">{active.storyPoints ?? '—'}</span>
              </div>
              <p className="card-title">{active.title}</p>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </main>
  );
}
