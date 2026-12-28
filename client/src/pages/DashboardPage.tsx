import { useState } from 'react';
import { useDashboard } from '../api/hooks';
import { STATUS_LABELS, TYPE_LABELS, type IssueStatus } from '../api/types';

function Tally({ title, data }: { title: string; data: Record<string, number> }) {
  const entries = Object.entries(data);

  return (
    <section className="widget">
      <h2>{title}</h2>
      {entries.length === 0 && <p className="empty-column">No data</p>}
      <ul className="tally">
        {entries.map(([key, count]) => (
          <li key={key}>
            <span>{STATUS_LABELS[key as IssueStatus] ?? TYPE_LABELS[key as keyof typeof TYPE_LABELS] ?? key}</span>
            <span className="points">{count}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DashboardPage() {
  const [project, setProject] = useState('');
  const [type, setType] = useState('');
  const [member, setMember] = useState('');

  const filters: Record<string, string | undefined> = {};
  if (project) filters.project = project;
  if (type) filters.type = type;
  if (member) filters.member = member;

  const { data, isLoading, error } = useDashboard(filters);

  if (isLoading) return <main className="dashboard"><p>Loading dashboard…</p></main>;
  if (error || !data) {
    return (
      <main className="dashboard">
        <p className="error">The dashboard is available to project managers and administrators.</p>
      </main>
    );
  }

  const maxHistory = Math.max(...data.sprintHistory.map((s) => s.committedPoints), 1);

  return (
    <main className="dashboard">
      <header>
        <h1>Dashboard</h1>
        <div className="filters">
          <label htmlFor="dash-project">
            Project
            <select id="dash-project" value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">All projects</option>
              {data.activeProjects.map((p) => (
                <option key={p.key} value={p.key}>{p.key}</option>
              ))}
            </select>
          </label>

          <label htmlFor="dash-type">
            Type
            <select id="dash-type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All types</option>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>

          <label htmlFor="dash-member">
            Member
            <select id="dash-member" value={member} onChange={(e) => setMember(e.target.value)}>
              <option value="">Everyone</option>
              <option value="me">Assigned to me</option>
            </select>
          </label>
        </div>
      </header>

      <section className="summary">
        <div className="stat"><span className="stat-value">{data.totals.issues}</span><span>Issues</span></div>
        <div className="stat"><span className="stat-value">{data.totals.openIssues}</span><span>Open</span></div>
        <div className="stat"><span className="stat-value">{data.completedPoints}</span><span>Completed points</span></div>
        <div className="stat"><span className="stat-value">{data.remainingPoints}</span><span>Remaining points</span></div>
      </section>

      <div className="widgets">
        <Tally title="Issues by project" data={Object.fromEntries(data.issuesByProject.map((p) => [p.key, p.count]))} />
        <Tally title="Issues by type" data={data.issuesByType} />
        <Tally title="Issues by priority" data={data.issuesByPriority} />
        <Tally title="Issues by status" data={data.issuesByStatus} />
        <Tally title="Bugs by severity" data={data.bugsBySeverity} />
        <Tally title="Bugs by status" data={data.bugsByStatus} />
      </div>

      <section className="widget">
        <h2>Active sprint progress</h2>
        {data.activeSprintProgress.length === 0 && <p className="empty-column">No active sprints</p>}
        {data.activeSprintProgress.map((sprint) => {
          const percent = sprint.totalPoints > 0 ? Math.round((sprint.completedPoints / sprint.totalPoints) * 100) : 0;
          return (
            <div key={sprint.sprintId} className="progress-row">
              <span className="progress-name">{sprint.name}</span>
              <div className="progress-track" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                <div className="progress-fill" style={{ width: `${percent}%` }} />
              </div>
              <span className="points">{sprint.completedPoints}/{sprint.totalPoints}</span>
            </div>
          );
        })}
      </section>

      <section className="widget">
        <h2>Sprint completion history</h2>
        {data.sprintHistory.length === 0 && <p className="empty-column">No closed sprints</p>}
        {data.sprintHistory.map((sprint) => (
          <div key={sprint.sprintId} className="progress-row">
            <span className="progress-name">{sprint.name}</span>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${Math.round((sprint.committedPoints / maxHistory) * 100)}%` }}
              />
            </div>
            <span className="points">{sprint.completionPercent}%</span>
          </div>
        ))}
      </section>

      <section className="widget">
        <h2>Workload per member</h2>
        <table className="backlog">
          <thead>
            <tr>
              <th scope="col">Member</th>
              <th scope="col">Open issues</th>
              <th scope="col">Open points</th>
              <th scope="col">By status</th>
            </tr>
          </thead>
          <tbody>
            {data.workload.members.map((row) => (
              <tr key={row.user.id}>
                <td>{row.user.fullName}</td>
                <td>{row.openIssues}</td>
                <td>{row.openPoints}</td>
                <td>
                  {Object.entries(row.byStatus)
                    .map(([status, count]) => `${STATUS_LABELS[status as IssueStatus] ?? status}: ${count}`)
                    .join(', ') || '—'}
                </td>
              </tr>
            ))}
            {data.workload.unassigned.openIssues > 0 && (
              <tr>
                <td>Unassigned</td>
                <td>{data.workload.unassigned.openIssues}</td>
                <td>{data.workload.unassigned.openPoints}</td>
                <td>—</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}
