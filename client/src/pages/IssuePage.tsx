import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import {
  useComments,
  useCreateComment,
  useEditComment,
  useIssue,
  useIssueActivity,
  useIssueLinks,
  useTransitionIssue,
  useUpdateIssue,
  VersionConflictError,
} from '../api/hooks';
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

  const issueKey = key ?? '';
  const comments = useComments(key);
  const activity = useIssueActivity(key);
  const links = useIssueLinks(key, issueQuery.data?.type === 'BUG');
  const createComment = useCreateComment(issueKey);
  const editComment = useEditComment(issueKey);

  const [commentBody, setCommentBody] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingBody, setEditingBody] = useState('');
  const [conflict, setConflict] = useState<string | null>(null);
  const [reapply, setReapply] = useState<{ body: Record<string, unknown>; version: number } | null>(null);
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

  async function submitComment() {
    setError(null);
    if (!commentBody.trim()) return;
    try {
      await createComment.mutateAsync(commentBody);
      setCommentBody('');
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'The comment failed.');
    }
  }

  async function submitEdit(id: string) {
    setError(null);
    try {
      await editComment.mutateAsync({ id, body: editingBody });
      setEditingId(null);
      setEditingBody('');
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'The edit failed.');
    }
  }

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
            `It is now version ${caught.current.version}.`,
        );
        setReapply({ body: caught.attempted, version: caught.current.version });
        void issueQuery.refetch();
        return;
      }
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'The update failed.');
    }
  }

  async function reapplyChange() {
    if (!reapply) return;
    setError(null);
    setConflict(null);
    try {
      await update.mutateAsync({ version: reapply.version, body: reapply.body });
      setReapply(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'Re-applying failed.');
    }
  }

  async function changeStatus(to: string) {
    setError(null);
    setConflict(null);
    setReapply(null);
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
          {conflict}
          {reapply && (
            <button type="button" onClick={() => void reapplyChange()}>
              Re-apply my change
            </button>
          )}
          <button type="button" onClick={() => { setConflict(null); setReapply(null); }}>
            Dismiss
          </button>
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

      {links.data && links.data.length > 0 && (
        <section>
          <h2>Linked stories</h2>
          <ul className="plan-list">
            {links.data.map((link) => (
              <li key={link.storyKey}>
                <Link to={`/issues/${link.storyKey}`} className="key">{link.storyKey}</Link>
                <span className="title">{link.title}</span>
                <span className="points">{STATUS_LABELS[link.status]}</span>
                <span />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="comments">
        <h2>Comments <span className="count">{comments.data?.length ?? 0}</span></h2>

        {comments.isLoading && <p>Loading comments…</p>}

        <ul className="comment-list">
          {comments.data?.map((comment) => (
            <li key={comment.id}>
              <div className="comment-head">
                <strong>{comment.author.fullName}</strong>
                <time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString()}</time>
                {comment.isEdited && <span className="meta">(edited)</span>}
                {editingId !== comment.id && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => {
                      setEditingId(comment.id);
                      setEditingBody(comment.body);
                    }}
                  >
                    Edit
                  </button>
                )}
              </div>

              {editingId === comment.id ? (
                <div className="comment-edit">
                  <label htmlFor={`edit-${comment.id}`} className="sr-only">Edit comment</label>
                  <textarea
                    id={`edit-${comment.id}`}
                    value={editingBody}
                    onChange={(e) => setEditingBody(e.target.value)}
                    rows={3}
                    maxLength={5000}
                  />
                  <div className="comment-actions">
                    <button type="button" onClick={() => void submitEdit(comment.id)}>Save</button>
                    <button type="button" className="secondary" onClick={() => setEditingId(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <p className="comment-body">{comment.body}</p>
              )}
            </li>
          ))}
        </ul>

        <form
          className="comment-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submitComment();
          }}
        >
          <label htmlFor="new-comment">Add a comment</label>
          <textarea
            id="new-comment"
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            rows={3}
            maxLength={5000}
            required
          />
          <button type="submit" disabled={createComment.isPending}>
            {createComment.isPending ? 'Posting…' : 'Comment'}
          </button>
        </form>
      </section>

      <section className="activity">
        <h2>Activity</h2>
        {activity.isLoading && <p>Loading activity…</p>}
        <ol className="activity-list">
          {activity.data?.map((entry) => (
            <li key={entry.id}>
              <strong>{entry.actor.fullName}</strong>{' '}
              {entry.field ? (
                <>
                  changed {entry.field}
                  {entry.oldValue ? ` from ${entry.oldValue}` : ''}
                  {entry.newValue ? ` to ${entry.newValue}` : ''}
                </>
              ) : (
                entry.action.toLowerCase().replace(/_/g, ' ')
              )}
              <time dateTime={entry.createdAt}> {new Date(entry.createdAt).toLocaleString()}</time>
            </li>
          ))}
        </ol>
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
