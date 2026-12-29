import { Link as RouterLink } from 'react-router-dom';
import { useProjects } from '../api/hooks';
import type { Project } from '../api/types';
import { Badge } from '../components/ui/badge';
import { Card } from '../components/ui/card';
import { Checkbox } from '../components/ui/checkbox';
import { Label } from '../components/ui/label';
import { Skeleton } from '../components/ui/skeleton';
import { useState } from 'react';

export function ProjectsPage() {
  const [includeArchived, setIncludeArchived] = useState(false);
  const { data, isLoading, error } = useProjects(includeArchived);

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold">Projects</h1>

        <div className="flex items-center gap-2">
          <Checkbox
            id="show-archived"
            checked={includeArchived}
            onCheckedChange={(checked) => setIncludeArchived(checked === true)}
          />
          <Label htmlFor="show-archived" className="text-sm font-normal text-muted-foreground">
            Show archived
          </Label>
        </div>
      </div>

      {isLoading && (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}

      {error && <p className="text-sm text-destructive">Could not load projects.</p>}

      {data && data.items.length === 0 && (
        <p className="text-sm text-muted-foreground">You are not a member of any project yet.</p>
      )}

      {data && data.items.length > 0 && (
        <Card className="divide-y divide-border overflow-hidden">
          {data.items.map((project: Project) => (
            <RouterLink
              key={project.key}
              to={`/projects/${project.key}`}
              className="flex items-center gap-4 px-4 py-3 no-underline transition-colors hover:bg-muted"
            >
              <span className="w-20 shrink-0 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                {project.key}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                {project.name}
              </span>
              <span className="shrink-0 text-sm text-muted-foreground">
                {project.members.length} members
              </span>
              {project.isArchived && <Badge variant="secondary">Archived</Badge>}
            </RouterLink>
          ))}
        </Card>
      )}
    </main>
  );
}
