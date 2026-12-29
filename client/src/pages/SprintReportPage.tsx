import { useNavigate, useParams } from 'react-router-dom';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useBurndown, useSprintReport } from '../api/hooks';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';

const AXIS = '#8493ab';

export function SprintReportPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const report = useSprintReport(id);
  const burndown = useBurndown(id);

  if (report.isLoading) {
    return (
      <main className="p-6">
        <Skeleton className="mb-4 h-9 w-72" />
        <Skeleton className="h-32 w-full" />
      </main>
    );
  }

  if (report.error || !report.data) {
    return (
      <main className="p-6">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No sprint with that id.</AlertDescription>
        </Alert>
        <Button variant="outline" onClick={() => navigate('/projects')}>
          Back to projects
        </Button>
      </main>
    );
  }

  const data = report.data;
  const chart = burndown.data;

  const series =
    chart?.series.map((point, index) => ({
      day: `Day ${point.day}`,
      date: point.date,
      remaining: point.remainingPoints,
      ideal: Math.round((chart.ideal[index]?.remainingPoints ?? 0) * 100) / 100,
    })) ?? [];

  const stats = [
    { label: 'Committed', value: data.committedPoints },
    { label: 'Completed', value: data.completedPoints },
    { label: 'Completion', value: `${data.completionPercent}%` },
    { label: 'Issues done', value: data.issuesCompleted },
    { label: 'Not done', value: data.issuesNotCompleted },
    { label: 'Added after start', value: data.issuesAddedAfterStart },
  ];

  return (
    <main className="p-6">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{data.sprint.name}</h1>
          {data.sprint.goal && (
            <p className="mt-1 text-sm text-muted-foreground">{data.sprint.goal}</p>
          )}
          <p className="mt-0.5 text-sm text-muted-foreground">
            {data.sprint.startDate} to {data.sprint.endDate}
          </p>
        </div>
        <Button variant="outline" onClick={() => navigate(-1)}>
          Back
        </Button>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardContent>
              <p className="text-3xl font-semibold tabular-nums">{stat.value}</p>
              <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                {stat.label}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Burndown</CardTitle>
        </CardHeader>
        <CardContent>
          {!chart && <p className="text-sm text-muted-foreground">Loading chart…</p>}

          {chart && (
            <div role="img" aria-label={`Burndown for ${chart.sprint.name}`} className="h-64 w-full">
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={series} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="day" tick={{ fontSize: 12, fill: AXIS }} />
                  <YAxis tick={{ fontSize: 12, fill: AXIS }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--popover)',
                      border: '1px solid var(--border)',
                      borderRadius: 6,
                      color: 'var(--popover-foreground)',
                    }}
                    formatter={(value: number, name: string) => [`${value} points`, name]}
                    labelFormatter={(label: string, payload) =>
                      payload?.[0]?.payload?.date ? `${label} (${payload[0].payload.date})` : label
                    }
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="ideal"
                    name="Ideal"
                    stroke={AXIS}
                    strokeDasharray="4 4"
                    dot={false}
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="remaining"
                    name="Remaining"
                    stroke="var(--primary)"
                    strokeWidth={2.5}
                    dot={{ r: 2.5 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {chart && (
            <p className="mt-4 text-sm text-muted-foreground">
              {chart.totalDays} days · {chart.sprint.committedPoints} points planned at start.
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
