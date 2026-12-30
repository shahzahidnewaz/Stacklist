import { Bug, CheckSquare, SquareCheckBig } from 'lucide-react';
import { PRIORITY_LABELS, STATUS_LABELS, TYPE_LABELS, type IssueStatus, type IssueType, type Priority } from '../api/types';
import { Badge } from './ui/badge';

const TYPE_COLOURS: Record<IssueType, string> = {
  STORY: 'text-emerald-600 dark:text-emerald-400',
  TASK: 'text-sky-600 dark:text-sky-400',
  BUG: 'text-rose-600 dark:text-rose-400',
};

export function IssueTypeIcon({ type }: { type: IssueType }) {
  const className = `size-4 shrink-0 ${TYPE_COLOURS[type]}`;

  return (
    <span title={TYPE_LABELS[type]} className="inline-flex shrink-0">
      {type === 'STORY' && <CheckSquare className={className} aria-hidden />}
      {type === 'TASK' && <SquareCheckBig className={className} aria-hidden />}
      {type === 'BUG' && <Bug className={className} aria-hidden />}
    </span>
  );
}

const STATUS_CLASS: Record<IssueStatus, string> = {
  TODO: 'bg-muted text-muted-foreground',
  IN_PROGRESS: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  IN_REVIEW: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
  DONE: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
};

export function StatusLozenge({ status }: { status: IssueStatus }) {
  return (
    <Badge className={`rounded-sm border-transparent uppercase ${STATUS_CLASS[status]}`}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

const PRIORITY_CLASS: Record<string, string> = {
  CRITICAL: 'text-rose-600 dark:text-rose-400',
  HIGH: 'text-orange-600 dark:text-orange-400',
  MEDIUM: 'text-amber-600 dark:text-amber-400',
  LOW: 'text-emerald-600 dark:text-emerald-400',
};

export function PriorityIcon({ priority }: { priority: Priority }) {
  return (
    <span title={PRIORITY_LABELS[priority] ?? priority} className="inline-flex shrink-0 items-center">
      <svg
        viewBox="0 0 16 16"
        aria-hidden
        className={`size-3.5 ${PRIORITY_CLASS[priority] ?? 'text-muted-foreground'}`}
      >
        <path d="M8 2.5l5.5 10.5h-11z" fill="currentColor" />
      </svg>
    </span>
  );
}
