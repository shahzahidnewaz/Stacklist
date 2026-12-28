import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useIssue, useTransitionIssue, useUpdateIssue, VersionConflictError } from '../api/hooks';
import {
  ALLOWED_TRANSITIONS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  type Priority,
} from '../api/types';

export function IssuePage() {
  const { key } = useParams<{ key: string }>();
  const issueQuery = useIssue(key);
  const update = useUpdateIssue(key ?? '');
  const transition = useTransitionIssue(key ?? '');

  const [conflict, setConflict] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState<string | null>(null);

  if (issueQuery.isLoading) return <main className="issue"><p>Loading…</p></main>;
  if (issueQuery.error || !issueQuery.data) {
    return (
      <main className="issue">
        <p className="error">No issue with the key {key}.</p>
        <Link to="/projects">Back to projects</Link>
      </main>
    );
  }

  const issue = issueQuery.data;
  const allowed = ALLOWED_TRANSITIONS[issue.status];

  async function applyChange(body: Record<string, unknown>) {
    setError(null);
    setConflict(null);
    try {
      await update.mutateAsync({ version: issue.version, body });
      setTitleDraft(null);
    } catch (caught) {
      if (caught instanceof VersionConflictError) {
        setConflict(
          `Someone else changed ${caught.changedSince.join(', ') || 'this issue'} first. ` +
            `Reload to see version ${caught.current.version}, then re-apply your change.`,
        );
        return;
      }
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'The update failed.');
    }
  }

  async function changeStatus(to: string) {
    setError(null);
    setConflict(null);
    try {
      await transition.mutateAsync({ version: issue.version, to });
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'The transition failed.');
    }
  }

  return (
    <main className="issue">
      <header>
        <div>
          <Link to={`/projects/${issue.projectKey}`} className="back">{issue.projectKey}</Link>
          <h1>
            <span className="key">{issue.key}</span> {titleDraft ?? issue.title}
          </h1>
        </div>
        <span className="meta">version {issue.version}</span>
      </header>

      {conflict && (
        <div role="alert" className="notice">
          {conflict}{' '}
          <button type="button" onClick={() => void issueQuery.refetch()}>Reload</button>
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}

      <section className="issue-fields">
        <div>
          <label htmlFor="issue-title">Title</label>
          <input
            id="issue-title"
            value={titleDraft ?? issue.title}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => {
              if (titleDraft !== null && titleDraft !== issue.title) {
                void applyChange({ title: titleDraft });
              }
            }}
            maxLength={200}
          />
        </div>

        <div>
          <label htmlFor="issue-type">Type</label>
          <input id="issue-type" value={TYPE_LABELS[issue.type]} readOnly />
        </div>

        <div>
          <label htmlFor="issue-status">Status</label>
          <input id="issue-status" value={STATUS_LABELS[issue.status]} readOnly />
        </div>

        <div>
          <label htmlFor="issue-priority">Priority</label>
          <select
            id="issue-priority"
            value={issue.priority}
            onChange={(e) => void applyChange({ priority: e.target.value as Priority })}
          >
            {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="issue-points">Story points</label>
          <input id="issue-points" value={issue.storyPoints ?? 'Unestimated'} readOnly />
        </div>

        <div>
          <label htmlFor="issue-assignee">Assignee</label>
          <input id="issue-assignee" value={issue.assignee?.fullName ?? 'Unassigned'} readOnly />
        </div>

        <div>
          <label htmlFor="issue-reporter">Reporter</label>
          <input id="issue-reporter" value={issue.reporter.fullName} readOnly />
        </div>

        <div>
          <label htmlFor="issue-sprint">Sprint</label>
          <input id="issue-sprint" value={issue.sprint?.name ?? 'Backlog'} readOnly />
        </div>
      </section>

      <section>
        <h2>Move status</h2>
        <div className="transitions">
          {allowed.map((to) => (
            <button
              key={to}
              type="button"
              onClick={() => void changeStatus(to)}
              disabled={transition.isPending}
            >
              {STATUS_LABELS[to]}
            </button>
          ))}
        </div>
      </section>

      {issue.bugDetails && (
        <section>
          <h2>Bug details</h2>
          <dl>
            <dt>Severity</dt>
            <dd>{issue.bugDetails.severity}</dd>
            <dt>Environment</dt>
            <dd>{issue.bugDetails.environment}</dd>
            <dt>Steps to reproduce</dt>
            <dd><pre>{issue.bugDetails.stepsToReproduce}</pre></dd>
            <dt>Expected</dt>
            <dd>{issue.bugDetails.expectedResult}</dd>
            <dt>Actual</dt>
            <dd>{issue.bugDetails.actualResult}</dd>
          </dl>
        </section>
      )}
    </main>
  );
}
