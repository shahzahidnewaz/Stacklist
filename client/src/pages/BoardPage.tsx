import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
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
  Chip,
  FormControl,
  InputLabel,
  Paper,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useBoard } from '../api/hooks';
import {
  ALLOWED_TRANSITIONS,
  STATUS_LABELS,
  TYPE_LABELS,
  type BoardCard,
  type BoardColumn,
  type IssueStatus,
} from '../api/types';
import { IssueTypeIcon, PriorityIcon } from '../components/IssueBadges';

function Card({
  card,
  onMove,
  disabled,
}: {
  card: BoardCard;
  onMove: (card: BoardCard, to: IssueStatus) => void;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: card.key,
    data: { card },
  });

  const destinations = ALLOWED_TRANSITIONS[card.status];

  return (
    <Box
      component="li"
      ref={setNodeRef}
      className={`card${isDragging ? ' dragging' : ''}`}
      data-key={card.key}
      aria-label={`${card.key} ${card.title}, ${STATUS_LABELS[card.status]}`}
      {...listeners}
      sx={{
        bgcolor: 'background.paper',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 1,
        cursor: 'grab',
        listStyle: 'none',
        opacity: isDragging ? 0.4 : 1,
        p: 1.25,
        transition: 'box-shadow 0.1s ease-in-out',
        '&:hover': { boxShadow: 3 },
      }}
    >
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
          <IssueTypeIcon type={card.type} />
          <Typography
            component={RouterLink}
            to={`/issues/${card.key}`}
            variant="overline"
            sx={{ color: 'text.secondary', fontWeight: 700, lineHeight: 1.2 }}
          >
            {card.key}
          </Typography>
        </Stack>
        <Typography variant="caption" color="text.secondary">
          {card.storyPoints ?? '—'}
        </Typography>
      </Stack>

      <Typography variant="body2" sx={{ mb: 1 }}>
        {card.title}
      </Typography>

      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
        <PriorityIcon priority={card.priority} />
        <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto !important' }}>
          {card.assignee?.fullName ?? 'Unassigned'}
        </Typography>
      </Stack>

      <Button
        size="small"
        variant="text"
        ref={setActivatorNodeRef}
        {...attributes}
        sx={{ color: 'text.secondary', fontSize: '0.6875rem', mt: 0.75, p: 0.25 }}
      >
        Drag {card.key}
      </Button>

      <Box role="group" aria-label={`Move ${card.key}`} sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.75 }}>
        {destinations.map((to) => (
          <Button
            key={to}
            size="small"
            variant="outlined"
            disabled={disabled}
            onClick={() => onMove(card, to)}
            sx={{ fontSize: '0.6875rem', py: 0.25, px: 0.75, minWidth: 0 }}
          >
            <Box component="span" aria-hidden="true" sx={{ mr: 0.5 }}>→</Box>
            {STATUS_LABELS[to]}
            <Box component="span" sx={{ border: 0, clip: 'rect(0 0 0 0)', height: 1, m: -1, overflow: 'hidden', p: 0, position: 'absolute', width: 1 }}>
              Move {card.key} to {STATUS_LABELS[to]}
            </Box>
          </Button>
        ))}
      </Box>
    </Box>
  );
}

function Column({
  column,
  onMove,
  disabled,
}: {
  column: BoardColumn;
  onMove: (card: BoardCard, to: IssueStatus) => void;
  disabled: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: column.status,
    data: { status: column.status },
  });

  return (
    <Box
      component="section"
      ref={setNodeRef}
      aria-label={column.label}
      sx={{
        bgcolor: isOver ? 'primary.light' : '#f1f2f4',
        border: '1px solid',
        borderColor: isOver ? 'primary.main' : 'transparent',
        borderRadius: 2,
        minHeight: 224,
        p: 1,
        transition: 'background 0.1s ease-in-out',
      }}
    >
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1, px: 0.75 }}>
        <Typography variant="subtitle2" color="text.secondary" sx={{ textTransform: 'uppercase' }}>
          {column.label}
        </Typography>
        <Chip label={column.cards.length} size="small" sx={{ height: 18, minWidth: 24 }} />
      </Stack>

      <Box component="ul" sx={{ display: 'flex', flexDirection: 'column', gap: 1, listStyle: 'none', m: 0, p: 0 }}>
        {column.cards.map((card) => (
          <Card key={card.key} card={card} onMove={onMove} disabled={disabled} />
        ))}
      </Box>

      {column.cards.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ p: 0.75 }}>
          No cards
        </Typography>
      )}
    </Box>
  );
}

