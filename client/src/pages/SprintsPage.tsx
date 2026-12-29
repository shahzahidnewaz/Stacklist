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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { useState, type FormEvent } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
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

  if (project.isLoading) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (project.error || !project.data) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <Alert severity="error" sx={{ mb: 2 }}>No project with the key {key}.</Alert>
        <Button component={RouterLink} to="/projects" variant="outlined">Back to projects</Button>
      </Box>
    );
  }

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
    <Box component="main" sx={{ p: 3 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ alignItems: { sm: 'center' }, justifyContent: 'space-between', mb: 3 }}
      >
        <Typography variant="h1">Sprint planning</Typography>
        <Button component={RouterLink} to={`/projects/${key}/board`} variant="outlined">
          Open board
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper component="form" onSubmit={handleCreate} sx={{ mb: 3, p: 2.5 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'flex-start' } }}>
          <TextField
            id="sprint-name"
            label="Name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 80 } }}
            sx={{ minWidth: 200 }}
          />
          <TextField
            id="sprint-start"
            label="Start date"
            type="date"
            required
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            id="sprint-goal"
            label="Goal"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 255 } }}
            sx={{ flexGrow: 1 }}
          />
          <Button type="submit" disabled={createSprint.isPending} sx={{ mt: { md: 0.5 } }}>
            Create sprint
          </Button>
        </Stack>
      </Paper>

      {active && (
        <Paper sx={{ borderLeft: '3px solid', borderLeftColor: 'primary.main', mb: 3, p: 2.5 }}>
          <Typography variant="h2">Active: {active.name}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {active.startDate} to {active.endDate} · committed {active.committedPoints} points
            {active.scopeAddedPoints > 0 && ` · +${active.scopeAddedPoints} added after start`}
          </Typography>

          <TableContainer>
            <Table className="backlog">
              <TableHead>
                <TableRow>
                  <TableCell>Key</TableCell>
                  <TableCell>Title</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Points</TableCell>
                  <TableCell>Scope</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {active.issues.map((issue) => (
                  <TableRow key={issue.key} hover>
                    <TableCell>
                      <Box component={RouterLink} to={`/issues/${issue.key}`} sx={{ color: 'primary.main', fontWeight: 600 }}>
                        {issue.key}
                      </Box>
                    </TableCell>
                    <TableCell>{issue.title}</TableCell>
                    <TableCell>{STATUS_LABELS[issue.status]}</TableCell>
                    <TableCell>{issue.storyPoints ?? '—'}</TableCell>
                    <TableCell>{issue.addedAfterStart ? 'Added after start' : 'At start'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <Button sx={{ mt: 2 }} onClick={() => void run('close', { sprintId: active.id })}>
            Close sprint
          </Button>
        </Paper>
      )}

      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Paper sx={{ p: 2.5, height: '100%' }}>
            <Typography variant="h2">Backlog</Typography>
            {backlog.data?.items.length === 0 && (
              <Typography variant="body2" color="text.secondary">The backlog is empty.</Typography>
            )}
            <Stack component="ul" divider={<Divider />} sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {backlog.data?.items.map((issue: Issue) => (
                <Stack
                  component="li"
                  key={issue.key}
                  direction="row"
                  spacing={1.5}
                  sx={{ alignItems: 'center', py: 1 }}
                >
                  <Typography variant="overline" sx={{ color: 'text.secondary', fontWeight: 700, minWidth: 84 }}>
                    {issue.key}
                  </Typography>
                  <Typography variant="body2" noWrap sx={{ flexGrow: 1 }}>{issue.title}</Typography>
                  <Typography variant="body2" color="text.secondary">{issue.storyPoints ?? '—'}</Typography>
                  {target && (
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => void run('add', { sprintId: target.id, issueKey: issue.key })}
                    >
                      Add
                    </Button>
                  )}
                </Stack>
              ))}
            </Stack>
          </Paper>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Paper sx={{ p: 2.5, height: '100%' }}>
            <Typography variant="h2">Planned sprints</Typography>
            {planned.length === 0 && (
              <Typography variant="body2" color="text.secondary">No planned sprints.</Typography>
            )}

            {planned.length > 0 && (
              <>
                <FormControl size="small" fullWidth sx={{ my: 2 }}>
                  <InputLabel id="select-sprint-label">Planning into</InputLabel>
                  <Select
                    labelId="select-sprint-label"
                    id="select-sprint"
                    label="Planning into"
                    value={target?.id ?? ''}
                    onChange={(e) => setSelected(e.target.value)}
                  >
                    {planned.map((s: Sprint) => (
                      <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>
                    ))}
                  </Select>
                </FormControl>

                {target && (
                  <>
                    <Typography variant="body2" color="text.secondary">
                      {target.issueCount} issues ·{' '}
                      {target.issues.reduce((total, i) => total + (i.storyPoints ?? 0), 0)} planned points
                      {target.unestimatedCount > 0 && ` · ${target.unestimatedCount} issue not estimated`}
                    </Typography>

                    <Stack component="ul" divider={<Divider />} sx={{ listStyle: 'none', m: 0, mb: 2, p: 0 }}>
                      {target.issues.map((issue) => (
                        <Stack
                          component="li"
                          key={issue.key}
                          direction="row"
                          spacing={1.5}
                          sx={{ alignItems: 'center', py: 1 }}
                        >
                          <Typography variant="overline" sx={{ color: 'text.secondary', fontWeight: 700, minWidth: 84 }}>
                            {issue.key}
                          </Typography>
                          <Typography variant="body2" noWrap sx={{ flexGrow: 1 }}>{issue.title}</Typography>
                          <Typography variant="body2" color="text.secondary">{issue.storyPoints ?? '—'}</Typography>
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => void run('remove', { sprintId: target.id, issueKey: issue.key })}
                          >
                            Remove
                          </Button>
                        </Stack>
                      ))}
                    </Stack>

                    <Button onClick={() => void run('start', { sprintId: target.id })}>Start sprint</Button>
                  </>
                )}
              </>
            )}
          </Paper>
        </Grid>
      </Grid>

      {closed.length > 0 && (
        <Paper sx={{ mt: 3, p: 2.5 }}>
          <Typography variant="h2" sx={{ mb: 2 }}>History</Typography>
          <TableContainer>
            <Table className="backlog">
              <TableHead>
                <TableRow>
                  <TableCell>Sprint</TableCell>
                  <TableCell>Dates</TableCell>
                  <TableCell>Committed</TableCell>
                  <TableCell>Completed</TableCell>
                  <TableCell>Report</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {closed.map((sprint: Sprint) => (
                  <TableRow key={sprint.id} hover>
                    <TableCell>{sprint.name}</TableCell>
                    <TableCell>{sprint.startDate} to {sprint.endDate}</TableCell>
                    <TableCell>{sprint.committedPoints ?? '—'}</TableCell>
                    <TableCell>{sprint.completedPoints ?? '—'}</TableCell>
                    <TableCell>
                      <Box component={RouterLink} to={`/sprints/${sprint.id}/report`} sx={{ color: 'primary.main' }}>
                        Report
                      </Box>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}
    </Box>
  );
}
