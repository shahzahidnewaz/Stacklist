import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useProject } from '../api/hooks';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Skeleton } from '../components/ui/skeleton';
import { ProjectTabs } from './ProjectTabs';

export function ProjectHeader({
  projectKey,
  title,
  actions,
  children,
}: {
  projectKey: string | undefined;
  title: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const project = useProject(projectKey);

  if (project.isLoading) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Skeleton className="mb-4 h-9 w-64" />
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  if (project.error || !project.data) {
    return (
      <main className="mx-auto w-full max-w-6xl p-6">
        <Alert variant="destructive" className="mb-4">
          <AlertDescription>No project with the key {projectKey}.</AlertDescription>
        </Alert>
        <Button asChild variant="outline">
          <RouterLink to="/projects">Back to organizations</RouterLink>
        </Button>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl p-6">
      <div className="mb-2 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">
            <span className="mr-2 text-sm text-muted-foreground">{project.data.key}</span>
            {project.data.name}
          </h1>
          {project.data.description && (
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{project.data.description}</p>
          )}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>

      <ProjectTabs projectKey={project.data.key} />

      <h2 className="mt-4 mb-3 text-lg font-semibold">{title}</h2>

      {children}
    </main>
  );
}