export function BoardPage() {
  const { key } = useParams<{ key: string }>();
  const [assignee, setAssignee] = useState('');
  const [type, setType] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<BoardCard | null>(null);
  const [reapply, setReapply] = useState<{ key: string; to: IssueStatus; version: number } | null>(null);
  const [pending, setPending] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  const filters: Record<string, string | undefined> = {};
  if (assignee) filters.assignee = assignee;
  if (type) filters.type = type;

  const board = useBoard(key, filters);

  if (board.isLoading) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <Typography color="text.secondary">Loading board…</Typography>
      </Box>
    );
  }

  if (board.error || !board.data) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <Alert severity="error">No project with the key {key}.</Alert>
      </Box>
    );
  }

  if (!board.data.sprint) {
    return (
      <Box component="main" sx={{ p: 3 }}>
        <Typography variant="h1" sx={{ mb: 2 }}>Board</Typography>
        <Alert severity="info">
          No active sprint. Plan a sprint to see the board.
        </Alert>
      </Box>
    );
  }

  const sprint = board.data.sprint;
  const columns = board.data.columns;

  async function fetchTransition(cardKey: string, to: IssueStatus, version: number) {
    const { apiRequest } = await import('../api/client');
    return apiRequest(`/issues/${cardKey}/transitions`, {
      method: 'POST',
      headers: { 'If-Match': `"${version}"` },
      body: JSON.stringify({ to }),
    });
  }

  async function move(card: BoardCard, to: IssueStatus) {
    if (card.status === to) return;
    setError(null);
    setPending(true);

    try {
      await fetchTransition(card.key, to, card.version);
      setReapply(null);
    } catch (caught) {
      if (caught instanceof ApiError && caught.problem.code === 'VERSION_CONFLICT') {
        const current = caught.problem.issue as { version: number } | undefined;
        setError('Someone else moved this card first.');
        setReapply({ key: card.key, to, version: current?.version ?? card.version + 1 });
      } else {
        setError(
          caught instanceof ApiError
            ? (caught.problem.detail ?? caught.problem.title)
            : 'The card could not be moved.',
        );
      }
    } finally {
      setPending(false);
      void board.refetch();
    }
  }

  async function reapplyMove() {
    if (!reapply) return;
    setError(null);
    setPending(true);
    try {
      await fetchTransition(reapply.key, reapply.to, reapply.version);
      setReapply(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'Re-applying failed.');
    } finally {
      setPending(false);
      void board.refetch();
    }
  }

  function handleDragStart(event: DragStartEvent) {
    setActive((event.active.data.current as { card: BoardCard } | undefined)?.card ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActive(null);
    const card = event.active.data.current as { card: BoardCard } | undefined;
    const to = event.over?.data.current as { status: IssueStatus } | undefined;
    if (card && to) void move(card.card, to.status);
  }

  return (
    <Box component="main" sx={{ p: 3 }}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{ alignItems: { md: 'flex-start' }, justifyContent: 'space-between', mb: 3 }}
      >
        <Box>
          <Typography variant="h1">{sprint.name}</Typography>
          <Typography variant="body2" color="text.secondary">
            {sprint.startDate} to {sprint.endDate} · committed {sprint.committedPoints ?? '—'} points
            {sprint.scopeAddedPoints > 0 && ` · +${sprint.scopeAddedPoints} added after start`}
          </Typography>
        </Box>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel shrink htmlFor="filter-assignee">Assignee</InputLabel>
            <Select
              native
              id="filter-assignee"
              label="Assignee"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            >
              <option value="">Everyone</option>
              <option value="me">Assigned to me</option>
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel shrink htmlFor="filter-type">Type</InputLabel>
            <Select
              native
              id="filter-type"
              label="Type"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">All types</option>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </FormControl>
        </Stack>
      </Stack>

      {error && (
        <Alert
          severity="warning"
          action={
            reapply ? (
              <Button color="inherit" size="small" onClick={() => void reapplyMove()}>
                Re-apply my move
              </Button>
            ) : undefined
          }
          sx={{ mb: 2 }}
        >
          {error}
        </Alert>
      )}

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <Box
          sx={{
            display: 'grid',
            gap: 1.5,
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' },
            alignItems: 'start',
          }}
        >
          {columns.map((column) => (
            <Column key={column.status} column={column} onMove={move} disabled={pending} />
          ))}
        </Box>

        <DragOverlay>
          {active && (
            <Paper className="card overlay" data-key={active.key} sx={{ p: 1.25, boxShadow: 6, width: 260 }}>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mb: 0.75 }}>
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
    </Box>
  );
}
