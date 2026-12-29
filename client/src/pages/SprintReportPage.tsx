import { Link, useNavigate, useParams } from 'react-router-dom';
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

export function SprintReportPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const report = useSprintReport(id);
  const burndown = useBurndown(id);

  if (report.isLoading) return <main className="sprint-report"><p>Loading report…</p></main>;
  if (report.error || !report.data) {
    return (
      <main className="sprint-report">
        <p className="error">No sprint with that id.</p>
        <Link to="/projects">Back to projects</Link>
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

  return (
    <main className="sprint-report">
      <header>
        <div>
          <button type="button" className="back" onClick={() => navigate(-1)}>Back</button>
          <h1>{data.sprint.name}</h1>
          {data.sprint.goal && <p className="description">{data.sprint.goal}</p>}
          <p className="meta">{data.sprint.startDate} to {data.sprint.endDate}</p>
        </div>
      </header>

      <section className="summary">
        <div className="stat"><span className="stat-value">{data.committedPoints}</span><span>Committed</span></div>
        <div className="stat"><span className="stat-value">{data.completedPoints}</span><span>Completed</span></div>
        <div className="stat"><span className="stat-value">{data.completionPercent}%</span><span>Completion</span></div>
        <div className="stat"><span className="stat-value">{data.issuesCompleted}</span><span>Issues done</span></div>
        <div className="stat"><span className="stat-value">{data.issuesNotCompleted}</span><span>Not done</span></div>
        <div className="stat"><span className="stat-value">{data.issuesAddedAfterStart}</span><span>Added after start</span></div>
      </section>

      <section className="widget">
        <h2>Burndown</h2>
        {!chart && <p className="empty-column">Loading chart…</p>}

        {chart && (
          <div className="burndown-chart" role="img" aria-label={`Burndown for ${chart.sprint.name}`}>
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={series} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: 'var(--muted)' }} />
                <YAxis tick={{ fontSize: 12, fill: 'var(--muted)' }} allowDecimals={false} />
                <Tooltip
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
                  stroke="var(--muted)"
                  strokeDasharray="4 4"
                  dot={false}
                  strokeWidth={1.5}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="remaining"
                  name="Remaining"
                  stroke="var(--accent)"
                  strokeWidth={2.5}
                  dot={{ r: 2.5 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {chart && (
          <p className="meta">
            {chart.totalDays} days · {chart.sprint.committedPoints} points planned at start.
          </p>
        )}
      </section>
    </main>
  );
}
