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
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControl,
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
import { useBacklog, useCreateIssue, useProject, useRankIssue } from '../api/hooks';
import { STORY_POINTS, TYPE_LABELS, type Issue, type IssueType } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { IssueTypeIcon, StatusLozenge } from '../components/IssueBadges';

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
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: issue.key,
    data: { issue },
    disabled: !canRank,
  });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: issue.key,
    data: { issue },
    disabled: !canRank,
  });

  return (
    <TableRow
      ref={(element: HTMLTableRowElement | null) => {
        setNodeRef(element);
        setDropRef(element);
      }}
      hover
      data-key={issue.key}
      sx={{
        opacity: isDragging ? 0.4 : 1,
        bgcolor: isOver ? 'primary.light' : undefined,
      }}
    >
      <TableCell>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <IssueTypeIcon type={issue.type} />
          <Box
            component={RouterLink}
            to={`/issues/${issue.key}`}
            sx={{ color: 'primary.main', fontSize: '0.8125rem', fontWeight: 600 }}
          >
            {issue.key}
          </Box>
        </Stack>
      </TableCell>
      <TableCell>{issue.title}</TableCell>
      <TableCell><StatusLozenge status={issue.status} /></TableCell>
      <TableCell>{issue.storyPoints ?? '—'}</TableCell>
      <TableCell>{issue.assignee?.fullName ?? 'Unassigned'}</TableCell>

      {canRank && (
        <TableCell>
          <Box role="group" aria-label={`Rank ${issue.key}`} sx={{ display: 'flex', gap: 0.5 }}>
            <Button
              size="small"
              variant="text"
              ref={setActivatorNodeRef}
              {...listeners}
              {...attributes}
              sx={{ color: 'text.secondary', fontSize: '0.6875rem', minWidth: 0, px: 0.75 }}
            >
              Drag {issue.key}
            </Button>
            <Button
              size="small"
              variant="outlined"
              disabled={pending || !previousKey}
              onClick={() => previousKey && onRank({ issueKey: issue.key, beforeKey: previousKey })}
              sx={{ minWidth: 0, px: 1 }}
            >
              <Box component="span" aria-hidden="true">↑</Box>
              <Box component="span" sx={{ border: 0, clip: 'rect(0 0 0 0)', height: 1, m: -1, overflow: 'hidden', p: 0, position: 'absolute', width: 1 }}>
                Move {issue.key} above {previousKey ?? 'the first issue'}
              </Box>
            </Button>
            <Button
              size="small"
              variant="outlined"
              disabled={pending || !nextKey}
              onClick={() => nextKey && onRank({ issueKey: issue.key, afterKey: nextKey })}
              sx={{ minWidth: 0, px: 1 }}
            >
              <Box component="span" aria-hidden="true">↓</Box>
              <Box component="span" sx={{ border: 0, clip: 'rect(0 0 0 0)', height: 1, m: -1, overflow: 'hidden', p: 0, position: 'absolute', width: 1 }}>
                Move {issue.key} below {nextKey ?? 'the last issue'}
              </Box>
            </Button>
          </Box>
        </TableCell>
      )}
    </TableRow>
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
        <Alert severity="error">No project with the key {key}.</Alert>
      </Box>
    );
  }

  const items = backlog.data?.items ?? [];

  return (
    <Box component="main" sx={{ maxWidth: 1152, mx: 'auto', p: 3 }}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{ alignItems: { sm: 'flex-start' }, justifyContent: 'space-between', mb: 3 }}
      >
        <Box>
          <Typography variant="h1">
            <Box component="span" sx={{ color: 'text.secondary', fontSize: '0.875rem', mr: 1 }}>
              {project.data.key}
            </Box>
            {project.data.name}
          </Typography>
          {project.data.description && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {project.data.description}
            </Typography>
          )}
        </Box>

        <Stack direction="row" spacing={1}>
          <Button component={RouterLink} to={`/projects/${key}/members`} variant="outlined">
            Members
          </Button>
          <Button component={RouterLink} to={`/projects/${key}/board`} variant="outlined">
            Board
          </Button>
          <Button onClick={() => setOpen((value) => !value)}>
            {open ? 'Cancel' : 'New issue'}
          </Button>
        </Stack>
      </Stack>

      {open && (
        <Paper component="form" onSubmit={handleCreate} sx={{ mb: 3, p: 2.5 }}>
          <Stack spacing={2}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel id="issue-type-label">Type</InputLabel>
                <Select
                  labelId="issue-type-label"
                  id="issue-type"
                  label="Type"
                  value={type}
                  onChange={(e) => setType(e.target.value as IssueType)}
                >
                  {Object.entries(TYPE_LABELS).map(([value, label]) => (
                    <MenuItem key={value} value={value}>{label}</MenuItem>
                  ))}
                </Select>
              </FormControl>

              <TextField
                id="issue-title"
                label="Title"
                size="small"
                fullWidth
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                slotProps={{ htmlInput: { maxLength: 200 } }}
              />

              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel id="issue-points-label">Story points</InputLabel>
                <Select
                  labelId="issue-points-label"
                  id="issue-points"
                  label="Story points"
                  value={storyPoints}
                  onChange={(e) => setStoryPoints(e.target.value)}
                >
                  <MenuItem value="">Unestimated</MenuItem>
                  {STORY_POINTS.map((points) => (
                    <MenuItem key={points} value={String(points)}>{points}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Stack>

            {formError && <Alert severity="error">{formError}</Alert>}

            <Box>
              <Button type="submit" disabled={createIssue.isPending}>
                {createIssue.isPending ? 'Creating…' : 'Create issue'}
              </Button>
            </Box>
          </Stack>
        </Paper>
      )}

      <Typography variant="h2" sx={{ mb: 1.5 }}>
        Backlog{' '}
        <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>
          {backlog.data?.total ?? 0}
        </Box>
      </Typography>

      {backlog.isLoading && <CircularProgress size={24} />}

      {backlog.data && backlog.data.items.length === 0 && (
        <Typography color="text.secondary">The backlog is empty.</Typography>
      )}

      {rankError && <Alert severity="error" sx={{ mb: 2 }}>{rankError}</Alert>}

      {items.length > 0 && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <TableContainer component={Paper}>
            <Table className="backlog">
              <TableHead>
                <TableRow>
                  <TableCell>Key</TableCell>
                  <TableCell>Title</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Points</TableCell>
                  <TableCell>Assignee</TableCell>
                  {canRank && <TableCell>Rank</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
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
              </TableBody>
            </Table>
          </TableContainer>

          <DragOverlay>
            {active && (
              <Paper className="card overlay" data-key={active.key} sx={{ boxShadow: 6, p: 1.25, width: 300 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <IssueTypeIcon type={active.type} />
                  <Typography variant="overline" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                    {active.key}
                  </Typography>
                </Stack>
                <Typography variant="body2">{active.title}</Typography>
              </Paper>
            )}
          </DragOverlay>
        </DndContext>
      )}
    </Box>
  );
}
