import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useBoard } from '../api/hooks';
import { TYPE_LABELS, type BoardCard, type BoardColumn, type IssueStatus } from '../api/types';

function Card({ card, onDrop }: { card: BoardCard; onDrop: (card: BoardCard, to: IssueStatus) => void }) {
  const [dragging, setDragging] = useState(false);

  return (
    <li
      className={`card${dragging ? ' dragging' : ''}`}
      draggable
      onDragStart={(event) => {
        setDragging(true);
        event.dataTransfer.setData('text/plain', card.key);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={() => setDragging(false)}
      data-key={card.key}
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
      <button type="button" className="sr-only" onClick={() => onDrop(card, 'IN_PROGRESS')}>
        Move {card.key}
      </button>
    </li>
  );
}

export function BoardPage() {
  const { key } = useParams<{ key: string }>();
  const [assignee, setAssignee] = useState('');
  const [type, setType] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [reapply, setReapply] = useState<{ key: string; to: IssueStatus; version: number } | null>(null);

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

  async function move(card: BoardCard, to: IssueStatus) {
    if (card.status === to) return;
    setError(null);

    try {
      await fetchTransition(card, to, card.version);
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
      void board.refetch();
    }
  }

  async function reapplyMove() {
    if (!reapply) return;
    setError(null);
    try {
      await fetchTransition({ key: reapply.key } as BoardCard, reapply.to, reapply.version);
      setReapply(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'Re-applying failed.');
      void board.refetch();
    }
  }

  async function fetchTransition(card: BoardCard, to: IssueStatus, version: number) {
    const { apiRequest } = await import('../api/client');
    return apiRequest(`/issues/${card.key}/transitions`, {
      method: 'POST',
      headers: { 'If-Match': `"${version}"` },
      body: JSON.stringify({ to }),
    });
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

      <div className="columns">
        {board.data.columns.map((column: BoardColumn) => (
          <section
            key={column.status}
            className={`column${over === column.status ? ' over' : ''}`}
            aria-label={column.label}
            onDragOver={(event) => {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setOver(column.status);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(event) => {
              event.preventDefault();
              setOver(null);
              const droppedKey = event.dataTransfer.getData('text/plain');
              const card = board.data?.columns
                .flatMap((c: BoardColumn) => c.cards)
                .find((c: BoardCard) => c.key === droppedKey);
              if (card) void move(card, column.status);
            }}
          >
            <h2>
              {column.label} <span className="count">{column.cards.length}</span>
            </h2>
            <ul>
              {column.cards.map((card: BoardCard) => (
                <Card key={card.key} card={card} onDrop={move} />
              ))}
            </ul>
            {column.cards.length === 0 && <p className="empty-column">No cards</p>}
          </section>
        ))}
      </div>
    </main>
  );
}
