import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useOrganization, useProjectActions } from '../api/hooks';
import { Alert, AlertDescription } from '../components/ui/alert';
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
import { Textarea } from '../components/ui/textarea';

function todayPlus(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export function OrganizationPage() {
  const { id } = useParams<{ id: string }>();
  const org = useOrganization(id);
  const projectActions = useProjectActions();

  const [showNew, setShowNew] = useState(false);
  const [key, setKey] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(todayPlus(0));
  const [endDate, setEndDate] = useState(todayPlus(90));
  const [error, setError] = useState<string | null>(null);

  if (org.isLoading) {
    return (
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
        <Skeleton className="mb-4 h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (org.error || !org.data) {
    return (
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No organization with that id.</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <RouterLink to="/projects">Back to organizations</RouterLink>
        </Button>
      </main>
    );
  }

  const data = org.data;

  async function createProject() {
    setError(null);
    if (!key.trim() || !name.trim()) return;
    try {
      await projectActions.create.mutateAsync({
        key: key.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim(),
        startDate,
        endDate,
        organizationId: data.id,
      });
      setKey('');
      setName('');
      setDescription('');
      setShowNew(false);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? (caught.problem.detail ?? caught.problem.title)
          : 'Could not create the project.',
      );
    }
  }

  return (
    <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{data.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.people.length} {data.people.length === 1 ? 'person' : 'people'} ·{' '}
            {data.projects.length} {data.projects.length === 1 ? 'project' : 'projects'}
          </p>
        </div>

        <Button onClick={() => setShowNew((value) => !value)}>
          {showNew ? 'Cancel' : 'New project'}
        </Button>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {showNew && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>New project</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="flex flex-col gap-1.5 sm:w-40">
                <Label htmlFor="project-key">Key</Label>
                <Input
                  id="project-key"
                  maxLength={10}
                  placeholder="ECOM"
                  value={key}
                  onChange={(e) => setKey(e.target.value.toUpperCase())}
                />
              </div>
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor="project-name">Name</Label>
                <Input
                  id="project-name"
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="project-description">Description</Label>
              <Textarea
                id="project-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-4 sm:flex-row">
              <div className="flex flex-col gap-1.5 sm:w-44">
                <Label htmlFor="project-start">Start date</Label>
                <Input
                  id="project-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5 sm:w-44">
                <Label htmlFor="project-end">End date</Label>
                <Input
                  id="project-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Button
                disabled={projectActions.create.isPending || !key.trim() || !name.trim()}
                onClick={() => void createProject()}
              >
                {projectActions.create.isPending ? 'Creating…' : 'Create project'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="mb-6 overflow-hidden">
        <CardHeader>
          <CardTitle>Projects</CardTitle>
        </CardHeader>
        {data.projects.length === 0 ? (
          <CardContent>
            <p className="text-sm text-muted-foreground">No projects yet.</p>
          </CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Key</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Your role</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.projects.map((project) => (
                <TableRow key={project.key}>
                  <TableCell className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    {project.key}
                  </TableCell>
                  <TableCell>
                    <RouterLink
                      to={`/projects/${project.key}/summary`}
                      className="font-medium text-primary hover:underline"
                    >
                      {project.name}
                    </RouterLink>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {project.myRole === 'PM' ? 'Manager' : 'Member'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>People</CardTitle>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Organization role</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.people.map((person) => (
              <TableRow key={person.id}>
                <TableCell>{person.fullName}</TableCell>
                <TableCell className="text-muted-foreground">{person.email}</TableCell>
                <TableCell className="text-muted-foreground">
                  {person.orgRole === 'OWNER' ? 'Owner' : 'Member'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {data.invitations.length > 0 && (
        <Card className="mt-6 overflow-hidden">
          <CardHeader>
            <CardTitle>Pending invitations</CardTitle>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Project</TableHead>
                <TableHead>Role</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.invitations.map((invitation) => (
                <TableRow key={invitation.id}>
                  <TableCell>{invitation.person.fullName}</TableCell>
                  <TableCell className="text-muted-foreground">{invitation.projectName}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {invitation.role === 'PM' ? 'Manager' : 'Member'}
                    {invitation.needsApproval && ' · needs approval'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </main>
  );
}
