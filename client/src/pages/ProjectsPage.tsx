import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useProjects } from '../api/hooks';
import type { Project } from '../api/types';

export function ProjectsPage() {
  const [includeArchived, setIncludeArchived] = useState(false);
  const { data, isLoading, error } = useProjects(includeArchived);

  return (
    <main className="projects">
      <header>
        <h1>Projects</h1>
        <Link to="/dashboard" className="button-link">Dashboard</Link>
        <label className="inline">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
          />
          Show archived
        </label>
      </header>

      {isLoading && <p>Loading…</p>}
      {error && <p className="error">Could not load projects.</p>}

      {data && data.items.length === 0 && <p>You are not a member of any project yet.</p>}

      {data && data.items.length > 0 && (
        <ul className="project-list">
          {data.items.map((project: Project) => (
            <li key={project.key}>
              <Link to={`/projects/${project.key}`} className="project-row">
                <span className="key">{project.key}</span>
                <span className="name">{project.name}</span>
                {project.isArchived && <span className="badge archived">Archived</span>}
                <span className="meta">{project.members.length} members</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
