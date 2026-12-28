import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../api/client';
import { useAuth } from '../auth/AuthContext';

interface ProjectSummary {
  key: string;
  name: string;
  description: string;
}

/**
 * Authenticated shell for milestone 1. FR-PRJ-01 (project listing) arrives in the
 * next milestone; until then this confirms the session works.
 */
export function ProjectsPage() {
  const { user, logout } = useAuth();

  const { data, isLoading, error } = useQuery({
    queryKey: ['projects'],
    queryFn: () => apiRequest<{ items: ProjectSummary[] }>('/projects'),
    // The endpoint is not built yet, so a failure is expected rather than fatal.
    retry: false,
  });

  return (
    <main className="projects">
      <header>
        <h1>Projects</h1>
        <div>
          <span>{user?.fullName}</span>
          <button type="button" onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      </header>

      {isLoading && <p>Loading…</p>}
      {error && <p className="error">Project listing is not available in this build.</p>}
      {data && (
        <ul>
          {data.items.map((project) => (
            <li key={project.key}>
              <strong>{project.key}</strong> {project.name}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
