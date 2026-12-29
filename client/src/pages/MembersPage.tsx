import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useProject, useUpdateMemberFunction } from '../api/hooks';
import type { MemberFunction, ProjectMember } from '../api/types';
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

export function MembersPage() {
  const { key } = useParams<{ key: string }>();
  const project = useProject(key);
  const updateFunction = useUpdateMemberFunction(key ?? '');
  const [error, setError] = useState<string | null>(null);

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
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Members</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A QA member may send an issue back from In Review or verify it as Done. Everyone else
          is a Developer.
        </p>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card className="overflow-hidden">
        <Table className="backlog">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>System role</TableHead>
              <TableHead>Function</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {project.data.members.map((member) => (
              <TableRow key={member.id}>
                <TableCell>{member.fullName}</TableCell>
                <TableCell className="text-muted-foreground">{member.email}</TableCell>
                <TableCell className="text-muted-foreground">{member.role}</TableCell>
                <TableCell>
                  <Label htmlFor={`fn-${member.id}`} className="sr-only">
                    Function for {member.fullName}
                  </Label>
                  <select
                    id={`fn-${member.id}`}
                    className={`${SELECT_CLASS} sm:w-40`}
                    value={member.function}
                    onChange={(e) => void change(member, e.target.value as MemberFunction)}
                    disabled={member.id === project.data?.manager.id || updateFunction.isPending}
                  >
                    <option value="DEVELOPER">Developer</option>
                    <option value="QA">QA</option>
                  </select>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </main>
  );
}
