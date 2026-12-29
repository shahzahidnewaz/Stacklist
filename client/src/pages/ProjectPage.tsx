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
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useBacklog, useCreateIssue, useProject, useRankIssue } from '../api/hooks';
import { STATUS_LABELS, STORY_POINTS, TYPE_LABELS, type Issue, type IssueType } from '../api/types';
import { useAuth } from '../auth/AuthContext';

interface RankRequest {
  issueKey: string;
  beforeKey?: string;
  afterKey?: string;
}

function BacklogRow({
  issue,
  canRank,
  pending,
  previousKey,
  nextKey,
  onRank,
}: {
  issue: Issue;
  canRank: boolean;
  pending: boolean;
  previousKey: string | null;
  nextKey: string | null;
  onRank: (request: RankRequest) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    isDragging,
  } = useDraggable({ id: issue.key, data: { issue }, disabled: !canRank });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: issue.key,
    data: { issue },
    disabled: !canRank,
  });

  return (
    <tr
      ref={(element) => {
        setNodeRef(element);
        setDropRef(element);
      }}
      className={`${isDragging ? 'dragging' : ''} ${isOver ? 'over' : ''}`.trim() || undefined}
      data-key={issue.key}
    >
      <td><Link to={`/issues/${issue.key}`}>{issue.key}</Link></td>
      <td>{issue.title}</td>
      <td>{TYPE_LABELS[issue.type]}</td>
      <td>{STATUS_LABELS[issue.status]}</td>
      <td>{issue.storyPoints ?? '—'}</td>
      <td>{issue.assignee?.fullName ?? 'Unassigned'}</td>

      {canRank && (
        <td>
          <div className="rank-actions" role="group" aria-label={`Rank ${issue.key}`}>
            <button
              type="button"
              className="drag-handle"
              ref={setActivatorNodeRef}
              {...listeners}
              {...attributes}
            >
              Drag {issue.key}
            </button>
            <button
              type="button"
              className="move-button"
              disabled={pending || !previousKey}
              onClick={() => previousKey && onRank({ issueKey: issue.key, beforeKey: previousKey })}
            >
              <span aria-hidden="true">↑</span>
              <span className="sr-only">
                Move {issue.key} above {previousKey ?? 'the first issue'}
              </span>
            </button>
            <button
              type="button"
              className="move-button"
              disabled={pending || !nextKey}
              onClick={() => nextKey && onRank({ issueKey: issue.key, afterKey: nextKey })}
            >
              <span aria-hidden="true">↓</span>
              <span className="sr-only">
                Move {issue.key} below {nextKey ?? 'the last issue'}
              </span>
            </button>
          </div>
        </td>
      )}
    </tr>
  );
}

export function ProjectPage() {
  const { key } = useParams<{ key: string }>();
  const { user } = useAuth();
  const project = useProject(key);
  const backlog = useBacklog(key);
  const createIssue = useCreateIssue(key ?? '');
  const rankIssue = useRankIssue(key ?? '');

  const [open, setOpen] = useState(false);
  const [type, setType] = useState<IssueType>('STORY');
  const [title, setTitle] = useState('');
  const [storyPoints, setStoryPoints] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [rankError, setRankError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [active, setActive] = useState<Issue | null>(null);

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

  if (project.isLoading) return <main className="project"><p>Loading…</p></main>;
  if (project.error || !project.data) {
    return (
      <main className="project">
        <p className="error">No project with the key {key}.</p>
        <Link to="/projects">Back to projects</Link>
      </main>
    );
  }

  const items = backlog.data?.items ?? [];

  return (
    <main className="project">
      <header>
        <div>
          <Link to="/projects" className="back">Projects</Link>
          <h1>
            <span className="key">{project.data.key}</span> {project.data.name}
          </h1>
          {project.data.description && <p className="description">{project.data.description}</p>}
        </div>
        <div className="header-actions">
          <Link to={`/projects/${key}/members`} className="button-link">Members</Link>
          <Link to={`/projects/${key}/board`} className="button-link">Board</Link>
          <button type="button" onClick={() => setOpen((value) => !value)}>
            {open ? 'Cancel' : 'New issue'}
          </button>
        </div>
      </header>

      {open && (
        <form className="new-issue" onSubmit={handleCreate}>
          <label htmlFor="issue-type">Type</label>
          <select id="issue-type" value={type} onChange={(e) => setType(e.target.value as IssueType)}>
            {Object.entries(TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>

          <label htmlFor="issue-title">Title</label>
          <input
            id="issue-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={200}
          />

          <label htmlFor="issue-points">Story points</label>
          <select id="issue-points" value={storyPoints} onChange={(e) => setStoryPoints(e.target.value)}>
            <option value="">Unestimated</option>
            {STORY_POINTS.map((points) => (
              <option key={points} value={points}>{points}</option>
            ))}
          </select>

          {formError && <p role="alert" className="error">{formError}</p>}

          <button type="submit" disabled={createIssue.isPending}>
            {createIssue.isPending ? 'Creating…' : 'Create issue'}
          </button>
        </form>
      )}

      <section>
        <h2>Backlog <span className="count">{backlog.data?.total ?? 0}</span></h2>

        {backlog.isLoading && <p>Loading backlog…</p>}

        {backlog.data && backlog.data.items.length === 0 && <p>The backlog is empty.</p>}

        {rankError && <p role="alert" className="error">{rankError}</p>}

        {items.length > 0 && (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <table className="backlog">
              <thead>
                <tr>
                  <th scope="col">Key</th>
                  <th scope="col">Title</th>
                  <th scope="col">Type</th>
                  <th scope="col">Status</th>
                  <th scope="col">Points</th>
                  <th scope="col">Assignee</th>
                  {canRank && <th scope="col">Rank</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((issue, index) => (
                  <BacklogRow
                    key={issue.key}
                    issue={issue}
                    canRank={canRank}
                    pending={pending}
                    previousKey={items[index - 1]?.key ?? null}
                    nextKey={items[index + 1]?.key ?? null}
                    onRank={(request) => void handleRank(request)}
                  />
                ))}
              </tbody>
            </table>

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
        )}
      </section>
    </main>
  );
}
