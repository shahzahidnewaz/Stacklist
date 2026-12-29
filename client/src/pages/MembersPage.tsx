import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useProject, useUpdateMemberFunction } from '../api/hooks';
import type { MemberFunction, ProjectMember } from '../api/types';

export function MembersPage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const updateFunction = useUpdateMemberFunction(key ?? '');
  const [error, setError] = useState<string | null>(null);

  if (project.isLoading) return <main className="members"><p>Loading…</p></main>;
  if (project.error || !project.data) {
    return (
      <main className="members">
        <p className="error">No project with the key {key}.</p>
        <Link to="/projects">Back to projects</Link>
      </main>
    );
  }

  async function change(member: ProjectMember, value: MemberFunction) {
    setError(null);
    try {
      await updateFunction.mutateAsync({ userId: member.id, memberFunction: value });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not change the member function.',
      );
    }
  }

  return (
    <main className="members">
      <header>
        <div>
          <Link to={`/projects/${key}`} className="back">{key}</Link>
          <h1>Members</h1>
          <p className="description">
            A QA member may send an issue back from In Review or verify it as Done.
            Everyone else is a Developer.
          </p>
        </div>
      </header>

      {error && <p role="alert" className="error">{error}</p>}

      <table className="backlog">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Email</th>
            <th scope="col">System role</th>
            <th scope="col">Function</th>
          </tr>
        </thead>
        <tbody>
          {project.data.members.map((member) => (
            <tr key={member.id}>
              <td>{member.fullName}</td>
              <td>{member.email}</td>
              <td>{member.role}</td>
              <td>
                <label htmlFor={`fn-${member.id}`} className="sr-only">
                  Function for {member.fullName}
                </label>
                <select
                  id={`fn-${member.id}`}
                  value={member.function}
                  onChange={(e) => void change(member, e.target.value as MemberFunction)}
                  disabled={member.id === project.data?.manager.id || updateFunction.isPending}
                >
                  <option value="DEVELOPER">Developer</option>
                  <option value="QA">QA</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
