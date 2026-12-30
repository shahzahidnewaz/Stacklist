import { Bug, CheckSquare, SquareCheckBig } from 'lucide-react';
import { PRIORITY_LABELS, STATUS_LABELS, TYPE_LABELS, type IssueStatus, type IssueType, type Priority } from '../api/types';
import { Badge } from './ui/badge';

const TYPE_COLOURS: Record<IssueType, string> = {
  STORY: 'text-emerald-600 dark:text-emerald-400',
  TASK: 'text-sky-600 dark:text-sky-400',
  BUG: 'text-rose-600 dark:text-rose-400',
};

export function IssueTypeIcon({ type, className = '' }: { type: IssueType; className?: string }) {
  const iconClass = `size-4 shrink-0 ${TYPE_COLOURS[type]} ${className}`;

  return (
    <span title={TYPE_LABELS[type]} className="inline-flex shrink-0">
      {type === 'STORY' && <CheckSquare className={iconClass} aria-hidden />}
      {type === 'TASK' && <SquareCheckBig className={iconClass} aria-hidden />}
      {type === 'BUG' && <Bug className={iconClass} aria-hidden />}
    </span>
  );
}

const STATUS_CLASS: Record<IssueStatus, string> = {
  TODO: 'status-lozenge-todo',
  IN_PROGRESS: 'status-lozenge-in_progress',
  IN_REVIEW: 'status-lozenge-in_review',
  DONE: 'status-lozenge-done',
};

export function StatusLozenge({ status, className = '' }: { status: IssueStatus; className?: string }) {
  return (
    <Badge
      className={`h-5 rounded-[3px] border-transparent px-1.5 text-[11px] font-bold tracking-wide uppercase ${STATUS_CLASS[status]} ${className}`}
    >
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
