import { FolderKanban, Mail, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { ApiError } from '../api/client';
import {
  useInvitationActions,
  useMyInvitations,
  useOrganizationActions,
  useOrganizations,
} from '../api/hooks';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';

export function ProjectsPage() {
  const orgs = useOrganizations();
  const invitations = useMyInvitations();
  const orgActions = useOrganizationActions();
  const inviteActions = useInvitationActions('');

  const [newName, setNewName] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createOrg() {
    setError(null);
    if (!newName.trim()) return;
    try {
      await orgActions.create.mutateAsync(newName.trim());
      setNewName('');
      setShowNew(false);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'Could not create it.',
      );
    }
  }

  async function respond(id: string, accept: boolean) {
    setError(null);
    try {
      await inviteActions.respond.mutateAsync({ id, accept });
    } catch (caught) {
      setError(
        caught instanceof ApiError ? (caught.problem.detail ?? caught.problem.title) : 'Could not respond.',
      );
    }
  }

  const pending = invitations.data ?? [];

  return (
    <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Your organizations</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Projects live inside an organization. Open one to see its people and projects.
          </p>
        </div>

        <Button onClick={() => setShowNew((value) => !value)}>
          <Plus />
          {showNew ? 'Cancel' : 'New organization'}
        </Button>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {showNew && (
        <Card className="mb-6">
          <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="org-name">Name</Label>
              <Input
                id="org-name"
                maxLength={120}
                placeholder="Acme Digital"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <Button disabled={orgActions.create.isPending || !newName.trim()} onClick={() => void createOrg()}>
              {orgActions.create.isPending ? 'Creating…' : 'Create'}
            </Button>
          </CardContent>
        </Card>
      )}

      {pending.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="size-4" aria-hidden />
              Invitations ({pending.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {pending.map((invitation) => (
              <div
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3 last:border-b-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="font-medium text-foreground">
                    {invitation.projectName}
                    <span className="ml-2 text-sm font-normal text-muted-foreground">
                      {invitation.role === 'PM' ? 'as project manager' : 'as member'}
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {invitation.organizationName} · invited by {invitation.invitedBy}
                  </p>
                  {invitation.needsApproval && (
                    <p className="text-sm text-amber-600 dark:text-amber-400">
                      Waiting for a project manager to approve this invitation.
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 gap-2">
                  <Button
                    size="sm"
                    disabled={inviteActions.respond.isPending || invitation.needsApproval}
                    onClick={() => void respond(invitation.id, true)}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={inviteActions.respond.isPending}
                    onClick={() => void respond(invitation.id, false)}
                  >
                    Decline
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {orgs.isLoading && (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      )}

      {orgs.error && <p className="text-sm text-destructive">Could not load your organizations.</p>}

      {orgs.data && orgs.data.length === 0 && (
        <p className="text-sm text-muted-foreground">
          You are not in an organization yet. Create one to start a project.
        </p>
      )}

      <div className="flex flex-col gap-4">
        {(orgs.data ?? []).map((org) => (
          <Card key={org.id}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center justify-between gap-2">
                <RouterLink
                  to={`/organizations/${org.id}`}
                  className="text-foreground no-underline hover:text-primary"
                >
                  {org.name}
                </RouterLink>
                <span className="flex items-center gap-1 text-sm font-normal text-muted-foreground">
                  <Users className="size-4" aria-hidden />
                  {org.memberCount} {org.memberCount === 1 ? 'person' : 'people'}
                </span>
              </CardTitle>
            </CardHeader>

            <CardContent className="flex flex-col gap-2">
              {org.projects.length === 0 ? (
                <p className="text-sm text-muted-foreground">No projects yet.</p>
              ) : (
                org.projects.map((project) => (
                  <RouterLink
                    key={project.key}
                    to={`/projects/${project.key}/summary`}
                    className="flex items-center gap-3 rounded-lg px-3 py-2 no-underline transition-colors hover:bg-muted"
                  >
                    <FolderKanban className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="w-20 shrink-0 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                      {project.key}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                      {project.name}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {project.myRole === 'PM' ? 'Manager' : 'Member'}
                    </span>
                  </RouterLink>
                ))
              )}

              <Button asChild variant="outline" size="sm" className="mt-2 self-start">
                <RouterLink to={`/organizations/${org.id}`}>Open organization</RouterLink>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </main>
  );
}
