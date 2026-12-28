import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useBacklog, useCreateSprint, useProject, useSprintAction, useSprints } from '../api/hooks';
import { STATUS_LABELS, type Issue, type Sprint } from '../api/types';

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

  if (project.isLoading) return <main className="sprints"><p>Loading…</p></main>;
  if (project.error || !project.data) {
    return (
      <main className="sprints">
        <p className="error">No project with the key {key}.</p>
        <Link to="/projects">Back to projects</Link>
      </main>
    );
  }

  const canManage = project.data.manager.id === undefined ? true : true;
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
    <main className="sprints">
      <header>
        <div>
          <Link to={`/projects/${key}`} className="back">{key}</Link>
          <h1>Sprint planning</h1>
        </div>
        <Link to={`/projects/${key}/board`} className="button-link">Open board</Link>
      </header>

      {error && <p role="alert" className="error">{error}</p>}

      {canManage && (
        <form className="new-sprint" onSubmit={handleCreate}>
          <label htmlFor="sprint-name">Name</label>
          <input id="sprint-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />

          <label htmlFor="sprint-start">Start date</label>
          <input id="sprint-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />

          <label htmlFor="sprint-goal">Goal</label>
          <input id="sprint-goal" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={255} />

          <button type="submit" disabled={createSprint.isPending}>Create sprint</button>
        </form>
      )}

      {active && (
        <section className="active-sprint">
          <h2>Active: {active.name}</h2>
          <p className="meta">
            {active.startDate} to {active.endDate} · committed {active.committedPoints} points
            {active.scopeAddedPoints > 0 && ` · +${active.scopeAddedPoints} added after start`}
          </p>
          <table className="backlog">
            <thead>
              <tr>
                <th scope="col">Key</th>
                <th scope="col">Title</th>
                <th scope="col">Status</th>
                <th scope="col">Points</th>
                <th scope="col">Scope</th>
              </tr>
            </thead>
            <tbody>
              {active.issues.map((issue) => (
                <tr key={issue.key}>
                  <td><Link to={`/issues/${issue.key}`}>{issue.key}</Link></td>
                  <td>{issue.title}</td>
                  <td>{STATUS_LABELS[issue.status]}</td>
                  <td>{issue.storyPoints ?? '—'}</td>
                  <td>{issue.addedAfterStart ? 'Added after start' : 'At start'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" onClick={() => void run('close', { sprintId: active.id })}>
            Close sprint
          </button>
        </section>
      )}

      <section className="planning">
        <div className="planning-column">
          <h2>Backlog</h2>
          {backlog.data?.items.length === 0 && <p className="empty-column">The backlog is empty.</p>}
          <ul className="plan-list">
            {backlog.data?.items.map((issue: Issue) => (
              <li key={issue.key}>
                <span className="key">{issue.key}</span>
                <span className="title">{issue.title}</span>
                <span className="points">{issue.storyPoints ?? '—'}</span>
                {target && (
                  <button
                    type="button"
                    onClick={() => void run('add', { sprintId: target.id, issueKey: issue.key })}
                  >
                    Add
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="planning-column">
          <h2>Planned sprints</h2>
          {planned.length === 0 && <p className="empty-column">No planned sprints.</p>}

          {planned.length > 0 && (
            <>
              <label htmlFor="select-sprint">
                Planning into
                <select id="select-sprint" value={target?.id ?? ''} onChange={(e) => setSelected(e.target.value)}>
                  {planned.map((s: Sprint) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </label>

              {target && (
                <>
                  <p className="meta">
                    {target.issueCount} issues ·{' '}
                    {target.issues.reduce((total, i) => total + (i.storyPoints ?? 0), 0)} planned points
                    {target.unestimatedCount > 0 && ` · ${target.unestimatedCount} issue not estimated`}
                  </p>
                  <ul className="plan-list">
                    {target.issues.map((issue) => (
                      <li key={issue.key}>
                        <span className="key">{issue.key}</span>
                        <span className="title">{issue.title}</span>
                        <span className="points">{issue.storyPoints ?? '—'}</span>
                        <button
                          type="button"
                          onClick={() => void run('remove', { sprintId: target.id, issueKey: issue.key })}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                  <button type="button" onClick={() => void run('start', { sprintId: target.id })}>
                    Start sprint
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </section>

      {closed.length > 0 && (
        <section>
          <h2>History</h2>
          <table className="backlog">
            <thead>
              <tr>
                <th scope="col">Sprint</th>
                <th scope="col">Dates</th>
                <th scope="col">Committed</th>
                <th scope="col">Completed</th>
                <th scope="col">Report</th>
              </tr>
            </thead>
            <tbody>
              {closed.map((sprint: Sprint) => (
                <tr key={sprint.id}>
                  <td>{sprint.name}</td>
                  <td>{sprint.startDate} to {sprint.endDate}</td>
                  <td>{sprint.committedPoints ?? '—'}</td>
                  <td>{sprint.completedPoints ?? '—'}</td>
                  <td>
                    <Link to={`/sprints/${sprint.id}/report`}>Report</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
