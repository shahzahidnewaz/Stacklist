import {
  Check,
  Clock,
  Link2,
  Paperclip,
  Pencil,
  Play,
  Square,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, type ChangeEvent } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import {
  useAttachmentActions,
  useAttachments,
  useChecklist,
  useChecklistActions,
  useCommentActions,
  useComments,
  useIssue,
  useIssueActions,
  useIssueActivity,
  useIssueLinks,
  useLinkActions,
  useProjectMembers,
  useSprints,
  useTimeLogActions,
  useTimeLogs,
} from '../api/hooks';
import {
  LINK_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  STATUS_ORDER,
  STORY_POINTS,
  TYPE_LABELS,
  type IssueStatus,
  type LinkKind,
  type Priority,
} from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { EpicChip } from '../components/EpicChip';
import { IssueTypeIcon } from '../components/IssueBadges';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs';
import { Textarea } from '../components/ui/textarea';

const SELECT_CLASS =
  'h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-sm outline-none transition-colors hover:border-foreground/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';

const FIELD_LABEL_CLASS = 'text-xs font-semibold tracking-wide text-muted-foreground uppercase';

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function IssuePage() {
  const { key } = useParams<{ key: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const issueKey = key ?? '';
  const issueQuery = useIssue(key);
  const issue = issueQuery.data;

  const actions = useIssueActions(issueKey, issue?.projectKey);
  const comments = useComments(key);
  const commentActions = useCommentActions(issueKey);
  const activity = useIssueActivity(key);
  const links = useIssueLinks(key);
  const linkActions = useLinkActions(issueKey);
  const checklist = useChecklist(key);
  const checklistActions = useChecklistActions(issueKey);
  const attachments = useAttachments(key);
  const attachmentActions = useAttachmentActions(issueKey);
  const timeLogs = useTimeLogs(key);
  const timeLogActions = useTimeLogActions(issueKey);
  const members = useProjectMembers(issue?.projectKey);
  const sprints = useSprints(issue?.projectKey);

  const [commentBody, setCommentBody] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentBody, setEditingCommentBody] = useState('');
  const [checklistText, setChecklistText] = useState('');
  const [linkKey, setLinkKey] = useState('');
  const [linkKind, setLinkKind] = useState<LinkKind>('RELATES');
  const [logMinutes, setLogMinutes] = useState('');
  const [logNote, setLogNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [descriptionDraft, setDescriptionDraft] = useState<string | null>(null);
  const [sendBackNote, setSendBackNote] = useState('');
  const [askSendBack, setAskSendBack] = useState(false);

  useEffect(() => {
    setEditingTitle(false);
    setTitleDraft('');
    setDescriptionDraft(null);
    setAskSendBack(false);
    setSendBackNote('');
  }, [key]);

  if (issueQuery.isLoading) {
    return (
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
        <Skeleton className="mb-4 h-9 w-96" />
        <Skeleton className="h-96 w-full" />
      </main>
    );
  }

  if (issueQuery.error || !issue) {
    return (
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No issue with the key {key}.</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <RouterLink to="/projects">Back to organizations</RouterLink>
        </Button>
      </main>
    );
  }

  const canDelete = members.data?.find((m) => m.id === user?.id)?.projectRole === 'PM';
  const isPm = canDelete === true;

  async function run(label: string, work: () => Promise<unknown>) {
    setError(null);
    try {
      await work();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? `${label}: ${caught.problem.detail ?? caught.problem.title}`
          : `${label} failed.`,
      );
    }
  }

  async function applyChange(body: Record<string, unknown>) {
    await run('The update', () => actions.update.mutateAsync({ version: issue!.version, body }));
    setEditingTitle(false);
    setDescriptionDraft(null);
  }

  async function changeStatus(to: IssueStatus) {
    if (to === 'IN_PROGRESS' && issue!.status === 'IN_REVIEW') {
      setAskSendBack(true);
      return;
    }
    await run('The transition', () =>
      actions.transition.mutateAsync({ version: issue!.version, to }),
    );
  }

  async function confirmSendBack() {
    await run('Sending back', () =>
      actions.transition.mutateAsync({
        version: issue!.version,
        to: 'IN_PROGRESS',
        reviewNote: sendBackNote.trim() || undefined,
      }),
    );
    setAskSendBack(false);
    setSendBackNote('');
  }

  async function submitComment() {
    if (!commentBody.trim()) return;
    await run('The comment', () => commentActions.create.mutateAsync(commentBody));
    setCommentBody('');
  }

  async function submitCommentEdit(id: string) {
    await run('The edit', () =>
      commentActions.update.mutateAsync({ id, body: editingCommentBody }),
    );
    setEditingCommentId(null);
    setEditingCommentBody('');
  }

  async function addChecklistItem() {
    if (!checklistText.trim()) return;
    await run('The checklist item', () => checklistActions.create.mutateAsync(checklistText));
    setChecklistText('');
  }

  async function addLink() {
    if (!linkKey.trim()) return;
    await run('The link', () =>
      linkActions.create.mutateAsync({ toKey: linkKey.trim().toUpperCase(), kind: linkKind }),
    );
    setLinkKey('');
  }

  async function addTimeLog() {
    const minutes = Number(logMinutes);
    if (!Number.isFinite(minutes) || minutes <= 0) return;
    await run('The time log', () =>
      timeLogActions.create.mutateAsync({ minutes, note: logNote.trim() || undefined }),
    );
    setLogMinutes('');
    setLogNote('');
  }

  async function uploadAttachment(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    await run('The upload', () => attachmentActions.upload.mutateAsync(file));
    event.target.value = '';
  }

  const logged = (timeLogs.data ?? []).reduce((sum, row) => sum + row.minutes, 0);

  return (
    <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
      <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <IssueTypeIcon type={issue.type} className="mt-1.5 size-5" />
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2 text-sm text-muted-foreground">
              <RouterLink
                to={`/projects/${issue.projectKey}/summary`}
                className="transition-colors hover:text-foreground"
              >
                {issue.projectKey}
              </RouterLink>
              <span aria-hidden>/</span>
              <span>{TYPE_LABELS[issue.type]}</span>
            </div>

            {editingTitle ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="issue-title" className="sr-only">Title</Label>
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
                    disabled={actions.update.isPending || !titleDraft.trim()}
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
              <div className="group flex items-start gap-2">
                <h1 className="text-xl font-semibold tracking-tight lg:text-2xl">
                  <span className="mr-2 text-sm font-normal text-muted-foreground">{issue.key}</span>
                  {issue.title}
                </h1>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Edit title"
                  className="mt-1 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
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
        </div>

        <ol className="flex shrink-0 flex-wrap items-center gap-1 p-0" aria-label="Workflow">
          {STATUS_ORDER.map((status) => {
            const current = status === issue.status;
            return (
              <li key={status}>
                {current ? (
                  <span
                    aria-current="step"
                    className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary px-2.5 text-sm font-medium text-primary-foreground"
                  >
                    <Check className="size-3.5" aria-hidden />
                    {STATUS_LABELS[status]}
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={actions.transition.isPending}
                    onClick={() => void changeStatus(status)}
                  >
                    {STATUS_LABELS[status]}
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {askSendBack && (
        <Card className="mb-4">
          <CardContent className="flex flex-col gap-3">
            <Label htmlFor="send-back-note">Why is it going back? (optional)</Label>
            <Textarea
              id="send-back-note"
              rows={2}
              maxLength={2000}
              value={sendBackNote}
              onChange={(e) => setSendBackNote(e.target.value)}
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void confirmSendBack()}>
                Send back
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAskSendBack(false)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-8">
          <section>
            <h2 className="mb-2 text-base font-semibold">Description</h2>
            <Label htmlFor="issue-description" className="sr-only">Description</Label>
            <Textarea
              id="issue-description"
              rows={5}
              placeholder="Add a description…"
              className="resize-y rounded-md"
              value={descriptionDraft ?? issue.description}
              onChange={(e) => setDescriptionDraft(e.target.value)}
            />
            {descriptionDraft !== null && descriptionDraft !== issue.description && (
              <div className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  disabled={actions.update.isPending}
                  onClick={() => void applyChange({ description: descriptionDraft })}
                >
                  Save
                </Button>
                <Button size="sm" variant="outline" onClick={() => setDescriptionDraft(null)}>
                  Cancel
                </Button>
              </div>
            )}
          </section>

          {issue.bugDetails && (
            <section>
              <h2 className="mb-2 text-base font-semibold">Bug details</h2>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-2">
                {([
                  ['Severity', PRIORITY_LABELS[issue.bugDetails.severity]],
                  ['Environment', issue.bugDetails.environment],
                  ['Expected', issue.bugDetails.expectedResult],
                  ['Actual', issue.bugDetails.actualResult],
                ] as const).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</dt>
                    <dd className="mt-0.5 text-sm">{value}</dd>
                  </div>
                ))}
                <div className="sm:col-span-2">
                  <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Steps to reproduce
                  </dt>
                  <dd className="mt-0.5 text-sm whitespace-pre-wrap">{issue.bugDetails.stepsToReproduce}</dd>
                </div>
              </dl>
            </section>
          )}

          <Tabs defaultValue="comments" className="gap-0">
            <TabsList variant="line" className="no-scrollbar mb-4 h-9 w-full justify-start overflow-x-auto border-b border-border p-0">
              <TabsTrigger value="comments">Comments ({comments.data?.length ?? 0})</TabsTrigger>
              <TabsTrigger value="checklist">Checklist ({checklist.data?.length ?? 0})</TabsTrigger>
              <TabsTrigger value="links">Links ({links.data?.length ?? 0})</TabsTrigger>
              <TabsTrigger value="time">Time ({formatMinutes(logged)})</TabsTrigger>
              <TabsTrigger value="attachments">Files ({attachments.data?.length ?? 0})</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
            </TabsList>

            <TabsContent value="comments">
              <Card>
                <CardContent className="flex flex-col gap-4">
                  {comments.isLoading && <Skeleton className="h-16 w-full" />}

                  <ul className="flex list-none flex-col gap-4 p-0">
                    {(comments.data ?? []).map((comment) => (
                      <li key={comment.id} className="border-b border-border pb-4 last:border-b-0 last:pb-0">
                        <div className="mb-1.5 flex items-baseline gap-2">
                          <strong className="text-sm">{comment.author.fullName}</strong>
                          <time dateTime={comment.createdAt} className="text-xs text-muted-foreground">
                            {new Date(comment.createdAt).toLocaleString()}
                          </time>
                          {comment.isEdited && (
                            <span className="text-xs text-muted-foreground">(edited)</span>
                          )}
                          {editingCommentId !== comment.id && comment.author.id === user?.id && (
                            <Button
                              variant="link"
                              size="xs"
                              className="ml-auto h-auto p-0"
                              onClick={() => {
                                setEditingCommentId(comment.id);
                                setEditingCommentBody(comment.body);
                              }}
                            >
                              Edit
                            </Button>
                          )}
                        </div>

                        {editingCommentId === comment.id ? (
                          <div className="flex flex-col gap-2">
                            <Label htmlFor={`edit-${comment.id}`} className="sr-only">
                              Edit comment
                            </Label>
                            <Textarea
                              id={`edit-${comment.id}`}
                              maxLength={5000}
                              value={editingCommentBody}
                              onChange={(e) => setEditingCommentBody(e.target.value)}
                            />
                            <div className="flex gap-2">
                              <Button size="sm" onClick={() => void submitCommentEdit(comment.id)}>
                                Save
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setEditingCommentId(null)}>
                                Cancel
                              </Button>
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
                      <Button type="submit" disabled={commentActions.create.isPending}>
                        {commentActions.create.isPending ? 'Posting…' : 'Comment'}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="checklist">
              <Card>
                <CardContent className="flex flex-col gap-3">
                  <ul className="flex list-none flex-col gap-2 p-0">
                    {(checklist.data ?? []).map((item) => (
                      <li key={item.id} className="flex items-center gap-2">
                        <Checkbox
                          id={`item-${item.id}`}
                          checked={item.done}
                          onCheckedChange={(checked) =>
                            void run('The item', () =>
                              checklistActions.update.mutateAsync({
                                id: item.id,
                                body: { done: checked === true },
                              }),
                            )
                          }
                        />
                        <Label
                          htmlFor={`item-${item.id}`}
                          className={`flex-1 text-sm font-normal ${
                            item.done ? 'text-muted-foreground line-through' : ''
                          }`}
                        >
                          {item.text}
                        </Label>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${item.text}`}
                          onClick={() =>
                            void run('Removing the item', () => checklistActions.remove.mutateAsync(item.id))
                          }
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    ))}
                  </ul>

                  {(checklist.data ?? []).length === 0 && (
                    <p className="text-sm text-muted-foreground">No items yet.</p>
                  )}

                  <form
                    className="flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void addChecklistItem();
                    }}
                  >
                    <Label htmlFor="new-checklist" className="sr-only">New checklist item</Label>
                    <Input
                      id="new-checklist"
                      maxLength={255}
                      placeholder="Add an item…"
                      value={checklistText}
                      onChange={(e) => setChecklistText(e.target.value)}
                    />
                    <Button type="submit" disabled={!checklistText.trim()}>Add</Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="links">
              <Card>
                <CardContent className="flex flex-col gap-3">
                  <ul className="flex list-none flex-col gap-2 p-0">
                    {(links.data ?? []).map((link) => (
                      <li key={link.id} className="flex items-center gap-3 border-b border-border pb-2 last:border-b-0 last:pb-0">
                        <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {link.direction === 'outbound' ? LINK_LABELS[link.kind] : `is ${LINK_LABELS[link.kind]} by`}
                        </span>
                        <RouterLink
                          to={`/issues/${link.key}`}
                          className="shrink-0 text-xs font-bold tracking-wide text-primary uppercase hover:underline"
                        >
                          {link.key}
                        </RouterLink>
                        <span className="min-w-0 flex-1 truncate text-sm">{link.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {STATUS_LABELS[link.status]}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove link to ${link.key}`}
                          onClick={() =>
                            void run('Removing the link', () => linkActions.remove.mutateAsync(link.id))
                          }
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    ))}
                  </ul>

                  {(links.data ?? []).length === 0 && (
                    <p className="text-sm text-muted-foreground">No links yet.</p>
                  )}

                  <form
                    className="flex flex-col gap-2 sm:flex-row"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void addLink();
                    }}
                  >
                    <Label htmlFor="link-key" className="sr-only">Issue key</Label>
                    <Input
                      id="link-key"
                      placeholder="ECOM-101"
                      value={linkKey}
                      onChange={(e) => setLinkKey(e.target.value)}
                    />
                    <Label htmlFor="link-kind" className="sr-only">Link kind</Label>
                    <select
                      id="link-kind"
                      className={`${SELECT_CLASS} sm:w-44`}
                      value={linkKind}
                      onChange={(e) => setLinkKind(e.target.value as LinkKind)}
                    >
                      {Object.entries(LINK_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                    <Button type="submit" disabled={!linkKey.trim()}>Link</Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="time">
              <Card>
                <CardContent className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-3">
                    {issue.timerStartedAt ? (
                      <>
                        <span className="text-sm text-muted-foreground">
                          Timer running since {new Date(issue.timerStartedAt).toLocaleTimeString()}
                          {issue.timerLimitMinutes && ` · stops after ${issue.timerLimitMinutes}m`}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actions.stopTimer.isPending}
                          onClick={() =>
                            void run('Stopping the timer', () => actions.stopTimer.mutateAsync(issue.version))
                          }
                        >
                          <Square /> Stop
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        disabled={actions.startTimer.isPending || issue.status === 'DONE'}
                        onClick={() =>
                          void run('Starting the timer', () =>
                            actions.startTimer.mutateAsync({ version: issue.version }),
                          )
                        }
                      >
                        <Play /> Start timer
                      </Button>
                    )}
                    <span className="text-sm text-muted-foreground">
                      Logged {formatMinutes(logged)}
                      {issue.estimateMinutes && ` of ${formatMinutes(issue.estimateMinutes)} estimated`}
                    </span>
                  </div>

                  <ul className="flex list-none flex-col gap-2 p-0">
                    {(timeLogs.data ?? []).map((row) => (
                      <li key={row.id} className="flex items-center gap-3 text-sm">
                        <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="font-medium tabular-nums">{formatMinutes(row.minutes)}</span>
                        <span className="text-muted-foreground">{row.user.fullName}</span>
                        <span className="text-muted-foreground">{row.spentOn}</span>
                        {row.note && <span className="min-w-0 flex-1 truncate">{row.note}</span>}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove time log of ${row.minutes} minutes`}
                          onClick={() =>
                            void run('Removing the log', () => timeLogActions.remove.mutateAsync(row.id))
                          }
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    ))}
                  </ul>

                  <form
                    className="flex flex-col gap-2 sm:flex-row"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void addTimeLog();
                    }}
                  >
                    <Label htmlFor="log-minutes" className="sr-only">Minutes</Label>
                    <Input
                      id="log-minutes"
                      type="number"
                      min={1}
                      placeholder="Minutes"
                      className="sm:w-28"
                      value={logMinutes}
                      onChange={(e) => setLogMinutes(e.target.value)}
                    />
                    <Label htmlFor="log-note" className="sr-only">Note</Label>
                    <Input
                      id="log-note"
                      maxLength={500}
                      placeholder="What did you do?"
                      value={logNote}
                      onChange={(e) => setLogNote(e.target.value)}
                    />
                    <Button type="submit" disabled={!logMinutes}>Log time</Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="attachments">
              <Card>
                <CardContent className="flex flex-col gap-3">
                  <ul className="flex list-none flex-col gap-2 p-0">
                    {(attachments.data ?? []).map((file) => (
                      <li key={file.id} className="flex items-center gap-3 text-sm">
                        <Paperclip className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <a
                          href={`/api/v1/issues/${issue.key}/attachments/${file.id}`}
                          className="min-w-0 flex-1 truncate text-primary hover:underline"
                        >
                          {file.name}
                        </a>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {Math.max(1, Math.round(file.size / 1024))} KB
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{file.uploader.fullName}</span>
                        {file.uploader.id === user?.id && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove ${file.name}`}
                            onClick={() =>
                              void run('Removing the file', () => attachmentActions.remove.mutateAsync(file.id))
                            }
                          >
                            <Trash2 />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>

                  {(attachments.data ?? []).length === 0 && (
                    <p className="text-sm text-muted-foreground">No files yet.</p>
                  )}

                  <div>
                    <Label htmlFor="attachment-file" className="mb-1.5 block">Upload a file (up to 5 MB)</Label>
                    <Input
                      id="attachment-file"
                      type="file"
                      disabled={attachmentActions.upload.isPending}
                      onChange={(e) => void uploadAttachment(e)}
                    />
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="activity">
              <Card>
                <CardContent>
                  {activity.isLoading && <Skeleton className="h-16 w-full" />}
                  <ol className="activity-list flex list-none flex-col gap-2 p-0">
                    {(activity.data ?? []).map((entry) => (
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
            </TabsContent>
          </Tabs>
        </div>

        <div className="flex flex-col gap-4 lg:sticky lg:top-20 lg:col-span-4">
          <section className="rounded-lg border border-border bg-card">
            <h2 className="border-b border-border px-4 py-2.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              Details
            </h2>

            <dl className="flex flex-col gap-3 p-4">
              <div className="flex flex-col gap-1">
                <Label htmlFor="issue-type" className={FIELD_LABEL_CLASS}>Type</Label>
                <Input id="issue-type" readOnly value={TYPE_LABELS[issue.type]} />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="issue-status" className={FIELD_LABEL_CLASS}>Status</Label>
                <Input id="issue-status" readOnly value={STATUS_LABELS[issue.status]} />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="issue-priority" className={FIELD_LABEL_CLASS}>Priority</Label>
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

              <div className="flex flex-col gap-1">
                <Label htmlFor="issue-points" className={FIELD_LABEL_CLASS}>Story points</Label>
                <select
                  id="issue-points"
                  className={SELECT_CLASS}
                  value={issue.storyPoints ?? ''}
                  onChange={(e) =>
                    void applyChange({
                      storyPoints: e.target.value === '' ? null : Number(e.target.value),
                    })
                  }
                >
                  <option value="">Unestimated</option>
                  {STORY_POINTS.map((points) => (
                    <option key={points} value={points}>{points}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="issue-assignee" className={FIELD_LABEL_CLASS}>Assignee</Label>
                <select
                  id="issue-assignee"
                  className={SELECT_CLASS}
                  value={issue.assignee?.id ?? ''}
                  onChange={(e) =>
                    void applyChange({ assigneeId: e.target.value === '' ? null : e.target.value })
                  }
                >
                  <option value="">Unassigned</option>
                  {(members.data ?? []).map((member) => (
                    <option key={member.id} value={member.id}>{member.fullName}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="issue-sprint" className={FIELD_LABEL_CLASS}>Sprint</Label>
                <select
                  id="issue-sprint"
                  className={SELECT_CLASS}
                  value={issue.sprint?.id ?? ''}
                  onChange={(e) =>
                    void run('Moving the issue', () =>
                      actions.moveToSprint.mutateAsync(e.target.value === '' ? null : e.target.value),
                    )
                  }
                >
                  <option value="">Backlog</option>
                  {(sprints.data ?? [])
                    .filter((sprint) => sprint.status !== 'COMPLETED')
                    .map((sprint) => (
                      <option key={sprint.id} value={sprint.id}>{sprint.name}</option>
                    ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="issue-due" className={FIELD_LABEL_CLASS}>Due date</Label>
                <Input
                  id="issue-due"
                  type="date"
                  value={issue.dueDate ?? ''}
                  onChange={(e) => void applyChange({ dueDate: e.target.value || null })}
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="issue-reporter" className={FIELD_LABEL_CLASS}>Reporter</Label>
                <Input id="issue-reporter" readOnly value={issue.reporter.fullName} />
              </div>

              <div className="flex flex-col gap-1">
                <dt className={FIELD_LABEL_CLASS}>Epic</dt>
                <dd className="flex min-h-8 items-center">
                  {issue.epic ? (
                    <EpicChip projectKey={issue.projectKey} number={issue.epic.number} name={issue.epic.name} />
                  ) : (
                    <span className="text-sm text-muted-foreground">None</span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5">
              <p className="text-xs text-muted-foreground">version {issue.version}</p>

              {isPm && (
                <Button
                  variant="ghost"
                  size="xs"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={actions.remove.isPending}
                  onClick={() =>
                    void run('Deleting', async () => {
                      await actions.remove.mutateAsync();
                      navigate(`/projects/${issue.projectKey}/backlog`);
                    })
                  }
                >
                  <Trash2 /> Delete issue
                </Button>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
