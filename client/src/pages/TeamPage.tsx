import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import {
  useInvitationActions,
  useMemberActions,
  useProject,
  useProjectInvitations,
  useProjectMembers,
} from '../api/hooks';
import type { ProjectRole } from '../api/types';
import { ProjectHeader } from '../components/ProjectHeader';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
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
  'h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-sm outline-none transition-colors hover:border-foreground/30 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30';

export function TeamPage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const members = useProjectMembers(key);
  const invitations = useProjectInvitations(key);
  const memberActions = useMemberActions(key ?? '');
  const inviteActions = useInvitationActions(key ?? '');

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<ProjectRole>('MEMBER');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isPm = project.data?.myRole === 'PM';

  async function run(label: string, work: () => Promise<unknown>) {
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? `${label}: ${caught.problem.detail ?? caught.problem.title}`
          : `${label} failed.`,
      );
    }
  }

  async function invite() {
    if (!email.trim()) return;
    setError(null);
    setNotice(null);
    try {
      const result = (await inviteActions.invite.mutateAsync({ email: email.trim(), role })) as {
        needsApproval: boolean;
      };
      setNotice(
        result.needsApproval
          ? 'Invitation sent. A project manager must approve it before they can accept.'
          : 'Invitation sent.',
      );
      setEmail('');
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not send the invitation.',
      );
    }
  }

  const pending = invitations.data ?? [];

  return (
    <ProjectHeader projectKey={key} title="Team">
      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {notice && (
        <Alert className="mb-4">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Invite by email</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                type="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5 sm:w-44">
              <Label htmlFor="invite-role">Role</Label>
              <select
                id="invite-role"
                className={SELECT_CLASS}
                value={role}
                onChange={(e) => setRole(e.target.value as ProjectRole)}
              >
                <option value="MEMBER">Member</option>
                <option value="PM">Project manager</option>
              </select>
            </div>
            <Button
              className="h-8"
              disabled={inviteActions.invite.isPending || !email.trim()}
              onClick={() => void invite()}
            >
              {inviteActions.invite.isPending ? 'Sending…' : 'Send invitation'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="mb-6 overflow-hidden">
        <CardHeader>
          <CardTitle>Members</CardTitle>
        </CardHeader>
        {members.isLoading ? (
          <CardContent>
            <Skeleton className="h-24 w-full" />
          </CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Project role</TableHead>
                {isPm && <TableHead>Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(members.data ?? []).map((member) => (
                <TableRow key={member.id}>
                  <TableCell>
                    <RouterLink
                      to={`/projects/${key}/team/${member.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {member.fullName}
                    </RouterLink>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{member.email}</TableCell>
                  <TableCell>
                    {isPm && member.id !== project.data?.manager.id ? (
                      <>
                        <Label htmlFor={`role-${member.id}`} className="sr-only">
                          Project role for {member.fullName}
                        </Label>
                        <select
                          id={`role-${member.id}`}
                          className={`${SELECT_CLASS} sm:w-44`}
                          value={member.projectRole}
                          onChange={(e) =>
                            void run('Changing the role', () =>
                              memberActions.update.mutateAsync({
                                userId: member.id,
                                role: e.target.value as ProjectRole,
                              }),
                            )
                          }
                        >
                          <option value="MEMBER">Member</option>
                          <option value="PM">Project manager</option>
                        </select>
                      </>
                    ) : (
                      <span className="text-sm">
                        {member.projectRole === 'PM' ? 'Project manager' : 'Member'}
                      </span>
                    )}
                  </TableCell>
                  {isPm && (
                    <TableCell>
                      {member.id === project.data?.manager.id ? (
                        <span className="text-xs text-muted-foreground">Owner</span>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={memberActions.remove.isPending}
                          onClick={() =>
                            void run('Removing the member', () => memberActions.remove.mutateAsync(member.id))
                          }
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
        )}
      </Card>

      {pending.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Pending invitations</CardTitle>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                {isPm && <TableHead>Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pending.map((invitation) => (
                <TableRow key={invitation.id}>
                  <TableCell>{invitation.person.fullName}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {invitation.role === 'PM' ? 'Project manager' : 'Member'}
                  </TableCell>
                  <TableCell>
                    {invitation.needsApproval ? (
                      <Badge variant="secondary">Needs approval</Badge>
                    ) : (
                      <span className="text-sm text-muted-foreground">Waiting for a reply</span>
                    )}
                  </TableCell>
                  {isPm && (
                    <TableCell className="flex gap-2">
                      {invitation.needsApproval && (
                        <Button
                          size="sm"
                          onClick={() =>
                            void run('Approving', () => inviteActions.approve.mutateAsync(invitation.id))
                          }
                        >
                          Approve
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void run('Withdrawing', () => inviteActions.revoke.mutateAsync(invitation.id))
                        }
                      >
                        Withdraw
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </ProjectHeader>
  );
}
