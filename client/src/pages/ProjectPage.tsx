import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useBacklog, useCreateIssue, useProject } from '../api/hooks';
import { STATUS_LABELS, STORY_POINTS, TYPE_LABELS, type Issue, type IssueType } from '../api/types';

export function ProjectPage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const backlog = useBacklog(key);
  const createIssue = useCreateIssue(key ?? '');

  const [open, setOpen] = useState(false);
  const [type, setType] = useState<IssueType>('STORY');
  const [title, setTitle] = useState('');
  const [storyPoints, setStoryPoints] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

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

  if (project.isLoading) return <main className="project"><p>Loading…</p></main>;
  if (project.error || !project.data) {
    return (
      <main className="project">
        <p className="error">No project with the key {key}.</p>
        <Link to="/projects">Back to projects</Link>
      </main>
    );
  }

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

        {backlog.data && backlog.data.items.length > 0 && (
          <table className="backlog">
            <thead>
              <tr>
                <th scope="col">Key</th>
                <th scope="col">Title</th>
                <th scope="col">Type</th>
                <th scope="col">Status</th>
                <th scope="col">Points</th>
                <th scope="col">Assignee</th>
              </tr>
            </thead>
            <tbody>
              {backlog.data.items.map((issue: Issue) => (
                <tr key={issue.key}>
                  <td><Link to={`/issues/${issue.key}`}>{issue.key}</Link></td>
                  <td>{issue.title}</td>
                  <td>{TYPE_LABELS[issue.type]}</td>
                  <td>{STATUS_LABELS[issue.status]}</td>
                  <td>{issue.storyPoints ?? '—'}</td>
                  <td>{issue.assignee?.fullName ?? 'Unassigned'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
}
