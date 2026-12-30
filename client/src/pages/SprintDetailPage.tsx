import { useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useBurndown, useSprint, useSprintActions, useSprintReport } from '../api/hooks';
import { STATUS_LABELS, type IssueStatus } from '../api/types';
import { IssueTypeIcon, PriorityIcon } from '../components/IssueBadges';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../components/ui/table';
import { Textarea } from '../components/ui/textarea';
import { Link as RouterLink } from 'react-router-dom';
import { useEffect, useState } from 'react';

export function SprintDetailPage() {
  const { id } = useParams<{ id: string }>();
  const sprint = useSprint(id);
  const burndown = useBurndown(id);
  const report = useSprintReport(id);
  const actions = useSprintActions(sprint.data ? '' : '');

  const [well, setWell] = useState('');
  const [improve, setImprove] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!sprint.data) return;
    setWell(sprint.data.retroWell);
    setImprove(sprint.data.retroImprove);
  }, [sprint.data]);

  if (sprint.isLoading) {
    return (
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
        <Skeleton className="mb-4 h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (sprint.error || !sprint.data) {
    return (
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
        <Alert variant="destructive">
          <AlertDescription>No sprint with that id.</AlertDescription>
        </Alert>
      </main>
    );
  }

  const data = sprint.data;
  const inScope = data.issues.filter((row) => row.membership.removedAt === null);
  const carriedOut = data.issues.filter((row) => row.membership.removedAt !== null);

  async function saveRetro() {
    setError(null);
    setSaved(false);
    try {
      await actions.update.mutateAsync({ id: data.id, body: { retroWell: well, retroImprove: improve } });
      setSaved(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not save the notes.',
      );
    }
  }

  return (
    <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{data.name}</h1>
        <Badge variant="secondary" className="uppercase">{data.status}</Badge>
      </div>

      <p className="mb-4 text-sm text-muted-foreground">
        {data.startDate} to {data.endDate} · {data.dayCount} days · {data.doneCount}/{data.issueCount} done
      </p>

      {data.goal && <p className="mb-4 text-sm">Goal: {data.goal}</p>}

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Issues', value: data.issueCount },
          { label: 'Done', value: data.doneCount },
          { label: 'Unestimated', value: data.unestimatedCount },
          { label: 'Carried out', value: carriedOut.length },
        ].map((tile) => (
          <div key={tile.label} className="rounded-lg border border-border bg-card p-4">
            <p className="text-sm font-medium text-muted-foreground">{tile.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{tile.value}</p>
          </div>
        ))}
      </div>

      <Card className="mb-6 overflow-hidden">
        <CardHeader>
          <CardTitle>In this sprint</CardTitle>
        </CardHeader>
        {inScope.length === 0 ? (
          <CardContent>
            <p className="text-sm text-muted-foreground">No issues in this sprint.</p>
          </CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Key</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Points</TableHead>
                <TableHead>Assignee</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inScope.map((row) => (
                <TableRow key={row.issue.key}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <IssueTypeIcon type={row.issue.type} />
                      <RouterLink
                        to={`/issues/${row.issue.key}`}
                        className="text-sm font-semibold text-primary hover:underline"
                      >
                        {row.issue.key}
                      </RouterLink>
                    </span>
                  </TableCell>
                  <TableCell className="max-w-md truncate">{row.issue.title}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {STATUS_LABELS[row.issue.status as IssueStatus]}
                  </TableCell>
                  <TableCell>
                    <PriorityIcon priority={row.issue.priority} />
                  </TableCell>
                  <TableCell>{row.issue.storyPoints ?? '—'}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.issue.assignee?.fullName ?? 'Unassigned'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {burndown.data && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Burndown</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3 text-sm text-muted-foreground">
              Committed {burndown.data.sprint.committedPoints} issue(s) over{' '}
              {burndown.data.totalDays} days.
            </p>
            <ul className="flex list-none flex-col gap-1 p-0">
              {burndown.data.series.map((point) => (
                <li key={point.day} className="flex items-center gap-3 text-sm">
                  <span className="w-28 shrink-0 text-muted-foreground">{point.date}</span>
                  <span className="w-20 shrink-0 tabular-nums">{point.remainingPoints} left</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <span
                      className="block h-full bg-primary"
                      style={{
                        width: `${
                          burndown.data!.sprint.committedPoints > 0
                            ? (point.remainingPoints / burndown.data!.sprint.committedPoints) * 100
                            : 0
                        }%`,
                      }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {report.data && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Sprint report</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <p>Completion: {report.data.completionPercent}%</p>
            <p>Issues added after start: {report.data.issuesAddedAfterStart}</p>
            <p>Carried out when closed: {report.data.carriedOut}</p>
            <p>Unestimated: {report.data.unestimatedCount}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Retrospective</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="retro-well">What went well</Label>
            <Textarea
              id="retro-well"
              rows={3}
              value={well}
              onChange={(e) => setWell(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="retro-improve">What to improve</Label>
            <Textarea
              id="retro-improve"
              rows={3}
              value={improve}
              onChange={(e) => setImprove(e.target.value)}
            />
          </div>

          {saved && <p className="text-sm text-muted-foreground">Notes saved.</p>}

          <div>
            <Button disabled={actions.update.isPending} onClick={() => void saveRetro()}>
              {actions.update.isPending ? 'Saving…' : 'Save notes'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
