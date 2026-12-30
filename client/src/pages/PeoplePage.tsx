import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import {
  useAddMember,
  useMemberCandidates,
  useProject,
  useRemoveMember,
  useRoleCatalogue,
  useUpdateMemberRole,
} from '../api/hooks';
import type { ProjectMember } from '../api/types';
import { ProjectTabs } from '../components/ProjectTabs';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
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

const SELECT_CLASS =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30';

export function PeoplePage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const roles = useRoleCatalogue();
  const candidates = useMemberCandidates(key);
  const updateRole = useUpdateMemberRole(key ?? '');
  const addMember = useAddMember(key ?? '');
  const removeMember = useRemoveMember(key ?? '');

  const [error, setError] = useState<string | null>(null);
  const [newUserId, setNewUserId] = useState('');
  const [newRoleKey, setNewRoleKey] = useState('DEVELOPER');

  if (project.isLoading) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Skeleton className="mb-4 h-9 w-48" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (project.error || !project.data) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No project with the key {key}.</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <RouterLink to="/projects">Back to projects</RouterLink>
        </Button>
      </main>
    );
  }

  const canManage = project.data.permissions.includes('MEMBER_MANAGE');
  const roleOptions = roles.data?.items ?? [];
  const userOptions = candidates.data ?? [];
  const pending = updateRole.isPending || addMember.isPending || removeMember.isPending;

  async function changeRole(member: ProjectMember, roleKey: string) {
    setError(null);
    try {
      await updateRole.mutateAsync({ userId: member.id, roleKey });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not change the role.',
      );
    }
  }

  async function handleAdd() {
    setError(null);
    if (!newUserId.trim()) return;
    try {
      await addMember.mutateAsync({ userId: newUserId.trim(), roleKey: newRoleKey });
      setNewUserId('');
      setNewRoleKey('DEVELOPER');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not add the member.',
      );
    }
  }

  async function handleRemove(member: ProjectMember) {
    setError(null);
    try {
      await removeMember.mutateAsync(member.id);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not remove the member.',
      );
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-2">
        <h1 className="text-2xl font-semibold">
          <span className="mr-2 text-sm text-muted-foreground">{project.data.key}</span>
          Users and roles
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Each member holds one project role. The role decides what they can do here; change what a
          role grants on the Permissions tab.
        </p>
      </div>

      <ProjectTabs projectKey={key ?? ''} />

      {error && (
        <Alert variant="destructive" className="mt-4 mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {canManage && (
        <Card className="mt-4 mb-4 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="new-member-id">User</Label>
              <select
                id="new-member-id"
                className={SELECT_CLASS}
                value={newUserId}
                onChange={(e) => setNewUserId(e.target.value)}
              >
                <option value="">Choose a user…</option>
                {userOptions.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.fullName} ({user.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5 sm:w-52">
              <Label htmlFor="new-member-role">Role</Label>
              <select
                id="new-member-role"
                className={SELECT_CLASS}
                value={newRoleKey}
                onChange={(e) => setNewRoleKey(e.target.value)}
              >
                {roleOptions.map((role) => (
                  <option key={role.key} value={role.key}>{role.name}</option>
                ))}
              </select>
            </div>
            <Button disabled={pending || !newUserId} onClick={() => void handleAdd()}>
              Add member
            </Button>
          </div>
        </Card>
      )}

      <Card className="mt-4 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Site role</TableHead>
              <TableHead>Project role</TableHead>
              {canManage && <TableHead>Actions</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {project.data.members.map((member) => (
              <TableRow key={member.id}>
                <TableCell>{member.fullName}</TableCell>
                <TableCell className="text-muted-foreground">{member.email}</TableCell>
                <TableCell className="text-muted-foreground">{member.role}</TableCell>
                <TableCell>
                  {canManage && member.id !== project.data?.manager.id ? (
                    <>
                      <Label htmlFor={`role-${member.id}`} className="sr-only">
                        Project role for {member.fullName}
                      </Label>
                      <select
                        id={`role-${member.id}`}
                        className={`${SELECT_CLASS} sm:w-52`}
                        value={member.roleKey}
                        disabled={pending}
                        onChange={(e) => void changeRole(member, e.target.value)}
                      >
                        {roleOptions.map((role) => (
                          <option key={role.key} value={role.key}>{role.name}</option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <span className="text-sm">{member.roleName}</span>
                  )}
                </TableCell>
                {canManage && (
                  <TableCell>
                    {member.id === project.data?.manager.id ? (
                      <span className="text-xs text-muted-foreground">Project manager</span>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={pending}
                        onClick={() => void handleRemove(member)}
                      >
                        Remove
                      </Button>
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </main>
  );
}
