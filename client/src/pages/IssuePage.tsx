import { Check, Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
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
  type IssueStatus,
  type Priority,
} from '../api/types';
import { EpicChip } from '../components/EpicChip';
import { IssueTypeIcon } from '../components/IssueBadges';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';
import { Textarea } from '../components/ui/textarea';

const SELECT_CLASS =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';

const FLOW: IssueStatus[] = ['TO_DO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];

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
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [descriptionDraft, setDescriptionDraft] = useState<string | null>(null);

  useEffect(() => {
    setEditingTitle(false);
    setTitleDraft('');
    setDescriptionDraft(null);
  }, [key]);

  if (issueQuery.isLoading) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Skeleton className="mb-4 h-9 w-96" />
        <Skeleton className="h-96 w-full" />
      </main>
    );
  }

  if (issueQuery.error || !issueQuery.data) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No issue with the key {key}.</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <RouterLink to="/projects">Back to projects</RouterLink>
        </Button>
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
      setEditingTitle(false);
      setDescriptionDraft(null);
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
    <main className="mx-auto w-full max-w-6xl p-6">
      <nav aria-label="Issue path" className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
        <RouterLink to={`/projects/${issue.projectKey}`} className="hover:text-foreground">
          {issue.projectKey}
        </RouterLink>
        <span>/</span>
        <span>{TYPE_LABELS[issue.type]}</span>
        <span>/</span>
        <span className="font-medium text-foreground">{issue.key}</span>
      </nav>

      <div className="mb-4">
        {editingTitle ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="issue-title" className="sr-only">
              Title
            </Label>
            <Input
              id="issue-title"
              maxLength={200}
              value={titleDraft}
              autoFocus
              onChange={(e) => setTitleDraft(e.target.value)}
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={update.isPending || !titleDraft.trim()}
                onClick={() => void applyChange({ title: titleDraft.trim() })}
              >
                Save
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEditingTitle(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2">
            <h1 className="flex items-start gap-2 text-2xl font-semibold">
              <IssueTypeIcon type={issue.type} />
              <span>
                <span className="mr-2 text-sm text-muted-foreground">{issue.key}</span>
                {issue.title}
              </span>
            </h1>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Edit title"
              onClick={() => {
                setTitleDraft(issue.title);
                setEditingTitle(true);
              }}
            >
              <Pencil />
            </Button>
          </div>
        )}
      </div>

      <ol className="mb-6 flex flex-wrap items-center gap-1.5 p-0" aria-label="Workflow">
        {FLOW.map((status) => {
          const current = status === issue.status;
          const reachable = allowed.includes(status);
          return (
            <li key={status}>
              {current ? (
                <span
                  aria-current="step"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground"
                >
                  <Check className="size-4" aria-hidden />
                  {STATUS_LABELS[status]}
                </span>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!reachable || transition.isPending}
                  onClick={() => void changeStatus(status)}
                >
                  {STATUS_LABELS[status]}
                </Button>
              )}
            </li>
          );
        })}
      </ol>

      {conflict && (
        <Alert className="mb-4">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {conflict}
            {reapply && (
              <Button size="sm" onClick={() => void reapplyChange()}>
                Re-apply my change
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => { setConflict(null); setReapply(null); }}>
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          <Card>
            <CardHeader>
              <CardTitle>Description</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Label htmlFor="issue-description" className="sr-only">
                Description
              </Label>
              <Textarea
                id="issue-description"
                rows={5}
                placeholder="Add a description…"
                value={descriptionDraft ?? issue.description}
                onChange={(e) => setDescriptionDraft(e.target.value)}
              />
              {descriptionDraft !== null && descriptionDraft !== issue.description && (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    disabled={update.isPending}
                    onClick={() => void applyChange({ description: descriptionDraft })}
                  >
                    Save
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setDescriptionDraft(null)}>
                    Cancel
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {issue.bugDetails && (
            <Card>
              <CardHeader>
                <CardTitle>Bug details</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {([
                  ['Severity', issue.bugDetails.severity],
                  ['Environment', issue.bugDetails.environment],
                  ['Expected', issue.bugDetails.expectedResult],
                  ['Actual', issue.bugDetails.actualResult],
                ] as const).map(([label, value]) => (
                  <div key={label}>
                    <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{label}</p>
                    <p className="text-sm">{value}</p>
                  </div>
                ))}
                <div>
                  <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    Steps to reproduce
                  </p>
                  <p className="text-sm whitespace-pre-wrap">{issue.bugDetails.stepsToReproduce}</p>
                </div>
              </CardContent>
            </Card>
          )}

          {links.data && links.data.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Linked stories</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {links.data.map((link) => (
                  <div key={link.storyKey} className="flex items-center gap-3 border-b border-border pb-2 last:border-b-0 last:pb-0">
                    <RouterLink
                      to={`/issues/${link.storyKey}`}
                      className="shrink-0 text-xs font-bold tracking-wide text-primary uppercase hover:underline"
                    >
                      {link.storyKey}
                    </RouterLink>
                    <span className="min-w-0 flex-1 truncate text-sm">{link.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {STATUS_LABELS[link.status]}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>
                Comments{' '}
                <span className="ml-1 font-normal text-muted-foreground">{comments.data?.length ?? 0}</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {comments.isLoading && <Skeleton className="h-16 w-full" />}

              <ul className="mb-6 flex list-none flex-col gap-4 p-0">
                {comments.data?.map((comment) => (
                  <li key={comment.id} className="border-b border-border pb-4 last:border-b-0 last:pb-0">
                    <div className="mb-1.5 flex items-baseline gap-2">
                      <strong className="text-sm">{comment.author.fullName}</strong>
                      <time dateTime={comment.createdAt} className="text-xs text-muted-foreground">
                        {new Date(comment.createdAt).toLocaleString()}
                      </time>
                      {comment.isEdited && (
                        <span className="text-xs text-muted-foreground">(edited)</span>
                      )}
                      {editingId !== comment.id && (
                        <Button
                          variant="link"
                          size="xs"
                          className="ml-auto h-auto p-0"
                          onClick={() => {
                            setEditingId(comment.id);
                            setEditingBody(comment.body);
                          }}
                        >
                          Edit
                        </Button>
                      )}
                    </div>

                    {editingId === comment.id ? (
                      <div className="flex flex-col gap-2">
                        <Label htmlFor={`edit-${comment.id}`} className="sr-only">
                          Edit comment
                        </Label>
                        <Textarea
                          id={`edit-${comment.id}`}
                          maxLength={5000}
                          value={editingBody}
                          onChange={(e) => setEditingBody(e.target.value)}
                        />
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => void submitEdit(comment.id)}>Save</Button>
                          <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Cancel</Button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm whitespace-pre-wrap">{comment.body}</p>
                    )}
                  </li>
                ))}
              </ul>

              <form
                className="flex flex-col gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitComment();
                }}
              >
                <Label htmlFor="new-comment">Add a comment</Label>
                <Textarea
                  id="new-comment"
                  required
                  maxLength={5000}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                />
                <div>
                  <Button type="submit" disabled={createComment.isPending}>
                    {createComment.isPending ? 'Posting…' : 'Comment'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Activity</CardTitle>
            </CardHeader>
            <CardContent>
              {activity.isLoading && <Skeleton className="h-16 w-full" />}
              <ol className="activity-list flex list-none flex-col gap-2 p-0">
                {activity.data?.map((entry) => (
                  <li key={entry.id} className="text-sm">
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
                    <time dateTime={entry.createdAt} className="ml-1 text-xs text-muted-foreground">
                      {new Date(entry.createdAt).toLocaleString()}
                    </time>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4 lg:sticky lg:top-20 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="issue-type">Type</Label>
                <Input id="issue-type" readOnly value={TYPE_LABELS[issue.type]} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="issue-status">Status</Label>
                <Input id="issue-status" readOnly value={STATUS_LABELS[issue.status]} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="issue-priority">Priority</Label>
                <select
                  id="issue-priority"
                  className={SELECT_CLASS}
                  value={issue.priority}
                  onChange={(e) => void applyChange({ priority: e.target.value as Priority })}
                >
                  {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="issue-points">Story points</Label>
                <Input id="issue-points" readOnly value={issue.storyPoints ?? 'Unestimated'} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="issue-assignee">Assignee</Label>
                <Input id="issue-assignee" readOnly value={issue.assignee?.fullName ?? 'Unassigned'} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="issue-reporter">Reporter</Label>
                <Input id="issue-reporter" readOnly value={issue.reporter.fullName} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="issue-sprint">Sprint</Label>
                <Input id="issue-sprint" readOnly value={issue.sprint?.name ?? 'Backlog'} />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Epic</span>
                {issue.epic ? (
                  <EpicChip
                    projectKey={issue.projectKey}
                    number={issue.epic.number}
                    name={issue.epic.name}
                  />
                ) : (
                  <span className="text-sm text-muted-foreground">None</span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">version {issue.version}</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
