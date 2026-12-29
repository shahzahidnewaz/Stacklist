import BugReportIcon from '@mui/icons-material/BugReport';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import TaskAltIcon from '@mui/icons-material/TaskAlt';
import { Box, Chip } from '@mui/material';
import { STATUS_LABELS, TYPE_LABELS, type IssueStatus, type IssueType } from '../api/types';

const TYPE_COLOURS: Record<IssueType, string> = {
  STORY: '#36b37e',
  TASK: '#2684ff',
  BUG: '#e54937',
};

export function IssueTypeIcon({ type }: { type: IssueType }) {
  const common = { 'aria-hidden': true, sx: { color: TYPE_COLOURS[type], fontSize: 18 } };

  return (
    <Box component="span" title={TYPE_LABELS[type]} sx={{ display: 'inline-flex', flex: 'none' }}>
      {type === 'STORY' && <CheckBoxIcon {...common} />}
      {type === 'TASK' && <TaskAltIcon {...common} />}
      {type === 'BUG' && <BugReportIcon {...common} />}
    </Box>
  );
}

const STATUS_COLOURS: Record<IssueStatus, { bg: string; fg: string }> = {
  TO_DO: { bg: '#f1f2f4', fg: '#44546f' },
  IN_PROGRESS: { bg: '#deebff', fg: '#0055cc' },
  IN_REVIEW: { bg: '#eae6ff', fg: '#5e4db2' },
  DONE: { bg: '#dcfff1', fg: '#1f845a' },
};

export function StatusLozenge({ status }: { status: IssueStatus }) {
  const colour = STATUS_COLOURS[status];

  return (
    <Chip
      label={STATUS_LABELS[status]}
      size="small"
      sx={{
        bgcolor: colour.bg,
        borderRadius: 1,
        color: colour.fg,
        fontSize: '0.6875rem',
        fontWeight: 700,
        height: 20,
        letterSpacing: '0.02em',
        textTransform: 'uppercase',
      }}
    />
  );
}

const PRIORITY_COLOURS: Record<string, string> = {
  LOWEST: '#2684ff',
  LOW: '#36b37e',
  MEDIUM: '#ffab00',
  HIGH: '#ff8b00',
  HIGHEST: '#e54937',
};

export function PriorityIcon({ priority }: { priority: string }) {
  return (
    <Box
      component="span"
      title={priority}
      sx={{ display: 'inline-flex', flex: 'none', alignItems: 'center' }}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" width={14} height={14}>
        <path d="M8 2.5l5.5 10.5h-11z" fill={PRIORITY_COLOURS[priority] ?? '#626f86'} />
      </svg>
    </Box>
  );
}
