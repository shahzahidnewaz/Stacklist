import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';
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
  type Priority,
} from '../api/types';
import { IssueTypeIcon } from '../components/IssueBadges';

const visuallyHidden = {
  border: 0,
  clip: 'rect(0 0 0 0)',
  height: 1,
  m: -1,
  overflow: 'hidden',
  p: 0,
  position: 'absolute',
  width: 1,
} as const;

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

  if (issueQuery.isLoading) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (issueQuery.error || !issueQuery.data) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <Alert severity="error" sx={{ mb: 2 }}>No issue with the key {key}.</Alert>
        <Button component={RouterLink} to="/projects" variant="outlined">Back to projects</Button>
      </Box>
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
    <Box component="main" sx={{ maxWidth: 1152, mx: 'auto', p: 3 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ alignItems: { sm: 'flex-start' }, justifyContent: 'space-between', mb: 3 }}
      >
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <IssueTypeIcon type={issue.type} />
          <Typography variant="h1">
            <Box component="span" sx={{ color: 'text.secondary', fontSize: '0.875rem', mr: 1 }}>
              {issue.key}
            </Box>
            {titleDraft ?? issue.title}
          </Typography>
        </Stack>
        <Typography variant="caption" color="text.secondary">version {issue.version}</Typography>
      </Stack>

      {conflict && (
        <Alert
          severity="warning"
          sx={{ mb: 2 }}
          action={
            <Stack direction="row" spacing={1}>
              {reapply && (
                <Button color="inherit" size="small" onClick={() => void reapplyChange()}>
                  Re-apply my change
                </Button>
              )}
              <Button color="inherit" size="small" onClick={() => { setConflict(null); setReapply(null); }}>
                Dismiss
              </Button>
            </Stack>
          }
        >
          {conflict}
        </Alert>
      )}

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 8 }}>
          <Stack spacing={3}>
            <Paper sx={{ p: 2.5 }}>
              <TextField
                id="issue-title"
                label="Title"
                fullWidth
                value={titleDraft ?? issue.title}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => {
                  if (titleDraft !== null && titleDraft !== issue.title) {
                    void applyChange({ title: titleDraft });
                  }
                }}
                slotProps={{ htmlInput: { maxLength: 200 } }}
              />
            </Paper>

            {issue.bugDetails && (
              <Paper sx={{ p: 2.5 }}>
                <Typography variant="h2" sx={{ mb: 1.5 }}>Bug details</Typography>
                <Stack spacing={1.5}>
                  {([
                    ['Severity', issue.bugDetails.severity],
                    ['Environment', issue.bugDetails.environment],
                    ['Expected', issue.bugDetails.expectedResult],
                    ['Actual', issue.bugDetails.actualResult],
                  ] as const).map(([label, value]) => (
                    <Box key={label}>
                      <Typography variant="subtitle2" color="text.secondary" sx={{ textTransform: 'uppercase' }}>
                        {label}
                      </Typography>
                      <Typography variant="body2">{value}</Typography>
                    </Box>
                  ))}
                  <Box>
                    <Typography variant="subtitle2" color="text.secondary" sx={{ textTransform: 'uppercase' }}>
                      Steps to reproduce
                    </Typography>
                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                      {issue.bugDetails.stepsToReproduce}
                    </Typography>
                  </Box>
                </Stack>
              </Paper>
            )}

            {links.data && links.data.length > 0 && (
              <Paper sx={{ p: 2.5 }}>
                <Typography variant="h2" sx={{ mb: 1.5 }}>Linked stories</Typography>
                <Stack divider={<Divider />} spacing={1}>
                  {links.data.map((link) => (
                    <Stack key={link.storyKey} direction="row" spacing={1.5} sx={{ alignItems: 'center', pt: 1 }}>
                      <Typography
                        component={RouterLink}
                        to={`/issues/${link.storyKey}`}
                        variant="overline"
                        sx={{ color: 'primary.main', fontWeight: 700 }}
                      >
                        {link.storyKey}
                      </Typography>
                      <Typography variant="body2" sx={{ flexGrow: 1 }}>{link.title}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {STATUS_LABELS[link.status]}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </Paper>
            )}

            <Paper sx={{ p: 2.5 }}>
              <Typography variant="h2" sx={{ mb: 2 }}>
                Comments{' '}
                <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>
                  {comments.data?.length ?? 0}
                </Box>
              </Typography>

              {comments.isLoading && <CircularProgress size={22} />}

              <Stack component="ul" divider={<Divider />} spacing={2} sx={{ listStyle: 'none', m: 0, mb: 3, p: 0 }}>
                {comments.data?.map((comment) => (
                  <Box component="li" key={comment.id} sx={{ pt: 1 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', mb: 0.75 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>{comment.author.fullName}</Typography>
                      <Typography component="time" dateTime={comment.createdAt} variant="caption" color="text.secondary">
                        {new Date(comment.createdAt).toLocaleString()}
                      </Typography>
                      {comment.isEdited && (
                        <Typography variant="caption" color="text.secondary">(edited)</Typography>
                      )}
                      {editingId !== comment.id && (
                        <Button
                          size="small"
                          variant="text"
                          onClick={() => {
                            setEditingId(comment.id);
                            setEditingBody(comment.body);
                          }}
                          sx={{ ml: 'auto !important', minWidth: 0, p: 0 }}
                        >
                          Edit
                        </Button>
                      )}
                    </Stack>

                    {editingId === comment.id ? (
                      <Stack spacing={1}>
                        <Box component="label" htmlFor={`edit-${comment.id}`} sx={visuallyHidden}>
                          Edit comment
                        </Box>
                        <TextField
                          id={`edit-${comment.id}`}
                          multiline
                          minRows={3}
                          fullWidth
                          value={editingBody}
                          onChange={(e) => setEditingBody(e.target.value)}
                          slotProps={{ htmlInput: { maxLength: 5000 } }}
                        />
                        <Stack direction="row" spacing={1}>
                          <Button size="small" onClick={() => void submitEdit(comment.id)}>Save</Button>
                          <Button size="small" variant="outlined" onClick={() => setEditingId(null)}>Cancel</Button>
                        </Stack>
                      </Stack>
                    ) : (
                      <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{comment.body}</Typography>
                    )}
                  </Box>
                ))}
              </Stack>

              <Stack
                component="form"
                spacing={1}
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitComment();
                }}
              >
                <TextField
                  id="new-comment"
                  label="Add a comment"
                  multiline
                  minRows={3}
                  fullWidth
                  required
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  slotProps={{ htmlInput: { maxLength: 5000 } }}
                />
                <Box>
                  <Button type="submit" disabled={createComment.isPending}>
                    {createComment.isPending ? 'Posting…' : 'Comment'}
                  </Button>
                </Box>
              </Stack>
            </Paper>

            <Paper sx={{ p: 2.5 }}>
              <Typography variant="h2" sx={{ mb: 1.5 }}>Activity</Typography>
              {activity.isLoading && <CircularProgress size={22} />}
              <Stack component="ol" divider={<Divider />} spacing={1} className="activity-list" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                {activity.data?.map((entry) => (
                  <Box component="li" key={entry.id} sx={{ fontSize: '0.875rem', pt: 1 }}>
                    <Box component="strong">{entry.actor.fullName}</Box>{' '}
                    {entry.field ? (
                      <>
                        changed {entry.field}
                        {entry.oldValue ? ` from ${entry.oldValue}` : ''}
                        {entry.newValue ? ` to ${entry.newValue}` : ''}
                      </>
                    ) : (
                      entry.action.toLowerCase().replace(/_/g, ' ')
                    )}
                    <Typography component="time" dateTime={entry.createdAt} variant="caption" color="text.secondary" sx={{ ml: 0.5 }}>
                      {new Date(entry.createdAt).toLocaleString()}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </Paper>
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <Stack spacing={2} sx={{ position: { md: 'sticky' }, top: { md: 80 } }}>
            <Paper sx={{ p: 2.5 }}>
              <Typography variant="h2" sx={{ mb: 2 }}>Details</Typography>
              <Stack spacing={2}>
                <TextField id="issue-type" label="Type" value={TYPE_LABELS[issue.type]} fullWidth slotProps={{ input: { readOnly: true } }} />
                <TextField id="issue-status" label="Status" value={STATUS_LABELS[issue.status]} fullWidth slotProps={{ input: { readOnly: true } }} />
                <FormControl size="small" fullWidth>
                  <InputLabel id="issue-priority-label">Priority</InputLabel>
                  <Select
                    labelId="issue-priority-label"
                    id="issue-priority"
                    label="Priority"
                    value={issue.priority}
                    onChange={(e) => void applyChange({ priority: e.target.value as Priority })}
                  >
                    {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                      <MenuItem key={value} value={value}>{label}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField id="issue-points" label="Story points" value={issue.storyPoints ?? 'Unestimated'} fullWidth slotProps={{ input: { readOnly: true } }} />
                <TextField id="issue-assignee" label="Assignee" value={issue.assignee?.fullName ?? 'Unassigned'} fullWidth slotProps={{ input: { readOnly: true } }} />
                <TextField id="issue-reporter" label="Reporter" value={issue.reporter.fullName} fullWidth slotProps={{ input: { readOnly: true } }} />
                <TextField id="issue-sprint" label="Sprint" value={issue.sprint?.name ?? 'Backlog'} fullWidth slotProps={{ input: { readOnly: true } }} />
              </Stack>
            </Paper>

            <Paper sx={{ p: 2.5 }}>
              <Typography variant="h2" sx={{ mb: 1.5 }}>Move status</Typography>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', gap: 1 }}>
                {allowed.map((to) => (
                  <Button
                    key={to}
                    size="small"
                    variant="outlined"
                    onClick={() => void changeStatus(to)}
                    disabled={transition.isPending}
                  >
                    {STATUS_LABELS[to]}
                  </Button>
                ))}
              </Stack>
            </Paper>
          </Stack>
        </Grid>
      </Grid>
    </Box>
  );
}
