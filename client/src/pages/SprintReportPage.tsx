import { Link, useNavigate, useParams } from 'react-router-dom';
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

  const width = 640;
  const height = 220;
  const padding = 32;
  const maxPoints = Math.max(chart?.sprint.committedPoints ?? 0, 1);
  const plotW = width - padding * 2;
  const plotH = height - padding * 2;

  const xFor = (day: number) =>
    padding + (chart && chart.totalDays > 1 ? (day / (chart.totalDays - 1)) * plotW : 0);
  const yFor = (points: number) => padding + plotH - (points / maxPoints) * plotH;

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
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Burndown for ${chart.sprint.name}`}
            className="burndown-chart"
          >
            <line x1={padding} y1={padding + plotH} x2={padding + plotW} y2={padding + plotH} className="axis" />
            <line x1={padding} y1={padding} x2={padding} y2={padding + plotH} className="axis" />

            <polyline
              className="ideal"
              fill="none"
              points={chart.ideal.map((p) => `${xFor(p.day)},${yFor(p.remainingPoints)}`).join(' ')}
            />
            <polyline
              className="remaining"
              fill="none"
              points={chart.series.map((p) => `${xFor(p.day)},${yFor(p.remainingPoints)}`).join(' ')}
            />

            {chart.series.map((p) => (
              <circle key={p.day} cx={xFor(p.day)} cy={yFor(p.remainingPoints)} r="2.5" className="dot">
                <title>{`Day ${p.day}: ${p.remainingPoints} remaining`}</title>
              </circle>
            ))}

            <text x={padding} y={padding - 8} className="axis-label">{maxPoints}</text>
            <text x={padding} y={padding + plotH + 16} className="axis-label">0</text>
            <text x={padding + plotW} y={padding + plotH + 16} className="axis-label" textAnchor="end">
              day {chart.totalDays - 1}
            </text>
          </svg>
        )}
        {chart && (
          <p className="legend">
            <span className="legend-item ideal-swatch" /> Ideal
            <span className="legend-item remaining-swatch" /> Remaining
          </p>
        )}
      </section>
    </main>
  );
}
